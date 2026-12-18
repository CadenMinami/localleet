import { Speaker } from './speaker';

/** Stands in for the browser's SpeechSynthesisUtterance, which jsdom doesn't have. */
class FakeUtterance {
  text: string;
  voice: SpeechSynthesisVoice | null = null;
  lang = '';
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(text: string) { this.text = text; }
}

function voice(name: string, lang: string, localService: boolean): SpeechSynthesisVoice {
  return { name, lang, localService, default: false, voiceURI: name } as SpeechSynthesisVoice;
}

function fakeSynth(voices: SpeechSynthesisVoice[]) {
  const spoken: FakeUtterance[] = [];
  const synth = {
    getVoices: () => voices,
    speak: vi.fn((u: FakeUtterance) => { spoken.push(u); }),
    cancel: vi.fn(),
  };
  return { synth: synth as unknown as SpeechSynthesis, spoken, speak: synth.speak, cancel: synth.cancel };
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
});
