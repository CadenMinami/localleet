import { expect, test } from 'vitest';
import { ratingOverridesFrom, reflectionsFrom } from './hooks';
import { kvMap } from '../test/factories';

test('rating overrides and reflections are read from kv, bad values ignored', () => {
  const kv = kvMap({ 'rating:a1': 'shaky', 'rating:a2': 'great', 'reflect:a1': { tags: ['edge-case'], missed: 'empty input' } });
  expect(ratingOverridesFrom(kv)).toEqual({ a1: 'shaky' });
  expect(reflectionsFrom(kv)).toEqual({ a1: { tags: ['edge-case'], missed: 'empty input', keyIdea: '' } });
});
