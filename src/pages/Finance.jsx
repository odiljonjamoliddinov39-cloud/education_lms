import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError, downloadFile } from '../api.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { useLiveRefresh } from '../lib/dataSync.js';
import { fmtMoney, thisMonth, shiftMonth, monthName } from '../lib/money.js';
import Tag from '../components/Tag.jsx';
import Modal from '../components/Modal.jsx';
import Switch from '../components/Switch.jsx';
import { IconPlus, IconTrash, IconEdit, IconSheet } from '../components/icons.jsx';

const money = (n) => fmtMoney(n, 'UZS');
const clone = (v) => JSON.parse(JSON.stringify(v));
const emptyKpi = () => ({ mode: 'none', fixed: 0, fixedActive: false, perStudent: 0, rules: [] });

export default function Finance() {
  const { tr } = useLanguage();
  const f = tr.finance;
  const [tab, setTab] = useState('report');
  return (
    <div className="content">
      <div className="section__head" style={{ marginBottom: 8 }}>
        <span className="section__title">{f.title}</span>
      </div>
      <div className="filters" role="tablist">
        {[['report', f.tabReport], ['settings', f.tabSettings]].map(([key, label]) => (
          <button key={key} role="tab" className="filter" data-testid={`fin-tab-${key}`} data-active={tab === key} aria-selected={tab === key} onClick={() => setTab(key)}>{label}</button>
        ))}
      </div>
      {tab === 'report' ? <ReportTab /> : <SettingsTab />}
    </div>
  );
}

