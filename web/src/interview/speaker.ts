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

/** How long a line may take, once it starts, before we stop waiting for its end event: about
 *  90 ms a character plus a little, capped at 20 s. Chrome sometimes never sends the end
 *  event, and the mic stays muted while a line is "speaking", so this must not wait forever. */
function speakingLimitMs(text: string): number {
  return Math.min(20_000, 1500 + 90 * text.length);
}

/** Extra time a queued line may wait for its turn. If its start event never comes either,
 *  we give up this long past its usual limit, counted from when it was queued. */
const START_GRACE_MS = 30_000;

export class Speaker {
  private readonly synth: SpeechSynthesis | null;
  /** The voice picked so far. Chrome fills its voice list in late, so this is set as soon as it does. */
  private voice: SpeechSynthesisVoice | null = null;
  /** One "finished" callback for every line still being spoken (or waiting its turn). */
  private readonly waiting = new Set<() => void>();

  constructor(synth: SpeechSynthesis | null = browserSynth()) {
    this.synth = synth;
    if (!synth) return;
    // Ask for the voices now, and again whenever the browser says the list changed, so the
    // very first line already has a voice instead of being skipped.
    this.voice = pickVoice(synth);
    synth.addEventListener?.('voiceschanged', () => {
      this.voice = pickVoice(synth) ?? this.voice;
    });
  }

  /** True while a line is being spoken. The mic ignores input during this time. */
  get speaking(): boolean {
    return this.waiting.size > 0;
  }

  /** Speaks a line and resolves once it has finished (or at once, if it can't be spoken). */
  say(text: string, enabled: boolean): Promise<void> {
    const synth = this.synth;
    if (!enabled || !synth || typeof SpeechSynthesisUtterance === 'undefined') return Promise.resolve();
    this.voice ??= pickVoice(synth);
    const voice = this.voice;
    if (!voice) return Promise.resolve();
    return new Promise<void>((resolve) => {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.voice = voice;
      utterance.lang = voice.lang;
      const limit = speakingLimitMs(text);
      let watchdog: ReturnType<typeof setTimeout> | undefined;
      const finish = () => {
        clearTimeout(fallback);
        clearTimeout(watchdog);
        this.waiting.delete(finish);
        resolve();
      };
      // A line queued behind another only starts once that one ends, so its time limit
      // counts from its own start. If the start never comes, the fallback gives up instead.
      const fallback = setTimeout(finish, START_GRACE_MS + limit);
      utterance.onstart = () => {
        clearTimeout(fallback);
        clearTimeout(watchdog);
        watchdog = setTimeout(finish, limit);
      };
      utterance.onend = finish;
      utterance.onerror = finish;
      this.waiting.add(finish);
      synth.speak(utterance);
    });
  }

  /** Stops talking straight away. Every line still waiting counts as finished. */
  cancel(): void {
    this.synth?.cancel();
    for (const finish of [...this.waiting]) finish();
  }
}
