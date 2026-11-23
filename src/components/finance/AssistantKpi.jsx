import { useLanguage } from '../../i18n/LanguageContext.jsx';
import Switch from '../Switch.jsx';
import { money } from '../../lib/financeUtil.js';

export const blankAssistantRule = () => ({ unit: 'percent', percent: '', amount: '', tariffs: [], levels: [] });
export const assistantRulesBody = (rules) => rules.map((r) => ({ unit: r.unit, percent: Number(r.percent) || 0, amount: Number(r.amount) || 0, tariffs: r.tariffs, levels: r.levels }));
export const assistantRulesForm = (rules) => (rules || []).map((r) => ({ unit: r.unit || 'percent', percent: String(r.percent || ''), amount: String(r.amount || ''), tariffs: [...(r.tariffs || [])], levels: [...(r.levels || [])] }));

// The assistant's pay inside a person's KPI window: on/off, which sessions, loyalty, rates by tariff and level.
export default function AssistantKpi({ value, onChange, tariffs, levels }) {
  const { tr } = useLanguage();
  const a = tr.assistant; const k = tr.finance.kpi;
  const set = (patch) => onChange({ ...value, ...patch });
  const setRule = (i, patch) => set({ rules: value.rules.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  const toggle = (list, v) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const chips = (list, items, onToggle, testId) => <div className="fin-chips" data-testid={testId}>{items.map((it) => <button key={it.id} type="button" className="filter" data-active={list.includes(it.id)} onClick={() => onToggle(it.id)}>{it.label}</button>)}</div>;
  return (
    <div className="fin-part" data-testid="assistant-kpi">
      <div className="field" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Switch checked={value.enabled} onChange={(v) => set({ enabled: v, rules: v && value.rules.length === 0 ? [blankAssistantRule()] : value.rules })} label={a.kpiSwitch} testId="asst-kpi-on" />
        <span><b>{a.kpiTitle}</b><br /><span className="section__note">{a.kpiHint}</span></span>
      </div>
      {value.enabled && (
        <>
          <label className="field"><span>{a.kpiMode}</span><select data-testid="asst-kpi-mode" value={value.mode} onChange={(e) => set({ mode: e.target.value })}>{Object.entries(a.modes).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
          <div className="section__note">{a.modeNotes[value.mode]}</div>
          <div className="field" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Switch checked={value.loyalty} onChange={(v) => set({ loyalty: v })} label={a.loyalty} testId="asst-kpi-loyalty" />
            <span><b>{a.loyalty}</b><br /><span className="section__note">{a.loyaltyHint}</span></span>
          </div>
          <b>{a.rules}</b>
          {value.rules.map((r, i) => (
            <div key={i} className="fin-rule" data-testid="asst-kpi-rule">
              <div className="panel-form__grid">
                <label className="field"><span>{k.unit}</span><select data-testid="asst-kpi-unit" value={r.unit} onChange={(e) => setRule(i, { unit: e.target.value })}><option value="percent">{k.percent}</option><option value="amount">{k.amount}</option></select></label>
                <label className="field"><span>{k.value}{r.unit === 'amount' ? ` (${tr.finance.money})` : ' (%)'}</span><input type="number" min="0" step="any" data-testid="asst-kpi-value" value={r.unit === 'amount' ? r.amount : r.percent} onChange={(e) => setRule(i, r.unit === 'amount' ? { amount: e.target.value } : { percent: e.target.value })} /></label>
              </div>
              <div className="field"><span>{k.tariffs}</span>{chips(r.tariffs, tariffs.map((t) => ({ id: t.id, label: `${t.name} · ${money(t.price)}` })), (id) => setRule(i, { tariffs: toggle(r.tariffs, id) }), 'asst-rule-tariffs')}</div>
              <div className="field"><span>{k.levels}</span>{chips(r.levels, levels.map((l) => ({ id: l, label: l })), (id) => setRule(i, { levels: toggle(r.levels, id) }), 'asst-rule-levels')}</div>
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => set({ rules: value.rules.filter((_, j) => j !== i) })}>{k.remove}</button>
            </div>
          ))}
          <button type="button" className="btn btn--ghost btn--sm" data-testid="asst-kpi-add-rule" onClick={() => set({ rules: [...value.rules, blankAssistantRule()] })}>{k.addRule}</button>
        </>
      )}
    </div>
  );
}
