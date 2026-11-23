import { useLanguage } from '../../i18n/LanguageContext.jsx';

// One part of an operator's rate (trial or stay): one rate, or rates by how many the month has.
export const blankPart = (unit) => ({ mode: 'fixed', unit, value: '', apply: 'marginal', basis: 'payment', tiers: [{ from: 0, unit, value: '' }] });
export function draftPart(raw, unit) {
  if (!raw) return blankPart(unit);
  if (raw.mode === 'tiered') return { mode: 'tiered', unit, value: '', apply: raw.apply || 'marginal', basis: raw.basis || 'payment', tiers: (raw.tiers || []).map((t) => ({ from: t.from, unit: t.unit, value: String(t.value ?? '') })) };
  return { ...blankPart(raw.unit || unit), basis: raw.basis || 'payment', unit: raw.unit || unit, value: String(raw.value ?? ''), tiers: [{ from: 0, unit: raw.unit || unit, value: String(raw.value ?? '') }] };
}
// What the server expects.
export function partBody(d) {
  if (!d) return null;
  const num = (v) => (v === '' || v === null ? 0 : Number(v));
  if (d.mode === 'tiered') return { mode: 'tiered', basis: d.basis, apply: d.apply, tiers: d.tiers.map((t) => ({ from: Number(t.from) || 0, unit: t.unit, value: num(t.value) })) };
  return { mode: 'fixed', basis: d.basis, unit: d.unit, value: num(d.value) };
}

export default function SalesPart({ id, title, part, onChange, showBasis = false, hintFixed, hintTier }) {
  const { tr } = useLanguage();
  const k = tr.sales.kpi;
  const noPct = showBasis && part.basis === 'registration';
  const set = (patch) => onChange({ ...part, ...patch });
  const setTier = (i, patch) => set({ tiers: part.tiers.map((t, j) => (j === i ? { ...t, ...patch } : t)) });
  const unitSel = (unit, onPick, testId) => (
    <select className="rinput" data-testid={testId} value={noPct ? 'amount' : unit} onChange={(e) => onPick(e.target.value)} aria-label={k.unit}>
      <option value="amount">{k.unitAmount}</option>{!noPct && <option value="percent">{k.unitPercent}</option>}
    </select>
  );
  const num = (value, unit, onInput, testId) => <input className="rinput" type="number" min="0" step={unit === 'percent' ? '0.1' : '1'} max={unit === 'percent' ? 100 : undefined} data-testid={testId} value={value} placeholder={unit === 'percent' ? '%' : k.sum} onChange={(e) => onInput(e.target.value)} />;
  return (
    <div className="compact-field lk-part" data-testid={`part-${id}`}>
      <div className="lk-part__head"><label>{title}</label>
        <div className="lk-seg" role="radiogroup"><button type="button" className={part.mode === 'fixed' ? 'on' : ''} data-testid={`${id}-fixed`} onClick={() => set({ mode: 'fixed' })}>{k.fixedMode}</button><button type="button" className={part.mode === 'tiered' ? 'on' : ''} data-testid={`${id}-tiered`} onClick={() => set({ mode: 'tiered' })}>{k.tieredMode}</button></div>
      </div>
      {showBasis && (
        <label className="lk-apply">{k.basis}
          <select className="rinput" data-testid={`${id}-basis`} value={part.basis} onChange={(e) => { const basis = e.target.value; set({ basis, ...(basis === 'registration' ? { unit: 'amount', tiers: part.tiers.map((t) => ({ ...t, unit: 'amount' })) } : {}) }); }}>
            <option value="payment">{k.basisPayment}</option><option value="registration">{k.basisRegistration}</option></select></label>
      )}
      {part.mode === 'fixed' ? (
        <><div className="lk-rule">{num(part.value, noPct ? 'amount' : part.unit, (v) => set({ value: v }), `${id}-value`)}{unitSel(part.unit, (u) => set({ unit: u }), `${id}-unit`)}</div><small className="rmuted">{hintFixed(part.unit, part.basis)}</small></>
      ) : (
        <>
          <label className="lk-apply">{k.apply} <select className="rinput" data-testid={`${id}-apply`} value={part.apply} onChange={(e) => set({ apply: e.target.value })}><option value="marginal">{k.marginal}</option><option value="all">{k.applyAll}</option></select></label>
          <div className="lk-tiers">
            {part.tiers.map((t, i) => (
              <div key={i} className="lk-tier" data-testid={`${id}-tier`}>
                <span className="lk-tier__from">{i === 0 ? k.fromZero : <><input className="rinput" type="number" min="1" step="1" data-testid={`${id}-from`} value={t.from} onChange={(e) => setTier(i, { from: e.target.value })} /> {k.after}</>}</span>
                {num(t.value, noPct ? 'amount' : t.unit, (v) => setTier(i, { value: v }), `${id}-tier-value`)}
                {unitSel(t.unit, (u) => setTier(i, { unit: u }), `${id}-tier-unit`)}
                {i === 0 ? <span /> : <button type="button" className="rbtn" aria-label={k.removeStep} onClick={() => set({ tiers: part.tiers.filter((_, j) => j !== i) })}>✕</button>}
              </div>
            ))}
            <button type="button" className="radd" data-testid={`${id}-add-tier`} onClick={() => { const last = part.tiers[part.tiers.length - 1]; const prev = part.tiers[part.tiers.length - 2]; set({ tiers: [...part.tiers, { from: (Number(last.from) || 0) + (prev ? (Number(last.from) - Number(prev.from)) || 1 : 1), unit: last.unit, value: '' }] }); }}>{k.addStep}</button>
          </div>
          <small className="rmuted">{hintTier}</small>
        </>
      )}
    </div>
  );
}
