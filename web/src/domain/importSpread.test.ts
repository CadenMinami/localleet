import { spreadImports } from './importSpread';

test('75 imports at 3 per day span 25 days in path order', () => {
  const slugs75 = Array.from({ length: 75 }, (_, i) => `p${i}`);
  const due = spreadImports(slugs75, '2026-12-14', 3);
  expect(due[slugs75[0]]).toBe('2026-12-14');
  expect(due[slugs75[2]]).toBe('2026-12-14');
  expect(due[slugs75[3]]).toBe('2026-12-15');
  expect(due[slugs75[74]]).toBe('2027-01-07');
});

test('default is three per day and nothing in means nothing out', () => {
  expect(spreadImports(['a', 'b', 'c', 'd'], '2026-12-01')).toEqual({ a: '2026-12-01', b: '2026-12-01', c: '2026-12-01', d: '2026-12-02' });
  expect(spreadImports([], '2026-12-01')).toEqual({});
});
