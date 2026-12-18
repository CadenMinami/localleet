import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// The tokens file as plain text, so the test checks the colours the app really uses.
const tokens = readFileSync(join(__dirname, 'tokens.css'), 'utf8');
// Light-mode values live before the dark-mode block; dark mode overrides some of them.
const lightTokens = tokens.split('@media (prefers-color-scheme: dark)')[0];

// Reads a `--name: #rrggbb;` value out of a chunk of CSS. Fails loudly if it's missing.
function token(css: string, name: string): string {
  const match = css.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})\\s*;`));
  if (!match) throw new Error(`--${name} is not set to a #rrggbb colour in tokens.css`);
  return match[1];
}

// WCAG contrast ratio between two #rrggbb colours (1:1 up to 21:1).
function luminance(hex: string): number {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = channels.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

test('labels on bright fills reach 4.5:1', () => {
  const ink = token(lightTokens, 'on-bright');
  expect(ink).toBe('#2b2b2b');
  for (const fill of ['green', 'blue', 'purple', 'orange']) {
    expect(contrast(ink, token(lightTokens, fill)), `--on-bright on --${fill}`).toBeGreaterThanOrEqual(4.5);
  }
});

test('the active nav label reaches 4.5:1 on the blue wash in light mode', () => {
  const label = token(lightTokens, 'nav-active-text');
  expect(label).toBe('#075f8a');
  expect(contrast(label, token(lightTokens, 'blue-wash'))).toBeGreaterThanOrEqual(4.5);
});

test('white on the failed-confirm red reaches 4.5:1', () => {
  // The "count it as failed" button fill lives in app.css, not tokens.css.
  const app = readFileSync(join(__dirname, 'app.css'), 'utf8');
  const fill = app.match(/\.danger \{[^}]*background:\s*(#[0-9a-fA-F]{6})/)?.[1];
  expect(fill).toBe('#d42a2a');
  expect(contrast('#ffffff', fill!)).toBeGreaterThanOrEqual(4.5);
});

test('coloured text reaches 4.5:1 on its own wash and on white in light mode', () => {
  // Selected chips, tags, banners and the Path/Cards switch put coloured text on the matching wash.
  for (const tone of ['green', 'blue', 'red']) {
    const text = token(lightTokens, `${tone}-text`);
    expect(contrast(text, token(lightTokens, `${tone}-wash`)), `--${tone}-text on --${tone}-wash`).toBeGreaterThanOrEqual(4.5);
  }
  // Orange has no wash; it is small text on the page (the streak, a low clock, a "No hire" badge).
  for (const tone of ['green', 'blue', 'red', 'orange', 'gold', 'purple']) {
    expect(contrast(token(lightTokens, `${tone}-text`), token(lightTokens, 'surface')), `--${tone}-text on white`).toBeGreaterThanOrEqual(4.5);
  }
});
