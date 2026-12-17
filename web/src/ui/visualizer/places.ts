// Addresses for drawn pieces. Every box, card, key and badge on the stage carries
// data-vz="<placeKey>", so the animation layer can find where a value starts and
// lands. A piece can also be "pending": laid out, but invisible until a flying
// value arrives on it.
import { createContext } from 'preact';
import { useContext } from 'preact/hooks';
import { placeKey, type Place } from '../../domain/moves';

const NONE: ReadonlySet<string> = new Set();

/** The keys of pieces that are drawn but not shown yet. The Stage provides it. */
export const HiddenPlaces = createContext<ReadonlySet<string>>(NONE);

export function useHiddenPlaces(): ReadonlySet<string> {
  return useContext(HiddenPlaces);
}

/** The data-vz attribute for a place, plus ' vz-pending' to add to its class when hidden. */
export function addressOf(place: Place, hidden: ReadonlySet<string>): { key: string; pending: string } {
  const key = placeKey(place);
  return { key, pending: hidden.has(key) ? ' vz-pending' : '' };
}
