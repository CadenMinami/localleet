import { interviewHref, parseRoute, reportHref } from './router';

test('interview, history and report addresses each have a route', () => {
  expect(parseRoute('#/interview/two-sum')).toEqual({ name: 'interview', slug: 'two-sum' });
  expect(parseRoute('#/interviews')).toEqual({ name: 'interviews' });
  expect(parseRoute('#/report/abc-123')).toEqual({ name: 'report', id: 'abc-123' });
  expect(parseRoute('#/interview')).toEqual({ name: 'path' });
});

test('the links round-trip through the parser', () => {
  expect(parseRoute(interviewHref('two-sum'))).toEqual({ name: 'interview', slug: 'two-sum' });
  expect(parseRoute(reportHref('a b'))).toEqual({ name: 'report', id: 'a b' });
});
