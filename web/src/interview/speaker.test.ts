import { Speaker } from './speaker';

/** Stands in for the browser's SpeechSynthesisUtterance, which jsdom doesn't have. */
class FakeUtterance {
  text: string;
  voice: SpeechSynthesisVoice | null = null;
  lang = '';
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(text: string) { this.text = text; }
}

function voice(name: string, lang: string, localService: boolean): SpeechSynthesisVoice {
  return { name, lang, localService, default: false, voiceURI: name } as SpeechSynthesisVoice;
}

/** A stand-in for speechSynthesis. `voices` can be swapped later, then announced with `voicesChanged`. */
function fakeSynth(voices: SpeechSynthesisVoice[]) {
  const spoken: FakeUtterance[] = [];
  const events = new EventTarget();
  const state = { voices };
  const synth = {
    getVoices: vi.fn(() => state.voices),
    speak: vi.fn((u: FakeUtterance) => { spoken.push(u); }),
    cancel: vi.fn(),
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
  };
  return {
    synth: synth as unknown as SpeechSynthesis, spoken, speak: synth.speak, cancel: synth.cancel,
    getVoices: synth.getVoices,
    setVoices(next: SpeechSynthesisVoice[]) { state.voices = next; },
    voicesChanged() { events.dispatchEvent(new Event('voiceschanged')); },
  };
}

beforeEach(() => { vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance); });

describe('Speaker', () => {
  it('never speaks with only a non-local voice', async () => {
    const fake = fakeSynth([voice('Cloud', 'en-US', false)]);
    const speaker = new Speaker(fake.synth);
    await speaker.say('Hello there.', true);
    expect(fake.speak).not.toHaveBeenCalled();
    expect(speaker.speaking).toBe(false);
  });

  it('speaks with a local en-US voice and stays speaking until the end', async () => {
    const fake = fakeSynth([voice('Local GB', 'en-GB', true), voice('Local US', 'en-US', true), voice('Cloud', 'en-US', false)]);
    const speaker = new Speaker(fake.synth);
    let finished = false;
    const done = speaker.say('Hello there.', true).then(() => { finished = true; });
    expect(fake.speak).toHaveBeenCalledTimes(1);
    expect(fake.spoken[0].voice?.name).toBe('Local US');
    expect(speaker.speaking).toBe(true);
    await Promise.resolve();
    expect(finished).toBe(false);
    fake.spoken[0].onend?.();
    await done;
    expect(speaker.speaking).toBe(false);
  });

  it('stops speaking on an error too', async () => {
    const fake = fakeSynth([voice('Local', 'en-AU', true)]);
    const speaker = new Speaker(fake.synth);
    const done = speaker.say('Hi.', true);
    expect(speaker.speaking).toBe(true);
    fake.spoken[0].onerror?.();
    await done;
    expect(speaker.speaking).toBe(false);
  });

  it('stays quiet when the voice is turned off or there is no synth', async () => {
    const fake = fakeSynth([voice('Local US', 'en-US', true)]);
    await new Speaker(fake.synth).say('Hi.', false);
    expect(fake.speak).not.toHaveBeenCalled();
    const none = new Speaker(null);
    await none.say('Hi.', true);
    expect(none.speaking).toBe(false);
  });

  it('cancel stops the voice and lets the waiting line finish', async () => {
    const fake = fakeSynth([voice('Local US', 'en-US', true)]);
    const speaker = new Speaker(fake.synth);
    const done = speaker.say('A long line.', true);
    speaker.cancel();
    await done;
    expect(fake.cancel).toHaveBeenCalled();
    expect(speaker.speaking).toBe(false);
  });

  it('stops counting as speaking after a time limit when the end event never comes', async () => {
    vi.useFakeTimers();
    const fake = fakeSynth([voice('Local US', 'en-US', true)]);
    const speaker = new Speaker(fake.synth);
    const text = 'x'.repeat(100); // limit: 1500 + 90 x 100 = 10 500 ms
    let finished = false;
    void speaker.say(text, true).then(() => { finished = true; });
    fake.spoken[0].onstart?.();
    await vi.advanceTimersByTimeAsync(10_400);
    expect(speaker.speaking).toBe(true);
    await vi.advanceTimersByTimeAsync(200);
    expect(speaker.speaking).toBe(false);
    expect(finished).toBe(true);
  });

  it('caps the time limit at 20 s for a very long line', async () => {
    vi.useFakeTimers();
    const fake = fakeSynth([voice('Local US', 'en-US', true)]);
    const speaker = new Speaker(fake.synth);
    void speaker.say('x'.repeat(1000), true);
    fake.spoken[0].onstart?.();
    await vi.advanceTimersByTimeAsync(19_900);
    expect(speaker.speaking).toBe(true);
    await vi.advanceTimersByTimeAsync(200);
    expect(speaker.speaking).toBe(false);
  });

  it('times a queued line from when it starts, not from when it was queued', async () => {
    vi.useFakeTimers();
    const fake = fakeSynth([voice('Local US', 'en-US', true)]);
    const speaker = new Speaker(fake.synth);
    // Both lines are queued at once; each has a 10 500 ms limit.
    void speaker.say('x'.repeat(100), true);
    let secondDone = false;
    void speaker.say('y'.repeat(100), true).then(() => { secondDone = true; });
    fake.spoken[0].onstart?.();
    await vi.advanceTimersByTimeAsync(10_000);
    fake.spoken[0].onend?.();
    fake.spoken[1].onstart?.();
    // Past the second line's limit counted from when it was queued, it is still speaking.
    await vi.advanceTimersByTimeAsync(10_400);
    expect(speaker.speaking).toBe(true);
    expect(secondDone).toBe(false);
    // Its own watchdog, counted from its start, ends it.
    await vi.advanceTimersByTimeAsync(200);
    expect(speaker.speaking).toBe(false);
    expect(secondDone).toBe(true);
  });

  it('still gives up if the start event never comes, 30 s past the usual limit', async () => {
    vi.useFakeTimers();
    const fake = fakeSynth([voice('Local US', 'en-US', true)]);
    const speaker = new Speaker(fake.synth);
    void speaker.say('x'.repeat(100), true); // fallback: 30 000 + 10 500 ms
    await vi.advanceTimersByTimeAsync(40_400);
    expect(speaker.speaking).toBe(true);
    await vi.advanceTimersByTimeAsync(200);
    expect(speaker.speaking).toBe(false);
  });

  it('loads voices when the browser announces them, before the first line', async () => {
    // Chrome's list starts empty and fills in later, with a voiceschanged event.
    const fake = fakeSynth([]);
    const speaker = new Speaker(fake.synth);
    expect(fake.getVoices).toHaveBeenCalled();
    fake.setVoices([voice('Local US', 'en-US', true)]);
    fake.voicesChanged();
    // The chosen voice is remembered, so it is used even if the list is briefly empty again.
    fake.setVoices([]);
    const done = speaker.say('Hello.', true);
    expect(fake.speak).toHaveBeenCalledTimes(1);
    expect(fake.spoken[0].voice?.name).toBe('Local US');
    fake.spoken[0].onend?.();
    await done;
  });
});
