import { render } from '@testing-library/preact';
import { Duck } from './Duck';
import { STAGE_ORDER, type DuckMood } from '../domain/duck';

const MOODS: DuckMood[] = ['happy', 'waiting', 'sleepy', 'sad'];
const LABELS = {
  egg: 'egg',
  cracked: 'hatching',
  duckling: 'duckling',
  duck: 'duck',
  crowned: 'crowned duck',
} as const;

function svgOf(container: Element): SVGSVGElement {
  return container.querySelector('svg')!;
}

test('every stage and mood gets the right label', () => {
  for (const stage of STAGE_ORDER) {
    for (const mood of MOODS) {
      const { container, unmount } = render(<Duck stage={stage} mood={mood} size={96} />);
      const svg = svgOf(container);
      expect(svg.getAttribute('role')).toBe('img');
      expect(svg.getAttribute('aria-label')).toBe(`Duck: ${LABELS[stage]}, ${mood}`);
      unmount();
    }
  }
});

test('only the crowned duck wears the crown', () => {
  for (const stage of STAGE_ORDER) {
    const { container, unmount } = render(<Duck stage={stage} mood="waiting" size={96} />);
    expect(container.querySelector('[data-part="crown"]') !== null).toBe(stage === 'crowned');
    unmount();
  }
});

test('a sleepy duck shows z z, an awake one does not', () => {
  for (const stage of STAGE_ORDER) {
    const sleepy = render(<Duck stage={stage} mood="sleepy" size={96} />);
    expect(sleepy.container.querySelector('[data-part="zzz"]')).not.toBeNull();
    sleepy.unmount();
  }
  const awake = render(<Duck stage="duck" mood="happy" size={96} />);
  expect(awake.container.querySelector('[data-part="zzz"]')).toBeNull();
});

test('eggs have no duck body', () => {
  for (const stage of ['egg', 'cracked'] as const) {
    const { container, unmount } = render(<Duck stage={stage} mood="waiting" size={96} />);
    expect(container.querySelector('[data-part="body"]')).toBeNull();
    expect(container.querySelector('[data-part="egg"]')).not.toBeNull();
    unmount();
  }
  const { container } = render(<Duck stage="duckling" mood="waiting" size={96} />);
  expect(container.querySelector('[data-part="body"]')).not.toBeNull();
});

test('a sad duck has a tear', () => {
  const { container } = render(<Duck stage="duck" mood="sad" size={96} />);
  expect(container.querySelector('[data-part="tear"]')).not.toBeNull();
});

test('animate adds the matching class and size sets the width', () => {
  const hop = render(<Duck stage="duck" mood="happy" size={120} animate="hop" />);
  const svg = svgOf(hop.container);
  expect(svg.classList.contains('anim-hop')).toBe(true);
  expect(svg.getAttribute('width')).toBe('120');
  hop.unmount();

  const pop = render(<Duck stage="duck" mood="happy" size={96} animate="pop" />);
  expect(svgOf(pop.container).classList.contains('anim-pop')).toBe(true);
  pop.unmount();

  const still = render(<Duck stage="duck" mood="happy" size={96} animate={null} />);
  expect(svgOf(still.container).getAttribute('class') ?? '').not.toMatch(/anim-/);
});
