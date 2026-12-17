import { CODE_COLORS } from './editorTheme';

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

test('every code colour reaches 4.5:1 on its background', () => {
  for (const colour of Object.values(CODE_COLORS.light)) expect(contrast(colour, '#ffffff')).toBeGreaterThanOrEqual(4.5);
  for (const colour of Object.values(CODE_COLORS.dark)) expect(contrast(colour, '#1a2a31')).toBeGreaterThanOrEqual(4.5);
});

test('uses the spec colours', () => {
  expect(CODE_COLORS.light.keyword).toBe('#8331c4');
  expect(CODE_COLORS.dark.keyword).toBe('#d6a8ff');
  expect(CODE_COLORS.light.name).toBe('#0a6a9c');
  expect(CODE_COLORS.dark.name).toBe('#7fd3ff');
  expect(CODE_COLORS.light.literal).toBe('#a0520a');
  expect(CODE_COLORS.dark.literal).toBe('#ffc56b');
  expect(CODE_COLORS.light.comment).toBe('#6b7780');
  expect(CODE_COLORS.dark.comment).toBe('#93a6b0');
});
