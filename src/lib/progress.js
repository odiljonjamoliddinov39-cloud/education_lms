// Shared homework-completion math: a homework record only stores a
// submissions map keyed by student id, so "done/total" is always derived
// from the current group roster rather than a stored count that could
// drift out of sync.
export function computeProgress(hw, students) {
  const roster = students.filter((s) => s.groupId === hw.groupId);
  const done = roster.filter((s) => hw.submissions?.[s.id]?.submitted).length;
  const total = roster.length;
  return { done, total, pct: total ? Math.round((done / total) * 100) : 0 };
}
