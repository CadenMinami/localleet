// Opens the microphone and hands back one finished sentence of audio at a time.
//
// The browser's echo cancellation and noise suppression do the first clean-up. An audio
// worklet passes the raw samples to this page, where they are shrunk to 16 kHz and fed to
// the Segmenter, which decides where each sentence starts and ends. This file is a thin
// wrapper over browser APIs that the test environment doesn't have; the logic worth testing
// lives in segmenter.ts.

import { downsample, Segmenter } from './segmenter';

const TARGET_RATE = 16000;
/** Microphone samples are gathered into chunks about this big before shrinking to 16 kHz,
 *  so the rounding at each chunk's end barely shortens the audio. */
const CHUNK_SAMPLES = 4096;

export class MicError extends Error {
  /** 'denied': the user (or a setting) said no. 'unsupported': no mic, or the browser can't do it. */
  readonly reason: 'denied' | 'unsupported';
  constructor(reason: 'denied' | 'unsupported', message: string) {
    super(message);
    this.name = 'MicError';
    this.reason = reason;
  }
}

async function openMic(): Promise<MediaStream> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    throw new MicError('unsupported', 'This browser has no microphone access.');
  }
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  } catch (err) {
    const name = (err as { name?: string } | null)?.name;
    if (name === 'NotAllowedError' || name === 'SecurityError') {
      throw new MicError('denied', 'Microphone access was turned down.');
    }
    throw new MicError('unsupported', 'No microphone could be opened.');
  }
}

/**
 * Starts listening. `onSegment` gets each finished sentence as 16 kHz audio with its length
 * in seconds. While `isMuted()` is true (the interviewer is speaking), input is ignored.
 * Call `stop()` to release the microphone; any sentence still open is sent first.
 */
export async function startCapture(
  onSegment: (audio: Float32Array, durationSec: number) => void,
  isMuted: () => boolean,
): Promise<{ stop(): void }> {
  if (typeof AudioContext === 'undefined' || typeof AudioWorkletNode === 'undefined') {
    throw new MicError('unsupported', 'This browser cannot process audio.');
  }
  const stream = await openMic();
  const stopTracks = () => stream.getTracks().forEach((t) => t.stop());

  let context: AudioContext | null = null;
  let node: AudioWorkletNode;
  try {
    // Runs at the device's own rate; asking for 16 kHz here isn't supported everywhere.
    context = new AudioContext();
    // Some browsers (Safari especially) start an audio context paused until told to run.
    await context.resume();
    await context.audioWorklet.addModule('/interview-capture-worklet.js');
    node = new AudioWorkletNode(context, 'interview-capture');
  } catch {
    // Anything failing here must still let go of the microphone.
    stopTracks();
    void context?.close();
    throw new MicError('unsupported', 'The audio processor could not start.');
  }
  const ctx = context;

  const segmenter = new Segmenter({ sampleRate: TARGET_RATE });
  const emit = (audio: Float32Array) => onSegment(audio, audio.length / TARGET_RATE);

  // Blocks are always 128 samples, and CHUNK_SAMPLES is a multiple of 128, so a block never
  // overflows the chunk: it is sent on as soon as it is exactly full.
  const chunk = new Float32Array(CHUNK_SAMPLES);
  let filled = 0;
  // Whether the last block was muted. A chunk that mixes muted and unmuted audio is treated
  // as muted, so the interviewer's voice can't slip through at the edges.
  let chunkMuted = false;

  const feedChunk = () => {
    const small = downsample(chunk.subarray(0, filled), ctx.sampleRate, TARGET_RATE);
    for (const segment of segmenter.push(small, chunkMuted)) emit(segment);
    filled = 0;
    chunkMuted = false;
  };

  node.port.onmessage = (event: MessageEvent<Float32Array>) => {
    const block = event.data;
    if (isMuted()) chunkMuted = true;
    chunk.set(block, filled);
    filled += block.length;
    if (filled >= CHUNK_SAMPLES) feedChunk();
  };

  const source = ctx.createMediaStreamSource(stream);
  // The worklet only runs while connected to the speakers, so route it through a silent gain.
  const silent = ctx.createGain();
  silent.gain.value = 0;
  source.connect(node);
  node.connect(silent);
  silent.connect(ctx.destination);

  let stopped = false;
  return {
    stop() {
      if (stopped) return;
      stopped = true;
      node.port.onmessage = null;
      if (filled > 0) feedChunk();
      const last = segmenter.flush();
      if (last) emit(last);
      source.disconnect();
      node.disconnect();
      silent.disconnect();
      stopTracks();
      void ctx.close();
    },
  };
}
