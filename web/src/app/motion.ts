// One place to ask "does this person want less motion?". CSS handles most of it,
// but some things (like confetti) shouldn't be drawn at all, which only JS can decide.

/** True when the system asks for reduced motion. Browsers without matchMedia
 *  (jsdom in tests) are treated as fine with motion. */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
