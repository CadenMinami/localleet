// Speaks the interviewer's lines with the browser's built-in voice.
//
// Only voices that run on the device itself are used (localService), so nothing said in an
// interview is sent off to an online voice service. With no such English voice, or with the
// voice turned off in settings, it stays silent and the line is only shown on screen.

function browserSynth(): SpeechSynthesis | null {
  return typeof speechSynthesis === 'undefined' ? null : speechSynthesis;
}

/** The on-device English voice to use, preferring American English. */
function pickVoice(synth: SpeechSynthesis): SpeechSynthesisVoice | null {
  const local = synth.getVoices().filter((v) => v.localService && v.lang.toLowerCase().startsWith('en'));
  const us = local.find((v) => v.lang.replace('_', '-').toLowerCase() === 'en-us');
  return us ?? local[0] ?? null;
}

export class Speaker {
  private readonly synth: SpeechSynthesis | null;
  /** One "finished" callback for every line still being spoken (or waiting its turn). */
  private readonly waiting = new Set<() => void>();

  constructor(synth: SpeechSynthesis | null = browserSynth()) {
    this.synth = synth;
  }

  /** True while a line is being spoken. The mic ignores input during this time. */
  get speaking(): boolean {
    return this.waiting.size > 0;
  }

  /** Speaks a line and resolves once it has finished (or at once, if it can't be spoken). */
  say(text: string, enabled: boolean): Promise<void> {
    if (!enabled || !this.synth || typeof SpeechSynthesisUtterance === 'undefined') return Promise.resolve();
    const voice = pickVoice(this.synth);
    if (!voice) return Promise.resolve();
    return new Promise<void>((resolve) => {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.voice = voice;
      utterance.lang = voice.lang;
      const finish = () => {
        this.waiting.delete(finish);
        resolve();
      };
      utterance.onend = finish;
      utterance.onerror = finish;
      this.waiting.add(finish);
      this.synth!.speak(utterance);
    });
  }

  /** Stops talking straight away. Every line still waiting counts as finished. */
  cancel(): void {
    this.synth?.cancel();
    for (const finish of [...this.waiting]) finish();
  }
}
