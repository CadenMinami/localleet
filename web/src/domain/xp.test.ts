import { attemptXp, levelFor } from './xp';
import { solve } from '../test/factories';

test('xp: medium no hints 30, medium level-3 hint 10, import 0, failed 0', () => {
  expect(attemptXp(solve({ maxHintLevel: 0 }), 'medium')).toBe(30);
  expect(attemptXp(solve({ maxHintLevel: 3 }), 'medium')).toBe(10);
  expect(attemptXp(solve({ kind: 'import', rating: null }), 'hard')).toBe(0);
  expect(attemptXp(solve({ passed: false, rating: 'failed' }), 'hard')).toBe(0);
});

test('xp: base amounts and small hints do not reduce it', () => {
  expect(attemptXp(solve({ maxHintLevel: 1 }), 'easy')).toBe(10);
  expect(attemptXp(solve({ maxHintLevel: 2 }), 'hard')).toBe(40);
  expect(attemptXp(solve({ maxHintLevel: 0 }), 'hard')).toBe(60);
  expect(attemptXp(solve({ maxHintLevel: 3 }), 'easy')).toBe(5);
});

test('levels are 200 xp each, starting at level 1', () => {
  expect(levelFor(0)).toEqual({ level: 1, intoLevel: 0, perLevel: 200 });
  expect(levelFor(450)).toEqual({ level: 3, intoLevel: 50, perLevel: 200 });
});
