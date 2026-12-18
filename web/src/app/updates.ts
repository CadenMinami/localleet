// When a new build arrives, the page has to reload to use it. Doing that in the middle
// of a problem would throw away test results, the hint conversation, or a rating you
// haven't picked yet, so wait until you leave the problem. A mock interview counts too:
// reloading in the middle of one would cut it off.

import { parseRoute } from './router';

const solving = () => {
  const name = parseRoute(location.hash).name;
  return name === 'solve' || name === 'interview';
};

export function reloadWhenSafe(reload: () => void = () => location.reload()): void {
  if (!solving()) {
    reload();
    return;
  }
  const onLeave = () => {
    if (solving()) return;
    window.removeEventListener('hashchange', onLeave);
    reload();
  };
  window.addEventListener('hashchange', onLeave);
}
