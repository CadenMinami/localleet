// When a new build arrives, the page has to reload to use it. Doing that in the middle
// of a problem would throw away test results, the hint conversation, or a rating you
// haven't picked yet, so wait until you leave the problem.

import { parseRoute } from './router';

const solving = () => parseRoute(location.hash).name === 'solve';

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
