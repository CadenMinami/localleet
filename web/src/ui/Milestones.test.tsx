import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { Milestones, useUnitBursts } from './Milestones';
import { PathScreen } from './PathScreen';
import { getPref, setPref } from '../app/prefs';
import type { Progress } from '../app/progress';
import type { DuckStage } from '../domain/duck';
import { solve } from '../test/factories';
import { renderWith } from '../test/renderWith';
import { LocalStore } from '../store/db';

beforeEach(() => localStorage.clear());

/** Just the parts of Progress the milestones look at. */
function fakeProgress(stage: DuckStage, units: { slug: string; complete: boolean }[] = []): Progress {
  return { duck: { stage, mood: 'happy' }, path: { units } } as unknown as Progress;
}

/** Pretend the system asks for reduced motion. */
function stubReducedMotion() {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('prefers-reduced-motion: reduce'),
    media: query, onchange: null,
    addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  }));
}

// A tiny screen that lists which units are bursting, to test the hook on its own.
function BurstList({ progress }: { progress: Progress }) {
  const bursting = useUnitBursts(progress);
  return <p data-testid="bursting">{[...bursting].join(',')}</p>;
}

describe('Your duck grew!', () => {
  test('a stage above the one seen shows it; after dismissing it does not come back', () => {
    setPref('duckStageSeen', 'cracked');
    const first = render(<Milestones progress={fakeProgress('duckling')} />);
    expect(screen.getByRole('dialog', { name: 'Your duck grew!' })).toBeTruthy();
    expect(screen.getByRole('img', { name: /duckling/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('dialog'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(getPref('duckStageSeen', 'egg')).toBe('duckling');
    first.unmount();

    render(<Milestones progress={fakeProgress('duckling')} />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('a bare modifier key leaves it up; a plain key dismisses it', () => {
    setPref('duckStageSeen', 'cracked');
    render(<Milestones progress={fakeProgress('duckling')} />);
    for (const key of ['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Fn']) fireEvent.keyDown(document, { key });
    expect(screen.getByRole('dialog', { name: 'Your duck grew!' })).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Enter' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('the same stage shows nothing', () => {
    setPref('duckStageSeen', 'duck');
    render(<Milestones progress={fakeProgress('duck')} />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('a lower stage (streak broke) just updates the pref, silently', () => {
    setPref('duckStageSeen', 'duck');
    render(<Milestones progress={fakeProgress('egg')} />);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(getPref('duckStageSeen', 'egg')).toBe('egg');
  });

  test('with reduced motion nothing animates and there is no confetti', () => {
    stubReducedMotion();
    setPref('duckStageSeen', 'egg');
    const { container } = render(<Milestones progress={fakeProgress('cracked')} />);
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(container.innerHTML).not.toContain('anim-');
    expect(container.querySelector('.confetti')).toBeNull();
  });
});

describe('unit finished', () => {
  test('first run: units already complete are recorded and do not burst', () => {
    render(<BurstList progress={fakeProgress('egg', [{ slug: 'u1', complete: true }, { slug: 'u2', complete: false }])} />);
    expect(screen.getByTestId('bursting').textContent).toBe('');
    expect(getPref<unknown>('unitsCelebrated', null)).toEqual(['u1']);
  });

  test('a newly completed unit bursts once, then is recorded', () => {
    setPref('unitsCelebrated', ['u1']);
    const units = [{ slug: 'u1', complete: true }, { slug: 'u2', complete: true }];
    const first = render(<BurstList progress={fakeProgress('egg', units)} />);
    expect(screen.getByTestId('bursting').textContent).toBe('u2');
    expect(getPref<unknown>('unitsCelebrated', null)).toEqual(['u1', 'u2']);
    first.unmount();

    render(<BurstList progress={fakeProgress('egg', units)} />);
    expect(screen.getByTestId('bursting').textContent).toBe('');
  });

  test("on the path, the finished unit's banner turns gold with confetti", async () => {
    setPref('unitsCelebrated', []);
    setPref('duckStageSeen', 'crowned');
    const store = new LocalStore('milestones-path');
    // Unit 1 is p1, p2, p3 in the small bundle.
    for (const slug of ['p1', 'p2', 'p3']) await store.addAttempt(solve({ problemSlug: slug, localDay: '2026-12-01' }));
    renderWith(<PathScreen />, { store });
    const unit = await screen.findByRole('region', { name: /Unit 1/ });
    const banner = unit.querySelector('.unit-banner')!;
    await waitFor(() => expect(banner.className).toContain('is-burst'));
    expect(banner.className).toContain('anim-burst');
    expect(unit.querySelector('.confetti')).not.toBeNull();
  });

  test('on the path under reduced motion, the banner is gold but nothing animates', async () => {
    stubReducedMotion();
    setPref('unitsCelebrated', []);
    setPref('duckStageSeen', 'crowned');
    const store = new LocalStore('milestones-path-still');
    for (const slug of ['p1', 'p2', 'p3']) await store.addAttempt(solve({ problemSlug: slug, localDay: '2026-12-01' }));
    renderWith(<PathScreen />, { store });
    const unit = await screen.findByRole('region', { name: /Unit 1/ });
    const banner = unit.querySelector('.unit-banner')!;
    await waitFor(() => expect(banner.className).toContain('is-burst'));
    expect(banner.className).not.toContain('anim-');
    expect(unit.querySelector('.confetti')).toBeNull();
  });
});
