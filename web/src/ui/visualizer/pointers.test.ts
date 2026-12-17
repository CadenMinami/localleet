import { followScroll, movedPointer } from './pointers';

describe('keeping a moved pointer in view', () => {
  const none = () => false;

  test('the pointer whose slot changed is the one to follow', () => {
    const before = new Map([['l', 1], ['r', 26]]);
    expect(movedPointer(before, [{ name: 'l', slot: 1 }, { name: 'r', slot: 25 }], none)).toBe(25);
  });

  test('nothing to follow on the first drawing or when nothing moved', () => {
    expect(movedPointer(null, [{ name: 'l', slot: 1 }], none)).toBeNull();
    expect(movedPointer(new Map([['l', 1]]), [{ name: 'l', slot: 1 }], none)).toBeNull();
  });

  // Two pointers far apart would otherwise swing the row back and forth every step.
  test('while any pointer is still on screen, the row stays put', () => {
    const before = new Map([['l', 1], ['r', 26]]);
    const onScreen = (slot: number) => slot < 7;
    expect(movedPointer(before, [{ name: 'l', slot: 1 }, { name: 'r', slot: 25 }], onScreen)).toBeNull();
  });

  test('a cell already on screen needs no scroll', () => {
    expect(followScroll(96, 48, 0, 390)).toBeNull();
  });

  test('a cell off to the right (or left) is scrolled to the middle', () => {
    expect(followScroll(1200, 48, 0, 390)).toBe(1200 + 24 - 195);
    expect(followScroll(48, 48, 900, 390)).toBe(0); // never past the start
  });
});

import { cellWidth } from './format';

describe('cellWidth', () => {
  it('keeps the normal box when every value is short', () => {
    expect(cellWidth(['1', '-12', '1000'])).toBeNull();
    expect(cellWidth([])).toBeNull();
  });
  it('widens every box to the longest value, up to the cut-off', () => {
    expect(cellWidth(['1', "'pots'"])).toContain('calc(6 *');
    expect(cellWidth(["'a very long word'"])).toContain('calc(8 *');
  });
});