// ---------------------------------------------------------------- report
function ReportTab() {
  const { tr, lang } = useLanguage();
  const f = tr.finance;
  const [month, setMonth] = useState(thisMonth());
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null); // member id whose details are shown
  const shown = useRef('');

  const load = useCallback(async (opts) => {
    try {
      const d = await api(`/finance/report?month=${month}`);
      const json = JSON.stringify(d);
      if (json !== shown.current) { shown.current = json; setData(d); }
      setError('');
    } catch (err) {
      if (!opts?.background) setError(err instanceof ApiError ? err.message : f.set.errorGeneric);
    }
  }, [month, f.set.errorGeneric]);
  useEffect(() => { shown.current = ''; setData(null); load(); }, [load]);
  useLiveRefresh(load);

  const person = data?.members.find((m) => m.id === open);
  const groupsByCat = data ? data.cats.map((c) => ({ cat: c, rows: data.members.filter((m) => m.cat === c) })).filter((g) => g.rows.length) : [];

  return (
    <>
      <div className="section__head" style={{ marginTop: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button type="button" className="btn btn--ghost btn--sm" aria-label={f.month.prev} data-testid="fin-prev" onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
          <b data-testid="fin-month" style={{ minWidth: 130, textAlign: 'center' }}>{monthName(month, lang)} {month.slice(0, 4)}</b>
          <button type="button" className="btn btn--ghost btn--sm" aria-label={f.month.next} data-testid="fin-next" onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
        </div>
        <span style={{ flex: 1 }} />
        <button type="button" className="btn btn--ghost btn--sm" data-testid="fin-export" onClick={() => downloadFile(`/finance/report/export?month=${month}`, `finance-${month}.xlsx`).catch((e) => alert(e.message))}>
          <IconSheet /> {f.exportXlsx}
        </button>
      </div>
      {error && <div className="login__error" style={{ marginBottom: 12 }}>{error}</div>}
      {!data ? <p className="section__note">{f.set.loading}</p> : (
        <>
          <div className="fin-cards" data-testid="fin-cards">
            <div className="stat-card"><div className="stat-card__value mono" data-testid="fin-total">{money(data.summary.total)}</div><div className="stat-card__label">{f.cards.total}</div><div className="stat-card__meta">{f.people(data.summary.people)}</div></div>
            <div className="stat-card"><div className="stat-card__value mono" data-testid="fin-fixed">{money(data.summary.fixed)}</div><div className="stat-card__label">{f.cards.fixed}</div></div>
            <div className="stat-card"><div className="stat-card__value mono" data-testid="fin-kpi">{money(data.summary.kpi)}</div><div className="stat-card__label">{f.cards.kpi}</div></div>
          </div>
          <div className="section__note" style={{ marginBottom: 10 }}>{f.hint}</div>
          {data.notes.unlinked.length > 0 && <div className="fin-note" data-testid="fin-note-unlinked">{f.notes.unlinked(data.notes.unlinked.join(', '))}</div>}
          {data.notes.uncoveredBase > 0 && <div className="fin-note" data-testid="fin-note-uncovered">{f.notes.uncovered(money(data.notes.uncoveredBase))}</div>}
          {data.notes.otherCurrencySkipped > 0 && <div className="fin-note">{f.notes.otherCurrency(data.notes.otherCurrencySkipped)}</div>}
          {data.members.length === 0 ? <p className="section__note">{f.none}</p> : (
            <div className="table-wrap" style={{ marginBottom: 24 }}>
              <table className="table-cards">
                <thead><tr><th>{f.cols.person}</th><th>{f.cols.type}</th><th>{f.cols.base}</th><th>{f.cols.fixed}</th><th>{f.cols.kpi}</th><th>{f.cols.total}</th><th></th></tr></thead>
                <tbody>
                  {groupsByCat.map((g) => [
                    <tr key={`cat-${g.cat}`} className="lesson-section" data-testid="fin-cat">
                      <td colSpan={7}><div className="lesson-section__btn" style={{ cursor: 'default' }}><strong>{g.cat}</strong><span className="section__note">{f.people(g.rows.length)} · {money(g.rows.reduce((n, r) => n + r.total, 0))}</span></div></td>
                    </tr>,
                    ...g.rows.map((m) => (
                      <tr key={m.id} data-testid="fin-row">
                        <td className="who__name cell--full">{m.name}{!m.linked && m.mode !== 'none' && <> <Tag scheme="warn">{f.details.notLinked}</Tag></>}</td>
                        <td data-label={f.cols.type}><Tag scheme="neutral">{f.modes[m.mode]}</Tag></td>
                        <td className="amt" data-label={f.cols.base}>{m.mode === 'payment' ? money(m.base) : '—'}</td>
                        <td className="amt" data-label={f.cols.fixed}>{m.fixedActive ? money(m.fixed) : '—'}</td>
                        <td className="amt" data-label={f.cols.kpi} data-testid="fin-row-kpi">{m.mode === 'none' ? '—' : money(m.kpi)}</td>
                        <td className="amt" data-label={f.cols.total} data-testid="fin-row-total"><b>{money(m.total)}</b></td>
                        <td className="cell--full"><button type="button" className="btn btn--ghost btn--sm" data-testid="fin-details" onClick={() => setOpen(m.id)}>{f.cols.details}</button></td>
                      </tr>
                    )),
                  ])}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      {person && <DetailsModal m={person} onClose={() => setOpen(null)} />}
    </>
  );
}

function DetailsModal({ m, onClose }) {
  const { tr } = useLanguage();
  const d = tr.finance.details;
  return (
    <Modal wide title={d.title(m.name)} onClose={onClose}>
      <div className="panel-form" data-testid="fin-detail">
        <div className="fin-lines">
          <div><span>{d.fixedLine}</span><b>{m.fixedActive ? money(m.fixed) : d.salaryOff}</b></div>
          {m.mode !== 'none' && <div><span>{d.kpiLine}</span><b>{money(m.kpi)}</b></div>}
          <div className="fin-lines__total"><span>{d.total}</span><b data-testid="fin-detail-total">{money(m.total)}</b></div>
        </div>
        {!m.linked && m.mode !== 'none' && <div className="fin-note">{d.notLinked}</div>}
        {m.mode === 'creation' && <div className="section__note">{d.created(m.created)} · {d.perStudent(money(m.perStudent))}</div>}
        {m.mode === 'payment' && m.linked && (
          <>
            {m.groups.length === 0 && <div className="section__note">{d.noGroups}</div>}
            {m.byRule.length > 0 && (
              <>
                <div className="section__note" style={{ fontWeight: 700, color: 'var(--ink)' }}>{d.rules}</div>
                <div className="fin-rules">
                  {m.byRule.map((r, i) => (
                    <div key={i} className="fin-rule" data-testid="fin-rule">
                      <Tag scheme="accent">{d.ruleText(r.percent)}</Tag>
                      <span className="section__note">{r.levels.join(', ')} · {r.tariffNames.join(', ')}</span>
                      <span className="amt">{money(r.base)} → <b>{money(r.amount)}</b></span>
                    </div>
                  ))}
                </div>
              </>
            )}
            {m.uncovered.payments > 0 && <div className="fin-note" data-testid="fin-detail-uncovered">{d.uncovered(money(m.uncovered.base), m.uncovered.payments)}</div>}
            <div className="section__note" style={{ fontWeight: 700, color: 'var(--ink)' }}>{d.payments}</div>
            {m.payments.length === 0 ? <div className="section__note">{d.noPayments}</div> : (
              <div className="table-wrap" style={{ boxShadow: 'none' }}>
                <table className="table-cards">
                  <thead><tr>{['date', 'student', 'group', 'level', 'tariff', 'amount', 'share', 'percent', 'earned'].map((k) => <th key={k}>{d.pcols[k]}</th>)}</tr></thead>
                  <tbody>
                    {m.payments.map((p, i) => (
                      <tr key={i} data-testid="fin-payment">
                        <td className="date" data-label={d.pcols.date}>{p.date}</td><td className="cell--full" data-label={d.pcols.student}>{p.student}</td><td data-label={d.pcols.group}>{p.group}</td><td data-label={d.pcols.level}>{p.level}</td><td data-label={d.pcols.tariff}>{p.tariff || '—'}</td>
                        <td className="amt" data-label={d.pcols.amount}>{money(p.amount)}</td><td className="amt" data-label={d.pcols.share}>{money(p.share)}</td><td data-label={d.pcols.percent}>{p.percent === null ? '—' : `${p.percent}%`}</td><td className="amt" data-label={d.pcols.earned}><b>{money(p.earned)}</b></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}

// -------------------------------------------------------------- settings
function kpiSummary(kpi, f) {
  const s = f.set;
  const parts = [];
  if (kpi.mode === 'payment') {
    parts.push(kpi.rules.length
      ? s.summaryPayment(Math.min(...kpi.rules.map((r) => r.percent)), Math.max(...kpi.rules.map((r) => r.percent)), kpi.rules.length)
      : `${f.modes.payment} · ${s.noRules}`);
  } else if (kpi.mode === 'creation') parts.push(s.summaryCreation(money(kpi.perStudent)));
  else if (!kpi.fixedActive) parts.push(s.summaryNone);
  if (kpi.fixedActive) parts.push(s.salary(money(kpi.fixed)));
  return parts.join(' · ');
}

function SettingsTab() {
  const { tr } = useLanguage();
  const f = tr.finance;
  const s = f.set;
  const [opts, setOpts] = useState(null);
  const [saved, setSaved] = useState(null);
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(null); // member _k being edited in the KPI dialog
  const [newCat, setNewCat] = useState('');
  const [imp, setImp] = useState(null); // { data, result } | { error }
  const keySeq = useRef(0);
  const withKeys = (settings) => ({ ...settings, members: settings.members.map((m) => ({ ...m, _k: m.id || `k${++keySeq.current}` })) });

  const load = useCallback(async () => {
    try {
      const r = await api('/finance/settings');
      setOpts({ users: r.users, tariffs: r.tariffs, levels: r.levels });
      setSaved(r.settings);
      setDraft(withKeys(clone(r.settings)));
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : s.errorGeneric);
    }
  }, [s.errorGeneric]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);

  const strip = (settings) => ({ cats: settings.cats, members: settings.members.map(({ _k, ...rest }) => rest) });
  const dirty = Boolean(draft && saved && JSON.stringify(strip(draft)) !== JSON.stringify(strip(withKeys(clone(saved)))));

  async function save() {
    setBusy(true); setError(''); setMsg('');
    try {
      const r = await api('/finance/settings', { method: 'PUT', body: strip(draft) });
      setSaved(r.settings); setDraft(withKeys(clone(r.settings))); setMsg(s.saved);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : s.errorGeneric);
    } finally { setBusy(false); }
  }

  async function pickFile(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImp({ reading: true });
    try {
      const data = JSON.parse(await file.text());
      const result = await api('/finance/import?preview=1', { method: 'POST', body: { data } });
      setImp({ data, result });
    } catch (err) {
      setImp({ error: err instanceof ApiError ? err.message : s.importBad });
    }
  }
  async function confirmImport() {
    setBusy(true);
    try {
      await api('/finance/import', { method: 'POST', body: { data: imp.data } });
      setImp(null); await load(); setMsg(s.importDone);
    } catch (err) {
      setImp({ error: err instanceof ApiError ? err.message : s.errorGeneric });
    } finally { setBusy(false); }
  }

  if (!draft || !opts) return error ? <div className="login__error">{error}</div> : <p className="section__note">{s.loading}</p>;
  const update = (patch) => setDraft((d) => ({ ...d, ...patch }));
  const setMember = (k, patch) => update({ members: draft.members.map((m) => (m._k === k ? { ...m, ...patch } : m)) });
  const addCat = () => {
    const name = newCat.trim();
    if (!name || draft.cats.some((c) => c.toLowerCase() === name.toLowerCase())) return;
    update({ cats: [...draft.cats, name] }); setNewCat('');
  };
  const addPerson = () => {
    if (!draft.cats.length) return;
    update({ members: [...draft.members, { _k: `k${++keySeq.current}`, id: '', name: '', userId: '', cat: draft.cats[0], kpi: emptyKpi() }] });
  };
  const editingMember = editing ? draft.members.find((m) => m._k === editing) : null;
  const usedUsers = new Set(draft.members.map((m) => m.userId).filter(Boolean));

  return (
    <>
      <div className="section__head" style={{ marginTop: 0 }}>
        <span className="section__note" style={{ flex: 1, minWidth: 220 }}>{s.importHint}</span>
        <label className="btn btn--ghost btn--sm" style={{ cursor: 'pointer' }} data-testid="fin-import-btn">
          <IconSheet /> {s.importBtn}
          <input type="file" accept=".json,application/json" style={{ display: 'none' }} data-testid="fin-import-file" onChange={pickFile} />
        </label>
      </div>

      <div className="panel-form" style={{ marginBottom: 14 }}>
        <div className="section__note" style={{ fontWeight: 700, color: 'var(--ink)' }}>{s.cats}</div>
        <div className="chip-row" data-testid="fin-cats">
          {draft.cats.map((c) => {
            const inUse = draft.members.some((m) => m.cat === c);
            return (
              <span key={c} className="fin-chip">
                {c}
                <button type="button" className="iconbtn" title={inUse ? s.catInUse : s.removeCat} disabled={inUse} aria-label={`${s.removeCat}: ${c}`} onClick={() => update({ cats: draft.cats.filter((x) => x !== c) })}><IconTrash /></button>
              </span>
            );
          })}
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input data-testid="fin-newcat" value={newCat} placeholder={s.catPlaceholder} onChange={(e) => setNewCat(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addCat(); } }} style={{ maxWidth: 240 }} />
          <button type="button" className="btn btn--ghost btn--sm" data-testid="fin-addcat" onClick={addCat}><IconPlus /> {s.addCat}</button>
        </div>
      </div>

      <div className="section__head">
        <span className="section__title">{s.peopleTitle}</span>
        <button type="button" className="btn btn--primary btn--sm" data-testid="fin-addperson" disabled={!draft.cats.length} title={draft.cats.length ? undefined : s.needCat} onClick={addPerson}><IconPlus /> {s.addPerson}</button>
      </div>
      {!draft.cats.length && <p className="section__note">{s.needCat}</p>}
      {draft.members.length === 0 ? <p className="section__note">{f.none}</p> : (
        <div className="table-wrap" style={{ marginBottom: 14 }}>
          <table className="table-cards">
            <thead><tr><th>{s.colName}</th><th>{s.colAccount}</th><th>{s.colCat}</th><th>{s.colKpi}</th><th></th></tr></thead>
            <tbody>
              {draft.members.map((m) => (
                <tr key={m._k} data-testid="fin-member">
                  <td className="cell--full"><input data-testid="fin-name" value={m.name} placeholder={s.namePlaceholder} onChange={(e) => setMember(m._k, { name: e.target.value })} /></td>
                  <td data-label={s.colAccount}>
                    <select data-testid="fin-account" value={m.userId} onChange={(e) => setMember(m._k, { userId: e.target.value })}>
                      <option value="">{s.notLinked}</option>
                      {opts.users.map((u) => <option key={u.id} value={u.id} disabled={usedUsers.has(u.id) && u.id !== m.userId}>{u.name}{u.email ? ` · ${u.email}` : ''}</option>)}
                    </select>
                  </td>
                  <td data-label={s.colCat}>
                    <select data-testid="fin-cat-select" value={m.cat} onChange={(e) => setMember(m._k, { cat: e.target.value })}>
                      {draft.cats.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </td>
                  <td data-label={s.colKpi} className="section__note" data-testid="fin-kpi-summary">{kpiSummary(m.kpi, f)}</td>
                  <td className="cell--full"><div className="row-actions">
                    <button type="button" className="btn btn--ghost btn--sm" data-testid="fin-edit-kpi" onClick={() => setEditing(m._k)}><IconEdit /> {s.editKpi}</button>
                    <button type="button" className="iconbtn" title={s.removePerson} aria-label={s.removePerson} data-testid="fin-remove" onClick={() => { if (confirm(s.confirmRemove(m.name || '—'))) update({ members: draft.members.filter((x) => x._k !== m._k) }); }}><IconTrash /></button>
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="fin-savebar" data-dirty={dirty}>
        <span className="section__note" data-testid="fin-savestate">{error ? '' : dirty ? s.unsaved : msg}</span>
        {error && <span className="login__error" style={{ padding: '4px 10px' }} data-testid="fin-error">{error}</span>}
        <span style={{ flex: 1 }} />
        <button type="button" className="btn btn--ghost btn--sm" disabled={!dirty || busy} onClick={() => { setDraft(withKeys(clone(saved))); setError(''); setMsg(''); }}>{s.discard}</button>
        <button type="button" className="btn btn--primary btn--sm" data-testid="fin-save" disabled={!dirty || busy} onClick={save}>{busy ? s.saving : s.save}</button>
      </div>

      {editingMember && <KpiModal member={editingMember} opts={opts} onClose={() => setEditing(null)} onDone={(kpi) => { setMember(editingMember._k, { kpi }); setEditing(null); }} />}
      {imp && <ImportModal imp={imp} busy={busy} replacing={saved.members.length > 0} onClose={() => setImp(null)} onConfirm={confirmImport} />}
    </>
  );
}

function ImportModal({ imp, busy, replacing, onClose, onConfirm }) {
  const { tr } = useLanguage();
  const s = tr.finance.set;
  const r = imp.result;
  return (
    <Modal wide title={s.importTitle} onClose={onClose}>
      <div className="panel-form" data-testid="fin-import-dialog">
        {imp.reading && <p className="section__note">{s.importRead}</p>}
        {imp.error && <div className="login__error">{imp.error}</div>}
        {r && (
          <>
            <div data-testid="fin-import-summary"><b>{s.found(r.members.length, r.cats.length)}</b></div>
            <div className="section__note">{s.matched(r.members.filter((m) => m.userId).length)} · {s.unlinked(r.members.filter((m) => !m.userId).length)}</div>
            <div className="section__note" style={{ fontWeight: 700, color: 'var(--ink)' }}>{s.tariffs}</div>
            <ul className="base-plan" data-testid="fin-import-tariffs">
              {r.tariffs.map((t) => (
                <li key={t.name}><div><strong>{t.name}</strong> <span className="section__note">{t.price != null ? money(t.price) : ''}</span></div>
                  <div className="section__note">{t.tariffId ? `→ ${t.tariffName} (${s.matchedBy[t.matchedBy]})` : s.notMatched}</div></li>
              ))}
            </ul>
            {(r.dropped.levels.length > 0 || r.dropped.tariffs.length > 0) && <div className="fin-note">{s.dropped(r.dropped.levels, r.dropped.tariffs)}</div>}
            {replacing && <div className="fin-note">{s.replace}</div>}
          </>
        )}
        <div className="panel-form__actions">
          <button type="button" className="btn btn--ghost btn--sm" onClick={onClose}>{tr.common.cancel}</button>
          {r && <button type="button" className="btn btn--primary btn--sm" data-testid="fin-import-confirm" disabled={busy} onClick={onConfirm}>{busy ? s.saving : s.confirmImport}</button>}
        </div>
      </div>
    </Modal>
  );
}

function KpiModal({ member, opts, onClose, onDone }) {
  const { tr } = useLanguage();
  const f = tr.finance;
  const s = f.set;
  const [kpi, setKpi] = useState(() => clone(member.kpi));
  const set = (patch) => setKpi((k) => ({ ...k, ...patch }));
  const setRule = (i, patch) => set({ rules: kpi.rules.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  const toggle = (list, v) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const num = (v) => Math.max(0, Math.round(Number(v) || 0));
  return (
    <Modal wide title={s.kpiTitle(member.name || '—')} onClose={onClose}>
      <div className="panel-form" data-testid="fin-kpi-dialog">
        <div className="field">
          <span>{s.mode}</span>
          <div className="checkbox-row">
            {['payment', 'creation', 'none'].map((m) => (
              <label key={m} className="checkbox-chip"><input type="radio" name="fin-mode" data-testid={`fin-mode-${m}`} checked={kpi.mode === m} onChange={() => set({ mode: m })} /> {f.modes[m]}</label>
            ))}
          </div>
        </div>
        <div className="panel-form__grid">
          <label className="field" style={{ gridColumn: 'span 2' }}>
            <span>{s.fixedSalary}</span>
            <input type="number" min="0" step="1000" data-testid="fin-fixed-input" value={kpi.fixed} onChange={(e) => set({ fixed: num(e.target.value) })} />
          </label>
          <div className="field" style={{ gridColumn: 'span 2' }}>
            <span>{s.fixedOn}</span>
            <Switch testId="fin-fixed-switch" checked={kpi.fixedActive} label={s.fixedOn} onChange={(on) => set({ fixedActive: on })} />
          </div>
          {kpi.mode === 'creation' && (
            <label className="field" style={{ gridColumn: 'span 2' }}>
              <span>{s.perStudent}</span>
              <input type="number" min="0" step="1000" data-testid="fin-perstudent" value={kpi.perStudent} onChange={(e) => set({ perStudent: num(e.target.value) })} />
            </label>
          )}
        </div>
        {kpi.mode === 'payment' && (
          <div className="field">
            <span>{s.rulesTitle}</span>
            <span className="section__note">{s.rulesHint}</span>
            {kpi.rules.length === 0 && <span className="section__note">{s.noRulesYet}</span>}
            {kpi.rules.map((r, i) => (
              <div key={i} className="fin-ruleform" data-testid="fin-ruleform">
                <label className="field" style={{ maxWidth: 140 }}>
                  <span>{s.percent}</span>
                  <input type="number" min="0" max="100" step="0.5" data-testid="fin-percent" value={r.percent} onChange={(e) => setRule(i, { percent: Math.min(100, Math.max(0, Number(e.target.value) || 0)) })} />
                </label>
                <div className="field"><span>{s.levels}</span>
                  <div className="checkbox-row">
                    {opts.levels.map((l) => <label key={l} className="checkbox-chip"><input type="checkbox" data-testid={`fin-level-${l}`} checked={r.levels.includes(l)} onChange={() => setRule(i, { levels: toggle(r.levels, l) })} /> {l}</label>)}
                  </div>
                </div>
                <div className="field"><span>{s.tariffs}</span>
                  <div className="checkbox-row">
                    {opts.tariffs.map((t) => <label key={t.id} className="checkbox-chip"><input type="checkbox" data-testid="fin-tariff" checked={r.tariffIds.includes(t.id)} onChange={() => setRule(i, { tariffIds: toggle(r.tariffIds, t.id) })} /> {t.name}</label>)}
                  </div>
                </div>
                <button type="button" className="btn btn--ghost btn--sm" style={{ alignSelf: 'flex-start' }} data-testid="fin-removerule" onClick={() => set({ rules: kpi.rules.filter((_, j) => j !== i) })}><IconTrash /> {s.removeRule}</button>
              </div>
            ))}
            <button type="button" className="btn btn--ghost btn--sm" style={{ alignSelf: 'flex-start' }} data-testid="fin-addrule" onClick={() => set({ rules: [...kpi.rules, { percent: 20, levels: [], tariffIds: opts.tariffs.map((t) => t.id) }] })}><IconPlus /> {s.addRule}</button>
          </div>
        )}
        <div className="panel-form__actions">
          <button type="button" className="btn btn--ghost btn--sm" onClick={onClose}>{tr.common.cancel}</button>
          <button type="button" className="btn btn--primary btn--sm" data-testid="fin-kpi-done" onClick={() => onDone(kpi)}>{s.done}</button>
        </div>
      </div>
    </Modal>
  );
}
