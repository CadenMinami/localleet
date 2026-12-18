import { InterviewEngine, isQuestion, statesComplexity, type EngineDeps } from './engine';

const NUDGE = "Talk me through what you're thinking.";
const FIVE_MIN = 'About five minutes left.';
const TIME_UP = "We're out of time, so let's wrap up.";
const ASK_COMPLEXITY = "What's the time and space complexity of your solution?";
const EDGE_FALLBACK = 'What happens with an empty input?';
const ASK_TESTS = 'How would you test this?';
const THANKS = "Thanks, that's everything I wanted to ask.";

/** A turn request the test answers by hand. */
interface PendingTurn {
  mode: 'answer' | 'edge_case';
  question?: string;
  resolve: (reply: string | 'unreachable') => void;
  reject: (err: unknown) => void;
}

/** Builds an engine with a fake clock, a recording `say` and hand-resolved turns. */
function setup(minutes = 35, starter = 'def solve():\n    pass') {
  let clock = 1_000_000;
  const said: string[] = [];
  const turns: PendingTurn[] = [];
  const deps: EngineDeps = {
    say: (text) => { said.push(text); },
    askTurn: (mode, question) => new Promise((resolve, reject) => { turns.push({ mode, question, resolve, reject }); }),
    now: () => clock,
  };
  const engine = new InterviewEngine(deps, { minutes, starter });
  /** Moves the clock forward by `sec` seconds, ticking once per second like the screen does. */
  const advance = (sec: number) => {
    for (let i = 0; i < sec; i++) { clock += 1000; engine.tick(); }
  };
  /** Moves the clock without ticking. */
  const jump = (sec: number) => { clock += sec * 1000; };
  return { engine, said, turns, advance, jump };
}

/** Lets resolved promises run their `.then` callbacks. */
const flush = () => new Promise<void>((r) => setTimeout(r, 0));

describe('isQuestion', () => {
  it.each([
    ['can the array be empty?', true],
    ["what if it's sorted", true],
    ["so I think I'll use a hash map", false],
    ['how about I just loop twice and then check each pair against the target value and keep going until we find it or run out of pairs to check here', false],
    ['  is it okay to mutate the input  ', true],
    ['Am I allowed extra memory', true],
    ['I wonder?', true],
    ['', false],
  ])('%j -> %s', (text, expected) => {
    expect(isQuestion(text)).toBe(expected);
  });

  it('the long example really is over 25 words', () => {
    const long = 'how about I just loop twice and then check each pair against the target value and keep going until we find it or run out of pairs to check here';
    expect(long.split(/\s+/).length).toBeGreaterThan(25);
  });
});

describe('statesComplexity', () => {
  it.each([
    ['O of n', true],
    ['O(n log n)', true],
    ['big o', true],
    ['this runs in linear time', true],
    ['oh no', false],
    ['of one', false],
  ])('%j -> %s', (text, expected) => {
    expect(statesComplexity(text)).toBe(expected);
  });
});

describe('starting', () => {
  it('counts down from the full length', () => {
    const { engine, jump } = setup(25);
    expect(engine.phase).toBe('live');
    expect(engine.remainingSec).toBe(25 * 60);
    jump(61);
    expect(engine.remainingSec).toBe(25 * 60 - 61);
    expect(engine.followUp).toBeNull();
  });
});

