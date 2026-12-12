import { useEffect, useMemo, useState } from 'react';
import { api, ApiError } from '../../api.js';
import { useLanguage } from '../../i18n/LanguageContext.jsx';
import RModal from './RModal.jsx';
import SalesPart, { draftPart, partBody, coercePart } from './SalesPart.jsx';
import AssistantKpi, { assistantRulesBody, assistantRulesForm } from './AssistantKpi.jsx';
import { EmploymentDate, RuleRow } from './ReportControls.jsx';
import { kpiSummary } from '../../lib/financeUtil.js';

// "Maosh va KPI": first / last day of work, the fixed salary, how the KPI is worked out, the assistant's pay and a description in words.
export default function KpiModal({ userId, name, cfg, tariffs, levels, onClose, onSaved }) {
  const { tr } = useLanguage();
  const f = tr.finance; const k = f.kpi; const h = k.h;
  const saved = cfg.kpi[userId] || { mode: 'none', fixed: 0, fixedActive: false, perStudent: 0, rules: [], loyaltyEnabled: false };
  const blankRule = () => ({ unit: 'percent', percent: '', amount: '', tariffs: tariffs.map((t) => t.id), levels: [...levels] });
  const [form, setForm] = useState({
    mode: saved.mode === 'payment' ? 'lesson' : saved.mode, fixed: String(saved.fixed || ''), fixedActive: Boolean(saved.fixedActive), perStudent: String(saved.perStudent || ''),
    creationUnit: saved.creationUnit || 'amount', creationPercent: String(saved.creationPercent || ''), loyaltyEnabled: Boolean(saved.loyaltyEnabled),
    rules: (saved.rules || []).map((r) => ({ unit: r.unit || 'percent', percent: String(r.percent || ''), amount: String(r.amount || ''), tariffs: [...(r.tariffs || [])], levels: [...(r.levels || [])] })),
    start: cfg.starts[userId] || '', end: cfg.ends[userId] || '',
  });
  // the operator rates in force this month (a change applies from this month, earlier months keep theirs)
  const month = new Date().toISOString().slice(0, 7);
  const ver = (saved.salesHistory || []).filter((v) => v.from <= month).sort((a, b) => a.from.localeCompare(b.from)).pop();
  const [salesTrial, setSalesTrial] = useState(() => draftPart(ver?.trial, 'amount'));
  const [salesSale, setSalesSale] = useState(() => draftPart(ver?.sale, 'percent'));
  const [salesSource, setSalesSource] = useState(saved.salesSource || 'internal');
  const [salesRole, setSalesRole] = useState(ver?.role === 'admin' ? 'admin' : 'operator');
  // An operator: the trial part only by conversion; the "stayed" part only by the number of students.
  // An admin is paid per student who paid, at a rate by conversion, so every mode stays open for them.
  const trialModes = salesRole === 'admin' ? ['fixed', 'tiered', 'conversion'] : ['conversion'];
  const saleModes = salesRole === 'admin' ? ['fixed', 'tiered', 'conversion'] : ['tiered'];
  useEffect(() => { setSalesTrial((p) => coercePart(p, trialModes)); setSalesSale((p) => coercePart(p, saleModes)); }, [salesRole]); // eslint-disable-line react-hooks/exhaustive-deps
  const [asst, setAsst] = useState({ enabled: Boolean(saved.assistantEnabled), mode: saved.assistantMode || 'all', loyalty: Boolean(saved.assistantLoyalty), rules: assistantRulesForm(saved.assistantRules) });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (patch) => setForm((x) => ({ ...x, ...patch }));
  const setRule = (i, patch) => set({ rules: form.rules.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  const pickMode = (mode) => set({ mode, rules: mode === 'lesson' && form.rules.length === 0 ? [blankRule()] : form.rules });

  // The description in words follows what is typed.
  const description = useMemo(() => kpiSummary({
    mode: form.mode, fixedActive: form.fixedActive, fixed: Number(form.fixed) || 0, perStudent: Number(form.perStudent) || 0, creationUnit: form.creationUnit, creationPercent: Number(form.creationPercent) || 0,
    loyaltyEnabled: form.loyaltyEnabled, rules: form.rules.map((r) => ({ unit: r.unit, percent: Number(r.percent) || 0, amount: Number(r.amount) || 0, tariffs: r.tariffs, levels: r.levels })),
    assistantEnabled: asst.enabled, assistantRules: asst.enabled ? assistantRulesBody(asst.rules) : [],
    salesHistory: form.mode === 'sales' ? [{ from: month, role: salesRole, trial: partBody(salesTrial), sale: partBody(salesSale) }] : [],
  }, f, { tariffs, levels }), [form, asst, salesTrial, salesSale, salesRole]); // eslint-disable-line react-hooks/exhaustive-deps

  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    if (form.start && form.end && form.end < form.start) { setError(h.endBefore); return; }
    setBusy(true); setError('');
    try {
      const body = {
        mode: form.mode, fixed: Number(form.fixed) || 0, fixedActive: form.fixedActive, perStudent: Number(form.perStudent) || 0, creationUnit: form.creationUnit, creationPercent: Number(form.creationPercent) || 0, loyaltyEnabled: form.loyaltyEnabled,
        ...(asst.enabled ? { assistantEnabled: true, assistantMode: asst.mode, assistantLoyalty: asst.loyalty, assistantRules: assistantRulesBody(asst.rules) } : {}),
        ...(form.mode === 'sales' ? { salesSource, salesRole, salesTrial: partBody(salesTrial), salesSale: partBody(salesSale) } : {}),
        rules: form.mode === 'lesson' ? form.rules.map((r) => ({ unit: r.unit, percent: Number(r.percent) || 0, amount: Number(r.amount) || 0, tariffs: r.tariffs, levels: r.levels })) : [],
      };
      await api(`/finance/kpi/${userId}`, { method: 'PUT', body });
      await api(`/finance/members/${userId}`, { method: 'PUT', body: { start: form.start || '', end: form.end || '' } });
      await onSaved?.(); onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : f.errorGeneric); setBusy(false);
    }
  }

  return (
    <RModal title={h.title} onClose={onClose} className="kpi-modal">
      <form onSubmit={submit} data-testid="kpi-form">
        <div className="rmuted kpi-person">{name}</div>
        <div className="kpi-top">
          <EmploymentDate id="employment-start" label={h.start} value={form.start} onChange={(v) => set({ start: v })} />
          <EmploymentDate id="employment-end" label={h.end} value={form.end} onChange={(v) => set({ end: v })} />
        </div>
        <div className="kpi-top">
          <div className="compact-field"><label>{h.fixed}</label>
            <div className="fixed-controls">
              <select className="rinput" aria-label={h.fixed} data-testid="kpi-fixed-on" value={form.fixedActive ? 'on' : 'off'} onChange={(e) => set({ fixedActive: e.target.value === 'on' })}><option value="off">{h.off}</option><option value="on">{h.on}</option></select>
              {form.fixedActive && <input className="rinput" type="number" min="0" step="1" required data-testid="kpi-fixed" aria-label={h.amountPh} placeholder={h.amountPh} value={form.fixed} onChange={(e) => set({ fixed: e.target.value })} />}
            </div>
          </div>
          <div className="compact-field"><label htmlFor="kpiMode">{h.mode}</label>
            <select id="kpiMode" className="rinput" data-testid="kpi-mode" value={form.mode} onChange={(e) => pickMode(e.target.value)}>
              {['none', 'creation', 'lesson', 'sales'].map((id) => <option key={id} value={id}>{h.modes[id]}</option>)}
            </select>
          </div>
        </div>

        {form.mode === 'creation' && (
          <div className="compact-field"><label>{h.creationLabel}</label>
            <select className="rinput" data-testid="kpi-creation-unit" value={form.creationUnit} onChange={(e) => set({ creationUnit: e.target.value })}><option value="amount">{h.amount}</option><option value="percent">{h.percent}</option></select>
            {form.creationUnit === 'percent'
              ? <input className="rinput" type="number" min="0" max="100" step="0.1" required data-testid="kpi-creation-percent" aria-label={h.percentAria} value={form.creationPercent} onChange={(e) => set({ creationPercent: e.target.value })} />
              : <input className="rinput" type="number" min="0" step="1" required data-testid="kpi-per-student" aria-label={h.amountAria} value={form.perStudent} onChange={(e) => set({ perStudent: e.target.value })} />}
          </div>
        )}

        {form.mode === 'lesson' && (
          <>
            <div className="compact-field"><label>{h.lessonLabel}</label></div>
            <label className="lk-switch"><input type="checkbox" data-testid="kpi-loyalty" checked={form.loyaltyEnabled} onChange={(e) => set({ loyaltyEnabled: e.target.checked })} /> {h.loyaltyLesson}</label>
            <div id="kpiRules">
              {form.rules.map((r, i) => (
                <RuleRow key={i} rule={r} index={i} tariffs={tariffs} levels={levels} idPrefix="kpi" onChange={setRule}
                  onAdd={() => set({ rules: [...form.rules, blankRule()] })} onRemove={(idx) => set({ rules: form.rules.filter((_, j) => j !== idx) })} />
              ))}
              {form.rules.length === 0 && <button type="button" className="rbtn" data-testid="kpi-add-rule" onClick={() => set({ rules: [blankRule()] })}>+ {h.addRule}</button>}
            </div>
          </>
        )}

        {form.mode === 'sales' && (
          <div className="lk-sales-kpi" data-testid="sales-kpi">
            <div className="compact-field"><label>{tr.sales.kpi.source}</label>
              <select className="rinput" data-testid="sales-source" value={salesSource} onChange={(e) => setSalesSource(e.target.value)}><option value="internal">{tr.sales.kpi.internal}</option><option value="bitrix24">{tr.sales.kpi.external}</option></select></div>
            <div className="compact-field"><label>{tr.sales.kpi.role}</label>
              <select className="rinput" data-testid="sales-role" value={salesRole} onChange={(e) => setSalesRole(e.target.value)}><option value="operator">{tr.sales.kpi.roleOperator}</option><option value="admin">{tr.sales.kpi.roleAdmin}</option></select>
              <small className="rmuted">{salesRole === 'admin' ? tr.sales.kpi.roleAdminHint : tr.sales.kpi.roleOperatorHint}</small></div>
            <SalesPart id="trial" title={tr.sales.kpi.trialTitle} part={coercePart(salesTrial, trialModes)} onChange={setSalesTrial} modes={trialModes} hintFixed={(u) => tr.sales.kpi.hintTrialFixed(u)} hintTier={tr.sales.kpi.hintTrialTier} />
            <SalesPart id="sale" title={tr.sales.kpi.saleTitle} part={coercePart(salesSale, saleModes)} onChange={setSalesSale} modes={saleModes} showBasis hintFixed={(u, b) => tr.sales.kpi.hintSaleFixed(u, b)} hintTier={tr.sales.kpi.hintSaleTier} />
            <small className="rmuted">{tr.sales.kpi.note(month)}</small>
            {(saved.salesHistory || []).length > 0 && (
              <details className="lk-hist"><summary>{tr.sales.kpi.history(saved.salesHistory.length)}</summary>
                {[...saved.salesHistory].sort((a, b) => b.from.localeCompare(a.from)).map((v) => <p key={v.from}><b>{v.from}</b> · {tr.sales.kpi.historyRow(v)}</p>)}</details>
            )}
          </div>
        )}

        {form.mode !== 'sales' && <AssistantKpi value={asst} onChange={setAsst} tariffs={tariffs} levels={levels} />}

        <div className="kpi-description"><span>{h.description}</span><p id="kpiSummary" data-testid="kpi-summary">{description}</p></div>
        <div id="kpiError" data-testid="kpi-error" style={{ color: '#f59c9c', fontSize: 12 }}>{error}</div>
        <div className="date-actions">
          <button type="button" className="rbtn" onClick={onClose}>{h.cancel}</button>
          <button type="submit" className="rbtn rprimary" data-testid="kpi-save" disabled={busy}>{h.save}</button>
        </div>
      </form>
    </RModal>
  );
}
