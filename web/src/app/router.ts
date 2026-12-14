// Screens are chosen by the part of the address after "#", so the installed app
// works offline from a single page: #/ (path), #/problems, #/solve/<slug>, #/review, #/settings, #/import.

import { useEffect, useState } from 'preact/hooks';

export type Route =
  | { name: 'path' }
  | { name: 'problems' }
  | { name: 'solve'; slug: string }
  | { name: 'review' }
  | { name: 'settings' }
  | { name: 'import' };

export function parseRoute(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (parts[0] === 'solve' && parts[1]) return { name: 'solve', slug: decodeURIComponent(parts[1]) };
  if (parts[0] === 'problems' || parts[0] === 'review' || parts[0] === 'settings' || parts[0] === 'import') return { name: parts[0] };
  return { name: 'path' };
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseRoute(location.hash));
  useEffect(() => {
    const onChange = () => setRoute(parseRoute(location.hash));
    addEventListener('hashchange', onChange);
    return () => removeEventListener('hashchange', onChange);
  }, []);
  return route;
}

export const solveHref = (slug: string) => `#/solve/${encodeURIComponent(slug)}`;