describe('heard', () => {
  it('logs a you line with a timestamp rounded to a tenth', () => {
    const { engine, jump } = setup();
    jump(3.27);
    engine.heard('hello there', 1);
    expect(engine.transcript).toEqual([{ at: 3.3, who: 'you', text: 'hello there' }]);
  });

  it('marks typed lines', () => {
    const { engine } = setup();
    engine.heard('typed note', 0, true);
    expect(engine.transcript[0]).toEqual({ at: 0, who: 'you', text: 'typed note', typed: true });
  });

  it('ignores empty or whitespace-only text', () => {
    const { engine } = setup();
    engine.heard('   ', 2);
    engine.heard('', 2);
    expect(engine.transcript).toEqual([]);
  });

  it('answers a question: says the reply and logs it', async () => {
    const { engine, said, turns, jump } = setup();
    engine.heard('can the array be empty?', 2);
    expect(turns).toHaveLength(1);
    expect(turns[0].mode).toBe('answer');
    expect(turns[0].question).toBe('can the array be empty?');
    jump(2);
    turns[0].resolve('Yes, it can be empty.');
    await flush();
    expect(said).toEqual(['Yes, it can be empty.']);
    expect(engine.transcript[1]).toEqual({ at: 2, who: 'interviewer', text: 'Yes, it can be empty.' });
  });

  it('says nothing for an empty reply or unreachable', async () => {
    const { engine, said, turns } = setup();
    engine.heard('is the input sorted?', 2);
    turns[0].resolve('');
    await flush();
    engine.heard('are there duplicates?', 2);
    turns[1].resolve('unreachable');
    await flush();
    expect(said).toEqual([]);
    expect(engine.transcript.map((l) => l.who)).toEqual(['you', 'you']);
  });

  it('does not ask a second question while the first is pending', async () => {
    const { engine, turns } = setup();
    engine.heard('can the array be empty?', 2);
    engine.heard('are there negatives?', 2);
    expect(turns).toHaveLength(1);
    expect(engine.transcript).toHaveLength(2);
    turns[0].resolve('Sure.');
    await flush();
    engine.heard('what about duplicates?', 2);
    expect(turns).toHaveLength(2);
  });

  it('does not ask about plain statements', () => {
    const { engine, turns } = setup();
    engine.heard("so I think I'll use a hash map", 2);
    expect(turns).toHaveLength(0);
  });

  it('gives a new transcript array when a line is added', () => {
    const { engine } = setup();
    const before = engine.transcript;
    engine.heard('hello', 1);
    expect(engine.transcript).not.toBe(before);
    expect(before).toHaveLength(0);
  });

  it('drops an answer that arrives after done()', async () => {
    const { engine, said, turns } = setup();
    engine.heard('can the array be empty?', 2);
    engine.done();
    turns[0].resolve('Yes.');
    await flush();
    expect(said).not.toContain('Yes.');
    expect(engine.transcript.some((l) => l.text === 'Yes.')).toBe(false);
  });

  it('notifies subscribers when an answer arrives', async () => {
    const { engine, turns } = setup();
    engine.heard('can the array be empty?', 2);
    const fn = vi.fn();
    engine.subscribe(fn);
    turns[0].resolve('Yes.');
    await flush();
    expect(fn).toHaveBeenCalled();
  });

  it('treats a rejected answer request as unreachable and can ask again', async () => {
    const { engine, said, turns } = setup();
    engine.heard('can the array be empty?', 2);
    turns[0].reject(new Error('network down'));
    await flush();
    expect(said).toEqual([]);
    engine.heard('are there negatives?', 2);
    expect(turns).toHaveLength(2);
  });

  it('notifies subscribers, and stops after unsubscribe', () => {
    const { engine } = setup();
    const fn = vi.fn();
    const off = engine.subscribe(fn);
    engine.heard('hi', 1);
    expect(fn).toHaveBeenCalled();
    const calls = fn.mock.calls.length;
    off();
    engine.heard('again', 1);
    expect(fn.mock.calls.length).toBe(calls);
  });
});

describe('nudges', () => {
  it('nudges at 90 s of quiet, not at 89', () => {
    const { engine, said, advance } = setup();
    advance(89);
    expect(said).toEqual([]);
    advance(1);
    expect(said).toEqual([NUDGE]);
    expect(engine.transcript).toEqual([{ at: 90, who: 'interviewer', text: NUDGE }]);
  });

  it('speaking or editing resets the quiet timer', () => {
    const { engine, said, advance } = setup();
    advance(80);
    engine.edited('x = 1');
    advance(89);
    expect(said).toEqual([]);
    engine.heard('thinking out loud', 2);
    advance(89);
    expect(said).toEqual([]);
    advance(1);
    expect(said).toEqual([NUDGE]);
  });

  it('nudges at most three times', () => {
    const { said, advance } = setup(45);
    advance(90 * 5);
    expect(said.filter((s) => s === NUDGE)).toHaveLength(3);
  });

  it('counts the next 90 s from the last nudge', () => {
    const { said, advance } = setup();
    advance(90);
    advance(89);
    expect(said).toEqual([NUDGE]);
    advance(1);
    expect(said).toEqual([NUDGE, NUDGE]);
  });
});

