import { thisDate } from './money.js';

export const monthEnd = (m) => { const [y, mm] = m.split('-').map(Number); return `${m}-${String(new Date(Date.UTC(y, mm, 0)).getUTCDate()).padStart(2, '0')}`; };
export const prevMonth = (m) => { const [y, mm] = m.split('-').map(Number); return new Date(Date.UTC(y, mm - 2, 1)).toISOString().slice(0, 7); };

// The report period: this month, last month, or a chosen range of days.
export function periodFor(kind, range) {
  const today = thisDate();
  const m = today.slice(0, 7);
  if (kind === 'previous') { const p = prevMonth(m); return { kind, from: `${p}-01`, to: monthEnd(p) }; }
  if (kind === 'range' && range?.from) return { kind, from: range.from, to: range.to || range.from };
  return { kind: 'current', from: `${m}-01`, to: monthEnd(m) };
}
export const periodQuery = (p) => `from=${p.from}&to=${p.to}`;

// 1 234 567 so'm
export const money = (n, unit = '') => `${Math.round(Number(n) || 0).toLocaleString('en-US').replace(/,/g, ' ')}${unit ? ` ${unit}` : ''}`;

// Short date for tables: 12-noyabr style is language specific, so keep it plain: 2026-11-12.
export const niceDate = (d) => d || '';

// "fixed 4 000 000 · 2 rules · 20% per lesson · loyalty bonus" — what a person's KPI settings say, in words.
export function kpiSummary(kpi, f) {
  if (!kpi) return f.cat.noKpi;
  const s = f.kpi.summary;
  const parts = [];
  if (kpi.mode === 'lesson' || kpi.mode === 'payment') {
    const pcts = (kpi.rules || []).filter((r) => r.unit !== 'amount').map((r) => r.percent);
    if (kpi.mode === 'payment') parts.push(s.payment((kpi.rules || []).length));
    else if (pcts.length) parts.push(s.lesson((kpi.rules || []).length, Math.min(...pcts), Math.max(...pcts)));
    else if ((kpi.rules || []).length) parts.push(`${kpi.rules.length} × ${money(kpi.rules[0].amount, f.money)} / ${f.member.perLesson('').replace(/^.*\/ /, '')}`);
    if (kpi.mode === 'lesson' && kpi.loyaltyEnabled) parts.push(s.loyalty);
  } else if (kpi.mode === 'creation') parts.push(s.creation(money(kpi.perStudent, f.money)));
  if (kpi.fixedActive) parts.push(s.fixed(money(kpi.fixed, f.money)));
  return parts.length ? parts.join(' · ') : s.none;
}
export const initials = (name = '') => name.trim().split(/\s+/).slice(0, 2).map((x) => x[0]).join('').toUpperCase() || '?';

// "20 000" / "5%" / "5% → 10% (after 2)": one part of an operator's rate in a few characters.
export function partShort(part) {
  if (!part) return '—';
  const r = (x) => (x.unit === 'percent' ? `${x.value}%` : money(x.value));
  if (part.mode === 'tiered') return part.tiers.map((t, i) => (i === 0 ? r(t) : `${r(t)} (>${t.from})`)).join(' → ');
  return r(part);
}
