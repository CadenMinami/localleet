// Screens are chosen by the part of the address after "#", so the installed app
// works offline from a single page: #/ (path), #/problems, #/solve/<slug>, #/review, #/settings, #/import,
// and for mock interviews #/interview/<slug>, #/interviews (the history) and #/report/<id>.

import { useEffect, useState } from 'preact/hooks';

export type Route =
  | { name: 'path' }
  | { name: 'problems' }
  | { name: 'solve'; slug: string }
  | { name: 'review' }
  | { name: 'settings' }
  | { name: 'import' }
  | { name: 'interview'; slug: string }
  | { name: 'interviews' }
  | { name: 'report'; id: string };

export function parseRoute(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (parts[0] === 'solve' && parts[1]) return { name: 'solve', slug: decodeURIComponent(parts[1]) };
  if (parts[0] === 'interview' && parts[1]) return { name: 'interview', slug: decodeURIComponent(parts[1]) };
  if (parts[0] === 'report' && parts[1]) return { name: 'report', id: decodeURIComponent(parts[1]) };
  if (parts[0] === 'interviews') return { name: 'interviews' };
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
export const interviewHref = (slug: string) => `#/interview/${encodeURIComponent(slug)}`;
export const reportHref = (id: string) => `#/report/${encodeURIComponent(id)}`;
