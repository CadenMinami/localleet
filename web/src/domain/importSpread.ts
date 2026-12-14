// Problems the user already did elsewhere still need reviewing, but not all at once:
// they fall due a few per day, earliest units first.

import { addDays } from './schedule';

export const IMPORTS_PER_DAY = 3;

export function spreadImports(slugsInPathOrder: string[], startDay: string, perDay = IMPORTS_PER_DAY): Record<string, string> {
  const due: Record<string, string> = {};
  slugsInPathOrder.forEach((slug, i) => {
    due[slug] = addDays(startDay, Math.floor(i / perDay));
  });
  return due;
}
