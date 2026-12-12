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
export const money = (n, unit = '') => `${Math.round(Number(n) || 0).toLocaleString('en-US')}${unit ? ` ${unit}` : ''}`;

// Short date for tables: 12-noyabr style is language specific, so keep it plain: 2026-11-12.
export const niceDate = (d) => d || '';

// What a person's KPI settings say, in words (as in the report prototype):
// "Fiksa: 2,000,000 so‘m. Har bir o‘tilgan darsdan · sodiqlik bonusi yoqilgan. Offline, Online A0 tariflari · A0 → 20%."
// `ctx` = { tariffs: [{id, name}], levels: [...] } to name what a rule covers.
export function kpiSummary(kpi, f, ctx = {}) {
  if (!kpi) return f.cat.noKpi;
  const s = f.kpi.summary;
  const tName = (id) => (ctx.tariffs || []).find((t) => t.id === id)?.name || id;
  const allLevels = ctx.levels || [];
  const parts = [];
  const rules = (list) => (list || []).filter((r) => (r.tariffs || []).length).map((r) => {
    const ls = r.levels || [];
    const all = allLevels.length > 0 && allLevels.every((l) => ls.includes(l));
    return s.kRule((r.tariffs || []).map(tName).join(', '), all ? s.kAllLevels : ls.join(', '), r.unit === 'amount' ? `${money(r.amount, f.money)} ${s.kPerPackage}` : `${r.percent}%`);
  });
  if (kpi.assistantEnabled) for (const r of (kpi.assistantRules || [])) if ((r.tariffs || []).length) parts.push(s.kAssistant((r.tariffs || []).map(tName).join(', '), (r.levels || []).join(', '), r.unit === 'amount' ? `${money(r.amount, f.money)} ${s.kPerPackage}` : `${r.percent}%`));
  if (kpi.fixedActive) parts.push(s.kFixed(money(kpi.fixed, f.money)));
  if (kpi.mode === 'creation') parts.push(kpi.creationUnit === 'percent' ? s.kCreationPercent(kpi.creationPercent || 0) : Number(kpi.perStudent) > 0 ? s.kCreationAmount(money(kpi.perStudent, f.money)) : s.kCreationNone);
  if (kpi.mode === 'lesson') parts.push(kpi.loyaltyEnabled ? s.kLessonLoyalty : s.kLesson);
  if (kpi.mode === 'lesson') parts.push(...rules(kpi.rules));
  if (kpi.mode === 'sales') {
    const v = (kpi.salesHistory || []).slice().sort((a, b) => a.from.localeCompare(b.from)).pop();
    if (v) {
      const conv = [v.trial, v.sale].filter((x) => x && x.mode === 'conversion');
      if (conv.length) for (const x of conv) parts.push(s.kConv(x.metric, x.tiers.map((t) => s.kConvStep(t.from, t.unit === 'percent' ? `${t.value}%` : money(t.value, f.money))).join(', ')));
      else if (v.trial || v.sale) parts.push(`${partShort(v.trial)} / ${partShort(v.sale)}`);
    }
  }
  return parts.length ? `${parts.join('. ')}.` : s.none;
}
export const initials = (name = '') => name.trim().split(/\s+/).slice(0, 2).map((x) => x[0]).join('').toUpperCase() || '?';

// "20 000" / "5%" / "5% → 10% (after 2)": one part of an operator's rate in a few characters.
export function partShort(part) {
  if (!part) return '—';
  const r = (x) => (x.unit === 'percent' ? `${x.value}%` : money(x.value));
  if (part.mode === 'conversion') return part.tiers.map((t) => `${t.from}%: ${r(t)}`).join(' · ');
  if (part.mode === 'tiered') return part.tiers.map((t, i) => (i === 0 ? r(t) : `${r(t)} (>${t.from})`)).join(' → ');
  return r(part);
}