describe('five-minute warning', () => {
  it('warns once when 5 minutes are left', () => {
    const { engine, said, advance, jump } = setup(25);
    jump(20 * 60 - 2);
    engine.heard('still going', 1);
    advance(1);
    expect(said).toEqual([]);
    advance(1);
    expect(said).toEqual([FIVE_MIN]);
    engine.heard('ok', 1);
    advance(5);
    expect(said).toEqual([FIVE_MIN]);
  });

  it('does not warn when the interview is only five minutes long', () => {
    const { said, engine, advance } = setup(5);
    engine.heard('go', 1);
    advance(1);
    expect(said).not.toContain(FIVE_MIN);
  });
});

describe('time up', () => {
  it('says time is up and moves to wrap-up', () => {
    const { engine, said, jump, advance } = setup(25);
    jump(25 * 60 - 1);
    engine.heard('almost there', 1);
    advance(1);
    expect(engine.remainingSec).toBe(0);
    expect(engine.phase).toBe('wrapup');
    expect(said).toEqual([TIME_UP, ASK_COMPLEXITY]);
    expect(engine.followUp).toBe(0);
  });
});

describe('follow-ups', () => {
  it('asks complexity first, then the edge case, then testing, then finishes', async () => {
    const { engine, said, turns, advance } = setup();
    engine.heard('I will use a hash map', 3);
    engine.done();
    expect(engine.phase).toBe('wrapup');
    expect(said).toEqual([ASK_COMPLEXITY]);
    expect(engine.followUp).toBe(0);

    engine.heard('it is O of n time', 3);
    advance(4);
    expect(engine.followUp).toBe(0);
    advance(1);
    // The edge case is being fetched: index moves on, nothing said yet.
    expect(engine.followUp).toBe(1);
    expect(turns.at(-1)?.mode).toBe('edge_case');
    expect(said).toEqual([ASK_COMPLEXITY]);

    turns.at(-1)!.resolve('What if the target appears twice?');
    await flush();
    expect(said.at(-1)).toBe('What if the target appears twice?');

    engine.heard('then I return the first pair', 2);
    advance(5);
    expect(engine.followUp).toBe(2);
    expect(said.at(-1)).toBe(ASK_TESTS);

    engine.next();
    expect(said.at(-1)).toBe(THANKS);
    expect(engine.phase).toBe('finished');
    expect(engine.followUp).toBeNull();
    expect(engine.transcript.at(-1)).toMatchObject({ who: 'interviewer', text: THANKS });
  });

  it('says it is thinking only while the edge case is being fetched', async () => {
    const { engine, turns } = setup();
    expect(engine.thinking).toBe(false);
    engine.done();
    // The complexity question is asked straight away, so nothing to wait for.
    expect(engine.thinking).toBe(false);
    engine.next();
    expect(engine.thinking).toBe(true);
    turns.at(-1)!.resolve('Any duplicates?');
    await flush();
    expect(engine.thinking).toBe(false);
    engine.next();
    engine.next();
    expect(engine.phase).toBe('finished');
    expect(engine.thinking).toBe(false);
  });

  it('skips the complexity question when it was already stated', async () => {
    const { engine, said, turns } = setup();
    engine.heard('this is O(n) with a hash map', 3);
    engine.done();
    expect(engine.followUp).toBe(0);
    expect(turns.at(-1)?.mode).toBe('edge_case');
    expect(said).toEqual([]);
    turns.at(-1)!.resolve('Any duplicates?');
    await flush();
    expect(said).toEqual(['Any duplicates?']);
  });

  it.each(['unreachable', ''])('falls back to the empty-input question on %j', async (reply) => {
    const { engine, said, turns } = setup();
    engine.heard('linear time overall', 3);
    engine.done();
    turns.at(-1)!.resolve(reply);
    await flush();
    expect(said).toEqual([EDGE_FALLBACK]);
  });

  it('uses the fallback for a whitespace-only edge case', async () => {
    const { engine, said, turns } = setup();
    engine.heard('linear time overall', 3);
    engine.done();
    turns.at(-1)!.resolve('   ');
    await flush();
    expect(said).toEqual([EDGE_FALLBACK]);
  });

  it('falls back when the edge-case request rejects', async () => {
    const { engine, said, turns } = setup();
    engine.heard('linear time overall', 3);
    engine.done();
    turns.at(-1)!.reject(new Error('network down'));
    await flush();
    expect(said).toEqual([EDGE_FALLBACK]);
  });

  it('next() before the edge case arrives skips it and ignores the late reply', async () => {
    const { engine, said, turns } = setup();
    engine.heard('linear time overall', 3);
    engine.done();
    expect(engine.followUp).toBe(0);
    engine.next();
    expect(engine.followUp).toBe(1);
    expect(said).toEqual([ASK_TESTS]);
    turns.at(-1)!.resolve('What about duplicates?');
    await flush();
    expect(said).toEqual([ASK_TESTS]);
    expect(engine.transcript.some((l) => l.text === 'What about duplicates?')).toBe(false);
  });

  it('never asks in finished', () => {
    const { engine, turns } = setup();
    engine.heard('linear time overall', 3);
    engine.done();
    engine.next();
    engine.next();
    expect(engine.phase).toBe('finished');
    const asked = turns.length;
    engine.heard('can I ask one more thing?', 2);
    expect(turns).toHaveLength(asked);
    expect(engine.transcript.at(-1)).toMatchObject({ who: 'you', text: 'can I ask one more thing?' });
  });

  it('waits for an answer before the 5 s quiet rule applies', () => {
    const { engine, advance } = setup();
    engine.done();
    advance(30);
    expect(engine.followUp).toBe(0);
  });

  it('next() advances even with no answer', async () => {
    const { engine, said, turns } = setup();
    engine.done();
    engine.next();
    turns.at(-1)!.resolve('Edge?');
    await flush();
    engine.next();
    expect(said).toEqual([ASK_COMPLEXITY, 'Edge?', ASK_TESTS]);
    engine.next();
    expect(engine.phase).toBe('finished');
  });

  it('done() only works from live', () => {
    const { engine, said } = setup();
    engine.done();
    engine.done();
    expect(said).toEqual([ASK_COMPLEXITY]);
  });

  it('does not answer questions after live', () => {
    const { engine, turns } = setup();
    engine.done();
    engine.heard('can I use a set?', 2);
    expect(turns).toHaveLength(0);
    expect(engine.transcript.at(-1)).toMatchObject({ who: 'you', text: 'can I use a set?' });
  });

  it('does not nudge or warn outside live', () => {
    const { engine, said, advance } = setup(10);
    engine.done();
    advance(9 * 60);
    expect(said).toEqual([ASK_COMPLEXITY]);
  });
});

