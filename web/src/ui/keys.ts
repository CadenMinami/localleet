// Keys that do nothing on their own. Pressing one (say, Shift to start a shortcut)
// shouldn't count as "press any key to continue".
const BARE_MODIFIERS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Fn']);

/** True for a key press that is only a modifier key, with nothing else. */
export function isBareModifier(e: KeyboardEvent): boolean {
  return BARE_MODIFIERS.has(e.key);
}
