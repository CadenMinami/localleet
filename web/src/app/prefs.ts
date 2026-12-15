// Small settings that belong to this device only, like which map view you like.
// They live in localStorage (not the synced store), so each device keeps its own.

const PREFIX = 'leetlocal.';

/** Which way the home map is drawn: the winding path or a grid of unit cards. */
export const MAP_VIEW_KEY = 'mapView';
export type MapView = 'path' | 'cards';

/** Reads a saved pref. Anything missing, unreadable, or of the wrong type gives
 *  back the fallback, so a bad value can never break the screen. */
export function getPref<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (raw === null) return fallback;
    const value: unknown = JSON.parse(raw);
    return typeof value === typeof fallback ? (value as T) : fallback;
  } catch {
    return fallback;
  }
}

/** Saves a pref. If storage is full or blocked (private browsing), it quietly
 *  doesn't stick; the app still works, it just forgets next time. */
export function setPref(key: string, value: unknown): void {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Nothing useful to do; see above.
  }
}