describe('facts', () => {
  it('measures a scripted session', async () => {
    const starter = 'def solve():\n    pass';
    const { engine, turns, jump, advance } = setup(35, starter);
    jump(10);
    engine.heard('can the array be empty?', 4); // t=10
    turns[0].resolve('Yes.');
    await flush();
    jump(10);
    engine.edited('  ' + starter + '\n'); // t=20, same as the starter once trimmed
    jump(20);
    engine.edited('def solve():\n    return 1'); // t=40, first real code
    jump(20);
    engine.heard('I will loop once', 6); // t=60
    engine.ran();
    engine.ran();
    jump(5);
    engine.heard('typing a note', 0, true); // t=65
    jump(35);
    engine.done(); // live ends at t=100
    engine.heard('it runs in linear time', 5); // t=100, in wrapup
    advance(5); // t=105, moves to the edge case
    turns.at(-1)!.resolve('unreachable');
    await flush();
    engine.next();
    engine.next(); // finished at t=105
    jump(50);

    expect(engine.phase).toBe('finished');
    expect(engine.facts()).toEqual({
      durationSec: 105,
      firstCodeSec: 40,
      longestSilenceSec: 50, // t=10 -> t=60
      talkShare: (4 + 6) / 100, // the wrap-up answer doesn't count
      questionsAsked: 1,
      complexityStated: true,
      ranCode: 2,
    });
  });

  it('works while still live', () => {
    const { engine, jump } = setup();
    jump(30);
    const f = engine.facts();
    expect(f.durationSec).toBe(30);
    expect(f.longestSilenceSec).toBe(30);
    expect(f.firstCodeSec).toBeNull();
    expect(f.talkShare).toBe(0);
    expect(f.complexityStated).toBe(false);
  });

  it('caps talk share at 1 and is 0 with no live time', () => {
    const { engine, jump } = setup();
    expect(engine.facts().talkShare).toBe(0);
    jump(10);
    engine.heard('a very long ramble', 60);
    expect(engine.facts().talkShare).toBe(1);
  });
});
