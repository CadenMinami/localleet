// Splits the microphone's audio into sentences, using silence as the break.
//
// Audio comes in as small pieces at 16 kHz. It is measured in 20 ms windows: a window is
// "voiced" when it is loud enough compared with the room's background noise. A segment
// starts at the first voiced window, ends after a stretch of quiet (or when it gets too
// long), and only counts if enough of it was voiced. Short blips like a cough or a key
// press are dropped, because Whisper tends to "hear" words in them.

export interface SegmenterOptions {
  sampleRate: number;
  /** The quietest a window can be and still start a segment, as RMS loudness. */
  startRms: number;
  /** How long it must stay quiet before a segment ends. */
  endSilenceMs: number;
  /** A segment with less voiced audio than this is thrown away. */
  minVoicedMs: number;
  /** A segment is cut off once it is this long. */
  maxSegmentMs: number;
  /** How much audio from just before the start is kept, so the first sound isn't clipped. */
  preRollMs: number;
  /** How long after a mute ends input is still thrown away (the speaker's echo dies down). */
  muteTailMs: number;
}

export const DEFAULT_SEGMENTER_OPTIONS: SegmenterOptions = {
  sampleRate: 16000,
  startRms: 0.015,
  endSilenceMs: 700,
  minVoicedMs: 400,
  maxSegmentMs: 20000,
  preRollMs: 200,
  muteTailMs: 300,
};

const WINDOW_MS = 20;
/** The noise floor creeps up by this much per window, so it can follow a room getting louder. */
const FLOOR_RISE = 1.01;
/** A floor of exactly zero (digital silence) could never rise by multiplying, so it rises from at least this. */
const FLOOR_MIN = 1e-4;
/** A window must be this many times louder than the noise floor to count as voiced. */
const FLOOR_FACTOR = 3;

function rms(window: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < window.length; i++) sum += window[i] * window[i];
  return Math.sqrt(sum / window.length);
}

function join(parts: Float32Array[]): Float32Array {
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

export class Segmenter {
  private readonly opts: SegmenterOptions;
  private readonly windowSize: number;
  private readonly preRollWindows: number;
  private readonly endSilenceWindows: number;
  private readonly minVoicedWindows: number;
  private readonly maxWindows: number;
  private readonly muteTailSamples: number;

  /** Samples waiting to fill the next 20 ms window. */
  private pending: Float32Array;
  private pendingLength = 0;
  /** The last few quiet windows, used as the pre-roll when a segment starts. */
  private preRoll: Float32Array[] = [];
  /** The windows of the segment being built, or null when none is open. */
  private segment: Float32Array[] | null = null;
  private voicedWindows = 0;
  private quietRun = 0;
  /** Starts at infinity so the very first window just sets it, and never counts as voiced. */
  private noiseFloor = Infinity;
  /** Samples still to throw away after a mute ends. */
  private muteTailLeft = 0;

  constructor(opts: Partial<SegmenterOptions> = {}) {
    this.opts = { ...DEFAULT_SEGMENTER_OPTIONS, ...opts };
    const perMs = this.opts.sampleRate / 1000;
    this.windowSize = Math.round(WINDOW_MS * perMs);
    this.preRollWindows = Math.round(this.opts.preRollMs / WINDOW_MS);
    this.endSilenceWindows = Math.round(this.opts.endSilenceMs / WINDOW_MS);
    this.minVoicedWindows = Math.round(this.opts.minVoicedMs / WINDOW_MS);
    this.maxWindows = Math.round(this.opts.maxSegmentMs / WINDOW_MS);
    this.muteTailSamples = Math.round(this.opts.muteTailMs * perMs);
    this.pending = new Float32Array(this.windowSize);
  }

  /** Takes the next piece of audio and returns any segments that finished because of it.
   *  While `muted` (the interviewer is talking), the audio is thrown away along with any
   *  open segment, so the interviewer's own voice is never sent off as the candidate's. */
  push(frame: Float32Array, muted: boolean): Float32Array[] {
    if (muted) {
      this.reset();
      this.muteTailLeft = this.muteTailSamples;
      return [];
    }
    let start = 0;
    if (this.muteTailLeft > 0) {
      start = Math.min(frame.length, this.muteTailLeft);
      this.muteTailLeft -= start;
    }
    const finished: Float32Array[] = [];
    for (let i = start; i < frame.length; i++) {
      this.pending[this.pendingLength++] = frame[i];
      if (this.pendingLength === this.windowSize) {
        const done = this.addWindow(this.pending.slice());
        if (done) finished.push(done);
        this.pendingLength = 0;
      }
    }
    return finished;
  }

  /** Ends the segment that's still open (if it has enough voiced audio) and hands it back. */
  flush(): Float32Array | null {
    let out: Float32Array | null = null;
    if (this.segment) {
      if (this.pendingLength > 0) this.segment.push(this.pending.slice(0, this.pendingLength));
      out = this.voicedWindows >= this.minVoicedWindows ? join(this.segment) : null;
    }
    this.reset();
    return out;
  }

  /** Forgets any open segment, pre-roll and half-filled window. The noise floor is kept. */
  private reset(): void {
    this.segment = null;
    this.preRoll = [];
    this.pendingLength = 0;
    this.voicedWindows = 0;
    this.quietRun = 0;
  }

  /** Handles one full 20 ms window. Returns a segment if this window finished one. */
  private addWindow(window: Float32Array): Float32Array | null {
    const level = rms(window);
    const threshold = Math.max(this.opts.startRms, FLOOR_FACTOR * this.noiseFloor);
    const voiced = level >= threshold;
    // The floor follows the quietest recent window, creeping up slowly between quiet spells.
    // Real speech dips between syllables, which pulls it back down; a steady hum doesn't, so
    // the floor climbs to meet it and the hum stops counting as voiced.
    // The limit: any sound that stays perfectly steady for a few seconds slowly becomes
    // "background" too. That is what we want for hum, and speech is never that steady.
    this.noiseFloor = Math.min(level, Math.max(this.noiseFloor, FLOOR_MIN) * FLOOR_RISE);

    if (!this.segment) {
      if (!voiced) {
        this.preRoll.push(window);
        if (this.preRoll.length > this.preRollWindows) this.preRoll.shift();
        return null;
      }
      this.segment = this.preRoll;
      this.preRoll = [];
      this.voicedWindows = 0;
      this.quietRun = 0;
    }

    this.segment.push(window);
    if (voiced) {
      this.voicedWindows++;
      this.quietRun = 0;
    } else {
      this.quietRun++;
    }
    if (this.quietRun >= this.endSilenceWindows || this.segment.length >= this.maxWindows) {
      return this.close();
    }
    return null;
  }

  /** Closes the open segment, keeping it only if enough of it was voiced. */
  private close(): Float32Array | null {
    const parts = this.segment ?? [];
    const keep = this.voicedWindows >= this.minVoicedWindows;
    this.segment = null;
    this.voicedWindows = 0;
    this.quietRun = 0;
    return keep ? join(parts) : null;
  }
}

/** Shrinks audio from one sample rate to a lower one by averaging each bucket of samples. */
export function downsample(input: Float32Array, fromRate: number, toRate: number): Float32Array {
  if (fromRate === toRate) return input.slice();
  const ratio = fromRate / toRate;
  const out = new Float32Array(Math.floor(input.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const from = Math.floor(i * ratio);
    const to = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = from; j < to; j++) sum += input[j];
    out[i] = to > from ? sum / (to - from) : 0;
  }
  return out;
}
