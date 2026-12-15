import { getPref, MAP_VIEW_KEY, setPref } from './prefs';

beforeEach(() => localStorage.clear());

test('a saved pref reads back, stored under the leetlocal. prefix', () => {
  setPref(MAP_VIEW_KEY, 'cards');
  expect(getPref(MAP_VIEW_KEY, 'path')).toBe('cards');
  expect(localStorage.getItem('leetlocal.mapView')).not.toBeNull();
});

test('missing or junk values fall back', () => {
  expect(getPref(MAP_VIEW_KEY, 'path')).toBe('path');
  localStorage.setItem('leetlocal.mapView', '{not json');
  expect(getPref(MAP_VIEW_KEY, 'path')).toBe('path');
  // Valid JSON of the wrong type is junk too.
  localStorage.setItem('leetlocal.mapView', '42');
  expect(getPref(MAP_VIEW_KEY, 'path')).toBe('path');
});
