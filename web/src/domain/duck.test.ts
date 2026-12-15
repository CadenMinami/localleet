import { describe, expect, it } from 'vitest';
import { duckMood, duckStage, STAGE_ORDER } from './duck';
import { solve } from '../test/factories';

describe('duckStage', () => {
  it.each([
    [0, 'egg'], [1, 'cracked'], [2, 'cracked'], [3, 'duckling'],
    [6, 'duckling'], [7, 'duck'], [29, 'duck'], [30, 'crowned'],
  ])('streak %i is %s', (streak, stage) => {
    expect(duckStage(streak)).toBe(stage);
  });

  it('lists stages from youngest to oldest', () => {
    expect(STAGE_ORDER).toEqual(['egg', 'cracked', 'duckling', 'duck', 'crowned']);
  });
});

describe('duckMood', () => {
  const today = '2026-12-14';
  const day = (localDay: string) => solve({ localDay, passed: true });

  it('is happy when the goal is met today', () => {
    expect(duckMood([day(today)], 1, today, 10)).toBe('happy');
  });

  it('is waiting in the daytime with nothing today', () => {
    expect(duckMood([], 1, today, 10)).toBe('waiting');
  });

  it('is sleepy in the evening with nothing today', () => {
    expect(duckMood([], 1, today, 21)).toBe('sleepy');
  });

  it('is sad when a streak of 2+ just broke', () => {
    const attempts = [day('2026-12-11'), day('2026-12-12')];
    expect(duckMood(attempts, 1, today, 10)).toBe('sad');
  });

  it('is not sad when the broken streak was only 1 day', () => {
    expect(duckMood([day('2026-12-12')], 1, today, 10)).toBe('waiting');
  });

  it('is happy, not sad, once today is met after a break', () => {
    const attempts = [day('2026-12-11'), day('2026-12-12'), day(today)];
    expect(duckMood(attempts, 1, today, 10)).toBe('happy');
  });
});
