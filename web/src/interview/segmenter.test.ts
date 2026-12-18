import { downsample, Segmenter } from './segmenter';

const RATE = 16000;

/** A sine wave at 250 Hz (a whole number of cycles per 20 ms window). */
function tone(seconds: number, amplitude = 0.1): Float32Array {
  const out = new Float32Array(Math.round(seconds * RATE));
  for (let i = 0; i < out.length; i++) out[i] = amplitude * Math.sin((2 * Math.PI * 250 * i) / RATE);
  return out;
}

/** A tone whose loudness rises and falls four times a second, like syllables. */
function speechLike(seconds: number, amplitude = 0.1): Float32Array {
  const out = new Float32Array(Math.round(seconds * RATE));
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    out[i] = amplitude * (0.6 + 0.4 * Math.sin(2 * Math.PI * 4 * t)) * Math.sin(2 * Math.PI * 250 * t);
  }
  return out;
}

/** Quiet room noise: random samples with about the given RMS. Seeded, so every run is the same. */
function noise(seconds: number, rmsLevel = 0.003, seed = 1): Float32Array {
  const out = new Float32Array(Math.round(seconds * RATE));
  let s = seed;
  const half = rmsLevel * Math.sqrt(3); // a uniform spread of ±half has this RMS
  for (let i = 0; i < out.length; i++) {
    s = (s * 1664525 + 1013904223) >>> 0;
    out[i] = (s / 2 ** 32 * 2 - 1) * half;
  }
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
  it('finds nothing in silence or in quiet room noise', () => {
    const seg = new Segmenter();
    expect(feed(seg, silence(2))).toEqual([]);
    expect(feed(seg, noise(3))).toEqual([]);
    expect(seg.flush()).toBeNull();
  });

  it('turns a second of speech then a second of quiet into one segment with pre-roll and tail', () => {
    const seg = new Segmenter();
    const out = [...feed(seg, noise(0.5)), ...feed(seg, tone(1)), ...feed(seg, noise(1, 0.003, 2))];
    expect(out).toHaveLength(1);
    const seconds = out[0].length / RATE;
    expect(seconds).toBeGreaterThanOrEqual(1.2);
    expect(seconds).toBeLessThanOrEqual(1.9);
  });

  it('drops a 200 ms blip', () => {
    const seg = new Segmenter();
    const out = [...feed(seg, noise(0.5)), ...feed(seg, tone(0.2)), ...feed(seg, noise(1, 0.003, 2))];
    expect(out).toEqual([]);
    expect(seg.flush()).toBeNull();
  });

  it('cuts 25 s of speech into two segments, the first exactly 20 s', () => {
    const seg = new Segmenter();
    const out = [...feed(seg, noise(0.5)), ...feed(seg, speechLike(25)), ...feed(seg, noise(1, 0.003, 2))];
    expect(out).toHaveLength(2);
    expect(out[0].length).toBe(20 * RATE);
  });

  it('throws away speech while muted', () => {
    const seg = new Segmenter();
    const out = [...feed(seg, noise(0.5)), ...feed(seg, tone(2), true), ...feed(seg, noise(1, 0.003, 2))];
    expect(out).toEqual([]);
    expect(seg.flush()).toBeNull();
  });

  it('also throws away the 300 ms after the mute ends', () => {
    // Without a mute, this half second of speech is a segment...
    const control = new Segmenter();
    const heard = [...feed(control, noise(0.6)), ...feed(control, tone(0.5)), ...feed(control, noise(1, 0.003, 2))];
    expect(heard).toHaveLength(1);

    // ...but starting 100 ms after a mute, its first 200 ms fall in the mute tail, leaving too little.
    const seg = new Segmenter();
    const out = [
      ...feed(seg, noise(0.5)),
      ...feed(seg, tone(1), true),
      ...feed(seg, noise(0.1, 0.003, 2)),
      ...feed(seg, tone(0.5)),
      ...feed(seg, noise(1, 0.003, 3)),
    ];
    expect(out).toEqual([]);
    expect(seg.flush()).toBeNull();
  });

  it('learns a steady hum as background, and still hears speech after it', () => {
    const seg = new Segmenter();
    // Quiet room, then 8 s of steady hum at RMS 0.03 (twice startRms).
    const during = [...feed(seg, noise(1)), ...feed(seg, tone(8, 0.03 * Math.SQRT2))];
    expect(during.length).toBeLessThanOrEqual(1);
    // The last few seconds of hum count as background: nothing is open when it ends.
    expect(feed(seg, tone(3, 0.03 * Math.SQRT2))).toEqual([]);
    expect(seg.flush()).toBeNull();

    // Once the hum stops, a normal voice still makes a segment.
    const after = [...feed(seg, noise(0.5, 0.003, 2)), ...feed(seg, tone(1)), ...feed(seg, noise(1, 0.003, 3))];
    expect(after).toHaveLength(1);
  });

  it('lets the floor rise even after exact digital silence', () => {
    // From a floor of zero it climbs from the small minimum, which takes about 9 s to reach this hum.
    const seg = new Segmenter();
    const out = [...feed(seg, silence(1)), ...feed(seg, tone(12, 0.03 * Math.SQRT2))];
    expect(out.length).toBeLessThanOrEqual(1);
    expect(feed(seg, tone(3, 0.03 * Math.SQRT2))).toEqual([]);
    expect(seg.flush()).toBeNull();
  });

  it('flush hands back a segment that is still open', () => {
    const seg = new Segmenter();
    expect([...feed(seg, noise(0.5)), ...feed(seg, tone(1))]).toEqual([]);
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
