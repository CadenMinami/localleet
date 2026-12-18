import { downsample, Segmenter } from './segmenter';

const RATE = 16000;

/** A sine wave at 250 Hz (a whole number of cycles per 20 ms window). */
function tone(seconds: number, amplitude = 0.1): Float32Array {
  const out = new Float32Array(Math.round(seconds * RATE));
  for (let i = 0; i < out.length; i++) out[i] = amplitude * Math.sin((2 * Math.PI * 250 * i) / RATE);
  return out;
}

const silence = (seconds: number) => new Float32Array(Math.round(seconds * RATE));

/** Feeds audio in small pieces, the way the microphone does, and collects every finished segment. */
function feed(seg: Segmenter, audio: Float32Array, muted = false, piece = 43): Float32Array[] {
  const done: Float32Array[] = [];
  for (let i = 0; i < audio.length; i += piece) done.push(...seg.push(audio.subarray(i, i + piece), muted));
  return done;
}

describe('Segmenter', () => {
  it('finds nothing in silence', () => {
    const seg = new Segmenter();
    expect(feed(seg, silence(3))).toEqual([]);
    expect(seg.flush()).toBeNull();
  });

  it('turns a second of speech then a second of silence into one segment with pre-roll and tail', () => {
    const seg = new Segmenter();
    const out = [...feed(seg, silence(0.5)), ...feed(seg, tone(1)), ...feed(seg, silence(1))];
    expect(out).toHaveLength(1);
    const seconds = out[0].length / RATE;
    expect(seconds).toBeGreaterThanOrEqual(1.2);
    expect(seconds).toBeLessThanOrEqual(1.9);
  });

  it('drops a 200 ms blip', () => {
    const seg = new Segmenter();
    const out = [...feed(seg, silence(0.5)), ...feed(seg, tone(0.2)), ...feed(seg, silence(1))];
    expect(out).toEqual([]);
    expect(seg.flush()).toBeNull();
  });

  it('cuts 25 s of speech into two segments, the first exactly 20 s', () => {
    const seg = new Segmenter();
    const out = [...feed(seg, silence(0.5)), ...feed(seg, tone(25)), ...feed(seg, silence(1))];
    expect(out).toHaveLength(2);
    expect(out[0].length).toBe(20 * RATE);
  });

  it('throws away speech while muted', () => {
    const seg = new Segmenter();
    const out = [...feed(seg, silence(0.5)), ...feed(seg, tone(2), true), ...feed(seg, silence(1))];
    expect(out).toEqual([]);
    expect(seg.flush()).toBeNull();
  });

  it('also throws away the 300 ms after the mute ends', () => {
    // Without a mute, this half second of speech is a segment...
    const control = new Segmenter();
    const heard = [...feed(control, silence(0.6)), ...feed(control, tone(0.5)), ...feed(control, silence(1))];
    expect(heard).toHaveLength(1);

    // ...but starting 100 ms after a mute, its first 200 ms fall in the mute tail, leaving too little.
    const seg = new Segmenter();
    const out = [
      ...feed(seg, silence(0.5)),
      ...feed(seg, tone(1), true),
      ...feed(seg, silence(0.1)),
      ...feed(seg, tone(0.5)),
      ...feed(seg, silence(1)),
    ];
    expect(out).toEqual([]);
    expect(seg.flush()).toBeNull();
  });

  it('ignores a steady hum once the noise floor adapts', () => {
    const seg = new Segmenter();
    // A hum whose loudness (RMS) is 0.02: above startRms, but steady.
    const hum = tone(5, 0.02 * Math.SQRT2);
    expect(feed(seg, hum)).toEqual([]);
    expect(seg.flush()).toBeNull();
  });

  it('flush hands back a segment that is still open', () => {
    const seg = new Segmenter();
    expect([...feed(seg, silence(0.5)), ...feed(seg, tone(1))]).toEqual([]);
    const open = seg.flush();
    expect(open).not.toBeNull();
    expect(open!.length / RATE).toBeGreaterThanOrEqual(1);
    expect(seg.flush()).toBeNull();
  });
});

describe('downsample', () => {
  it('makes 48 kHz audio a third as long at 16 kHz', () => {
    const input = new Float32Array(4800).fill(0.5);
    const out = downsample(input, 48000, 16000);
    expect(out.length).toBe(1600);
    expect(out[0]).toBeCloseTo(0.5);
  });

  it('averages each bucket', () => {
    const out = downsample(new Float32Array([0, 0.3, 0.6, 1, 1, 1]), 48000, 16000);
    expect(Array.from(out).map((x) => Number(x.toFixed(3)))).toEqual([0.3, 1]);
  });
});
