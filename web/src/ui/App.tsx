// The frame around every screen: navigation (bottom bar on phones, side rail on
// wider screens) and choosing which screen to show from the address.

import type { ComponentChildren } from 'preact';
import { useRoute, type Route } from '../app/router';
import { SolveScreen, type HintSlotProps } from './SolveScreen';

const NAV: { name: Route['name']; href: string; label: string; icon: string }[] = [
  { name: 'path', href: '#/', label: 'Path', icon: '◎' },
  { name: 'problems', href: '#/problems', label: 'Problems', icon: '☰' },
  { name: 'review', href: '#/review', label: 'Review', icon: '↻' },
  { name: 'settings', href: '#/settings', label: 'Settings', icon: '⚙' },
];

export interface ScreenSlots {
  path: () => ComponentChildren;
  problems: () => ComponentChildren;
  review: () => ComponentChildren;
  settings: () => ComponentChildren;
  import: () => ComponentChildren;
  hints?: (props: HintSlotProps) => ComponentChildren;
}

export function App({ screens }: { screens: ScreenSlots }) {
  const route = useRoute();
  const current = route.name === 'solve' ? 'path' : route.name === 'import' ? 'settings' : route.name;
  return (
    <div class={`app route-${route.name}`}>
      <nav class="nav" aria-label="Main">
        {NAV.map((item) => (
          <a href={item.href} class={current === item.name ? 'is-current' : ''} aria-current={current === item.name ? 'page' : undefined}>
            <span class="nav-icon" aria-hidden="true">{item.icon}</span>
            <span class="nav-label">{item.label}</span>
          </a>
        ))}
      </nav>
      <main class="main">
        {route.name === 'solve' ? <SolveScreen key={route.slug} slug={route.slug} renderHints={screens.hints} />
          : screens[route.name]()}
      </main>
    </div>
  );
}
