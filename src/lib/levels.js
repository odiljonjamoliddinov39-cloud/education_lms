// CEFR levels a tariff can be for, and matching them to a group's free-text level.
export const LEVELS = ['A0', 'A1', 'A2', 'A2+', 'B1', 'B2', 'C1', 'C2'];

// "A1", "a1 ", "Level A2", "A2 evening", "A2+" -> 'A1' / 'A1' / 'A2' / 'A2' / 'A2+'; anything else -> ''.
export function levelOf(text) {
  const m = String(text || '').toUpperCase().match(/(?:^|[^A-Z0-9])(A0|A1|A2\+|A2|B1|B2|C1|C2)(?![A-Z0-9+])/);
  return m ? m[1] : '';
}

export function tariffLevelLabel(t) {
  if (!t?.levelFrom) return '';
  return t.levelFrom === t.levelTo ? t.levelFrom : `${t.levelFrom}–${t.levelTo}`;
}

// A tariff with no level fits every group; otherwise the group's level must be inside its range.
export function tariffFits(t, level) {
  if (!t?.levelFrom) return true;
  if (!level) return false;
  const i = LEVELS.indexOf(level);
  return i >= LEVELS.indexOf(t.levelFrom) && i <= LEVELS.indexOf(t.levelTo);
}
