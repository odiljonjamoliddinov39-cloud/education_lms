import { useEffect, useState } from 'react';
import { api, ApiError } from '../../api.js';
import { useLanguage } from '../../i18n/LanguageContext.jsx';
import Modal from '../Modal.jsx';
import Switch from '../Switch.jsx';
import { money } from '../../lib/financeUtil.js';
import SalesPart, { draftPart, partBody } from './SalesPart.jsx';
import AssistantKpi, { assistantRulesBody, assistantRulesForm } from './AssistantKpi.jsx';

const blankRule = () => ({ unit: 'percent', percent: '', amount: '', tariffs: [], levels: [] });

// A person's salary: fixed part, how the KPI is worked out, and the first/last day of work.
export default function KpiModal({ userId, name, member, cfg, tariffs, levels, onClose, onSaved }) {
  const { tr } = useLanguage();
  const f = tr.finance;
  const k = f.kpi;
  const saved = cfg.kpi[userId] || { mode: 'none', fixed: 0, fixedActive: false, perStudent: 0, rules: [], loyaltyEnabled: false };
  const [form, setForm] = useState({
    mode: saved.mode, fixed: String(saved.fixed || ''), fixedActive: Boolean(saved.fixedActive), perStudent: String(saved.perStudent || ''), creationUnit: saved.creationUnit || 'amount', creationPercent: String(saved.creationPercent || ''), loyaltyEnabled: Boolean(saved.loyaltyEnabled),
    rules: (saved.rules || []).map((r) => ({ unit: r.unit || 'percent', percent: String(r.percent || ''), amount: String(r.amount || ''), tariffs: [...(r.tariffs || [])], levels: [...(r.levels || [])] })),
    start: cfg.starts[userId] || '', end: cfg.ends[userId] || '',
  });
  // the operator rates in force this month (a change applies from this month, earlier months keep theirs)
  const month = new Date().toISOString().slice(0, 7);
  const ver = (saved.salesHistory || []).filter((v) => v.from <= month).sort((a, b) => a.from.localeCompare(b.from)).pop();
  const [salesTrial, setSalesTrial] = useState(() => draftPart(ver?.trial, 'amount'));
  const [salesSale, setSalesSale] = useState(() => draftPart(ver?.sale, 'percent'));
  const [salesSource, setSalesSource] = useState(saved.salesSource || 'internal');
  const [asst, setAsst] = useState({ enabled: Boolean(saved.assistantEnabled), mode: saved.assistantMode || 'all', loyalty: Boolean(saved.assistantLoyalty), rules: assistantRulesForm(saved.assistantRules) });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (patch) => setForm((x) => ({ ...x, ...patch }));
  const setRule = (i, patch) => set({ rules: form.rules.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  const toggle = (list, v) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  useEffect(() => { if (['lesson', 'payment'].includes(form.mode) && form.rules.length === 0) set({ rules: [blankRule()] }); }, [form.mode]); // eslint-disable-line react-hooks/exhaustive-deps

  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setError('');
    try {
      const body = {
        mode: form.mode, fixed: Number(form.fixed) || 0, fixedActive: form.fixedActive, perStudent: Number(form.perStudent) || 0, creationUnit: form.creationUnit, creationPercent: Number(form.creationPercent) || 0, loyaltyEnabled: form.loyaltyEnabled,
        ...(asst.enabled ? { assistantEnabled: true, assistantMode: asst.mode, assistantLoyalty: asst.loyalty, assistantRules: assistantRulesBody(asst.rules) } : {}),
        ...(form.mode === 'sales' ? { salesSource, salesTrial: partBody(salesTrial), salesSale: partBody(salesSale) } : {}),
        rules: ['lesson', 'payment'].includes(form.mode) ? form.rules.map((r) => ({ unit: r.unit, percent: Number(r.percent) || 0, amount: Number(r.amount) || 0, tariffs: r.tariffs, levels: r.levels })) : [],
      };
      await api(`/finance/kpi/${userId}`, { method: 'PUT', body });
      await api(`/finance/members/${userId}`, { method: 'PUT', body: { start: form.start || '', end: form.end || '' } });
      await onSaved?.(); onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : f.errorGeneric); setBusy(false);
    }
  }

  const chips = (list, items, onToggle, testId) => (
    <div className="fin-chips" data-testid={testId}>
      {items.map((it) => (
        <button key={it.id} type="button" className="filter" data-active={list.includes(it.id)} onClick={() => onToggle(it.id)}>{it.label}</button>
      ))}
    </div>
  );

  return (
    <Modal title={k.title(name)} onClose={onClose} wide>
      <form className="panel-form" onSubmit={submit} data-testid="kpi-form">
        <div className="panel-form__grid">
          <label className="field"><span>{k.mode}</span>
            <select data-testid="kpi-mode" value={form.mode} onChange={(e) => set({ mode: e.target.value })}>{Object.entries(k.modes).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
          <label className="field"><span>{k.fixed}</span><input type="number" min="0" step="1" data-testid="kpi-fixed" value={form.fixed} onChange={(e) => set({ fixed: e.target.value })} /></label>
          <div className="field" style={{ gridColumn: 'span 2', flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Switch checked={form.fixedActive} onChange={(v) => set({ fixedActive: v })} label={k.fixedOn} testId="kpi-fixed-on" /><span>{k.fixedOn}</span>
          </div>
          <label className="field"><span>{k.start}</span><input type="date" value={form.start} onChange={(e) => set({ start: e.target.value })} /></label>
          <label className="field"><span>{k.end}</span><input type="date" value={form.end} onChange={(e) => set({ end: e.target.value })} /></label>
        </div>
        {form.mode === 'sales' && (
          <div className="fin-sales-kpi" data-testid="sales-kpi">
            <label className="field"><span>{tr.sales.kpi.source}</span>
              <select data-testid="sales-source" value={salesSource} onChange={(e) => setSalesSource(e.target.value)}><option value="internal">{tr.sales.kpi.internal}</option><option value="bitrix24">{tr.sales.kpi.external}</option></select></label>
            <SalesPart id="trial" title={tr.sales.kpi.trialTitle} part={salesTrial} onChange={setSalesTrial} hintFixed={(u) => tr.sales.kpi.hintTrialFixed(u)} hintTier={tr.sales.kpi.hintTrialTier} />
            <SalesPart id="sale" title={tr.sales.kpi.saleTitle} part={salesSale} onChange={setSalesSale} showBasis hintFixed={(u, b) => tr.sales.kpi.hintSaleFixed(u, b)} hintTier={tr.sales.kpi.hintSaleTier} />
            <div className="section__note">{tr.sales.kpi.note(month)}</div>
            {(saved.salesHistory || []).length > 0 && (
              <details className="fin-details"><summary><span>{tr.sales.kpi.history(saved.salesHistory.length)}</span></summary>
                {[...saved.salesHistory].sort((a, b) => b.from.localeCompare(a.from)).map((v) => <p key={v.from} className="section__note"><b>{v.from}</b> · {tr.sales.kpi.historyRow(v)}</p>)}</details>
            )}
          </div>
        )}
        {form.mode === 'creation' && (
          <div className="panel-form__grid">
            <label className="field"><span>{k.creationUnit}</span>
              <select data-testid="kpi-creation-unit" value={form.creationUnit} onChange={(e) => set({ creationUnit: e.target.value })}><option value="amount">{k.creationAmount}</option><option value="percent">{k.creationPercent}</option></select></label>
            {form.creationUnit === 'percent'
              ? <label className="field"><span>{k.creationPercentValue} (%)</span><input type="number" min="0" max="100" step="any" data-testid="kpi-creation-percent" value={form.creationPercent} onChange={(e) => set({ creationPercent: e.target.value })} /></label>
              : <label className="field"><span>{k.perStudent}</span><input type="number" min="0" step="1" data-testid="kpi-per-student" value={form.perStudent} onChange={(e) => set({ perStudent: e.target.value })} /></label>}
          </div>
        )}
        {['lesson', 'payment'].includes(form.mode) && (
          <div className="fin-rules">
            <b>{k.rules}</b>
            {form.rules.length === 0 && <div className="section__note">{k.noRules}</div>}
            {form.rules.map((r, i) => (
              <div key={i} className="fin-rule" data-testid="kpi-rule">
                <div className="panel-form__grid">
                  <label className="field"><span>{k.unit}</span>
                    <select data-testid="kpi-unit" value={r.unit} onChange={(e) => setRule(i, { unit: e.target.value })}><option value="percent">{form.mode === 'payment' ? k.creationPercent : k.percent}</option><option value="amount">{form.mode === 'payment' ? k.perPayment : k.amount}</option></select></label>
                  <label className="field"><span>{k.value}{r.unit === 'amount' ? ` (${f.money})` : ' (%)'}</span>
                    <input type="number" min="0" step="any" data-testid="kpi-value" value={r.unit === 'amount' ? r.amount : r.percent} onChange={(e) => setRule(i, r.unit === 'amount' ? { amount: e.target.value } : { percent: e.target.value })} /></label>
                </div>
                <div className="field"><span>{k.tariffs}</span>{chips(r.tariffs, tariffs.map((t) => ({ id: t.id, label: `${t.name} · ${money(t.price)}` })), (id) => setRule(i, { tariffs: toggle(r.tariffs, id) }), 'rule-tariffs')}</div>
                <div className="field"><span>{k.levels}</span>{chips(r.levels, levels.map((l) => ({ id: l, label: l })), (id) => setRule(i, { levels: toggle(r.levels, id) }), 'rule-levels')}</div>
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => set({ rules: form.rules.filter((_, j) => j !== i) })}>{k.remove}</button>
              </div>
            ))}
            <button type="button" className="btn btn--ghost btn--sm" data-testid="kpi-add-rule" onClick={() => set({ rules: [...form.rules, blankRule()] })}>{k.addRule}</button>
          </div>
        )}
        {form.mode === 'lesson' && (
          <div className="field" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Switch checked={form.loyaltyEnabled} onChange={(v) => set({ loyaltyEnabled: v })} label={k.loyalty} testId="kpi-loyalty" />
            <span><b>{k.loyalty}</b><br /><span className="section__note">{k.loyaltyHint}</span></span>
          </div>
        )}
        <AssistantKpi value={asst} onChange={setAsst} tariffs={tariffs} levels={levels} />
        {error && <div className="login__error" data-testid="kpi-error">{error}</div>}
        <div className="panel-form__actions">
          <button type="button" className="btn btn--ghost btn--sm" onClick={onClose}>{k.cancel}</button>
          <button type="submit" className="btn btn--primary btn--sm" data-testid="kpi-save" disabled={busy}>{busy ? k.saving : k.save}</button>
        </div>
      </form>
    </Modal>
  );
}
