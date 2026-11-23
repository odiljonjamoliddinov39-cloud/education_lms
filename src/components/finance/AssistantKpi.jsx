import { useLanguage } from '../../i18n/LanguageContext.jsx';
import { RuleRow } from './ReportControls.jsx';

export const blankAssistantRule = (tariffs = [], levels = []) => ({ unit: 'percent', percent: '', amount: '', tariffs: tariffs.map((t) => t.id), levels: [...levels] });
export const assistantRulesBody = (rules) => rules.map((r) => ({ unit: r.unit, percent: Number(r.percent) || 0, amount: Number(r.amount) || 0, tariffs: r.tariffs, levels: r.levels }));
export const assistantRulesForm = (rules) => (rules || []).map((r) => ({ unit: r.unit || 'percent', percent: String(r.percent || ''), amount: String(r.amount || ''), tariffs: [...(r.tariffs || [])], levels: [...(r.levels || [])] }));

// The assistant's pay inside a person's KPI window ("♙ Yordamchi ustoz"): which sessions, loyalty, rates by tariff and level.
export default function AssistantKpi({ value, onChange, tariffs, levels }) {
  const { tr } = useLanguage();
  const a = tr.assistant;
  const set = (patch) => onChange({ ...value, ...patch });
  const setRule = (i, patch) => set({ rules: value.rules.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  return (
    <div className="compact-field lk-assist" data-testid="assistant-kpi">
      <button type="button" className={`rbtn ${value.enabled ? 'rprimary' : ''}`} role="switch" aria-checked={value.enabled} data-testid="asst-kpi-on" onClick={() => set({ enabled: !value.enabled, rules: !value.enabled && value.rules.length === 0 ? [blankAssistantRule(tariffs, levels)] : value.rules })}>♙ {a.button2}</button>
      {value.enabled && (
        <>
          <label>{a.kpiMode}<select className="rinput" data-testid="asst-kpi-mode" value={value.mode} onChange={(e) => set({ mode: e.target.value })}>{Object.entries(a.modes).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
          <small className="rmuted">{a.modeNotes[value.mode]} {a.kpiHint}</small>
          <label className="lk-switch"><input type="checkbox" data-testid="asst-kpi-loyalty" checked={value.loyalty} onChange={(e) => set({ loyalty: e.target.checked })} /> {a.loyaltyLine}</label>
          <div id="assistantKpiRules">
            {value.rules.map((r, i) => (
              <RuleRow key={i} rule={r} index={i} tariffs={tariffs} levels={levels} idPrefix="asst-kpi" onChange={setRule}
                onAdd={() => set({ rules: [...value.rules, blankAssistantRule(tariffs, levels)] })} onRemove={value.rules.length > 1 ? (idx) => set({ rules: value.rules.filter((_, j) => j !== idx) }) : null} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
