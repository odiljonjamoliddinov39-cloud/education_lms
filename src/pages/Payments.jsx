import { useEffect, useMemo, useState } from 'react';
import { api, ApiError } from '../api.js';
import { useApiList } from '../hooks/useApiList.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import Tag from '../components/Tag.jsx';
import Modal from '../components/Modal.jsx';
import CashModal from '../components/CashModal.jsx';
import { IconPlus, IconEdit, IconTrash, IconLink, IconWallet } from '../components/icons.jsx';
import { fmtMoney, thisMonth, STATUS_SCHEME } from '../lib/money.js';

const TABS = ['cash', 'debts', 'tariffs', 'calendar', 'settings'];
const CURRENCIES = ['UZS', 'USD', 'RUB'];

function useResource(path) {
  const [state, setState] = useState({ data: null, loading: true });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    api(path).then((data) => live && setState({ data, loading: false })).catch(() => live && setState({ data: null, loading: false }));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, tick]);
  return { ...state, reload: () => setTick((n) => n + 1) };
}

// ---------- Cash book ----------
function CashTab({ students, groups, balances, settings, reloadAll }) {
  const { tr } = useLanguage();
  const p = tr.payments;
  const [month, setMonth] = useState(thisMonth());
  const [groupId, setGroupId] = useState('');
  const [picking, setPicking] = useState(false);
  const [payFor, setPayFor] = useState(null);
  const [search, setSearch] = useState('');
  const q = `month=${month}${groupId ? `&groupId=${groupId}` : ''}`;
  const tx = useResource(`/payments/transactions?${q}`);
  const rep = useResource(`/payments/report?month=${month}`);
  const groupName = (id) => groups.find((g) => g.id === id)?.name || '—';
  const items = tx.data?.items || [];
  const r = rep.data;

  async function voidEntry(t) {
    if (!confirm(p.confirmVoid(fmtMoney(t.amount, t.currency)))) return;
    const reason = prompt(p.voidPrompt);
    if (!reason) return;
    try {
      await api(`/payments/transactions/${t.id}/void`, { method: 'POST', body: { reason } });
      tx.reload(); rep.reload(); reloadAll();
    } catch (err) {
      alert(err instanceof ApiError ? err.message : p.errorGeneric);
    }
  }
  const pickable = students.filter((s) => s.name.toLowerCase().includes(search.toLowerCase())).slice(0, 40);

  return (
    <>
      <div className="section__head">
        <div className="filters" style={{ marginBottom: 0, alignItems: 'center' }}>
          <input type="month" value={month} onChange={(e) => setMonth(e.target.value || thisMonth())} aria-label={p.month} />
          <select value={groupId} onChange={(e) => setGroupId(e.target.value)} aria-label={p.group}>
            <option value="">{p.allGroups}</option>
            {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        </div>
        <button className="btn btn--primary btn--sm" onClick={() => { setSearch(''); setPicking(true); }}><IconPlus /> {p.record}</button>
      </div>

      {r && (
        <div className="stat-grid" style={{ marginBottom: 14 }}>
          <div className="stat-card"><div><div className="stat-card__value mono">{r.collected.toLocaleString()}</div><div className="stat-card__label">{p.collected}</div><div className="section__note">{p.entries(r.count)}</div></div></div>
          <div className="stat-card"><div><div className="stat-card__value mono">{r.debt.total.toLocaleString()}</div><div className="stat-card__label">{p.debtTotal}</div><div className="section__note">{p.debtStudents(r.debt.students)}</div></div></div>
          <div className="stat-card"><div><div className="stat-card__value mono">{r.debt.dueThisMonth.toLocaleString()}</div><div className="stat-card__label">{p.dueThisMonth}</div></div></div>
          {r.debt.undetermined > 0 && <div className="stat-card"><div><div className="stat-card__value mono">{r.debt.undetermined}</div><div className="stat-card__label">{p.undetermined}</div><div className="section__note">{p.undeterminedHint(r.debt.undetermined)}</div></div></div>}
          {Object.keys(r.byMethod).length > 0 && (
            <div className="stat-card"><div style={{ width: '100%' }}><div className="stat-card__label" style={{ marginTop: 0, marginBottom: 4 }}>{p.byMethod}</div>
              {Object.entries(r.byMethod).map(([k, v]) => <div key={k} className="list__sub" style={{ display: 'flex', justifyContent: 'space-between' }}><span>{p.methods[k] || k}</span><span className="mono">{v.total.toLocaleString()}</span></div>)}
            </div></div>
          )}
        </div>
      )}

      <div className="table-wrap">
        <table>
          <thead><tr><th>{p.date}</th><th>{p.student}</th><th>{p.group}</th><th>{p.amount}</th><th>{p.method}</th><th>{p.by}</th><th></th></tr></thead>
          <tbody>
            {tx.loading ? <tr><td colSpan={7} style={{ color: 'var(--muted)' }}>{p.loading}</td></tr>
              : items.length === 0 ? <tr><td colSpan={7} style={{ color: 'var(--muted)' }}>{p.noEntries}</td></tr>
              : items.map((t) => (
                <tr key={t.id} style={t.voidedAt ? { opacity: 0.55 } : undefined}>
                  <td className="date">{t.createdDate}</td>
                  <td className="who__name">{t.studentName || '—'} {t.removed && <span className="section__note">{p.removedStudent}</span>}</td>
                  <td>{t.groupId ? groupName(t.groupId) : '—'}</td>
                  <td className="amt" style={t.voidedAt ? { textDecoration: 'line-through' } : undefined}>{fmtMoney(t.amount, t.currency)}{t.note && <div className="section__note">{t.note}</div>}</td>
                  <td>{p.methods[t.method] || t.method}{t.voidedAt && <div><Tag scheme="bad">{p.voided}</Tag> <span className="section__note">{t.voidReason}</span></div>}</td>
                  <td className="section__note">{t.actorName || '—'}</td>
                  <td>
                    <div className="row-actions">
                      {t.receiptUrl && <a className="iconbtn" title={p.viewReceipt} href={t.receiptUrl} target="_blank" rel="noreferrer"><IconLink /></a>}
                      {!t.voidedAt && <button className="iconbtn" title={p.void} onClick={() => voidEntry(t)}><IconTrash /></button>}
                    </div>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>

      {picking && (
        <Modal title={p.record} onClose={() => setPicking(false)}>
          <div className="panel-form">
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={p.search} autoFocus />
            <div style={{ maxHeight: 320, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
              {pickable.map((s) => (
                <button key={s.id} className="btn btn--ghost btn--sm" style={{ justifyContent: 'space-between' }} onClick={() => { setPicking(false); setPayFor(s); }}>
                  <span>{s.name}</span><span className="section__note">{groupName(s.groupId)}</span>
                </button>
              ))}
            </div>
          </div>
        </Modal>
      )}
      {payFor && <CashModal student={payFor} balance={balances[payFor.id]} settings={settings} onClose={() => setPayFor(null)} onSaved={() => { tx.reload(); rep.reload(); reloadAll(); }} />}
    </>
  );
}

// ---------- Balances ----------
function BalancesTab({ students, groups, tariffs, balances, settings, reloadAll }) {
  const { tr } = useLanguage();
  const p = tr.payments;
  const [groupId, setGroupId] = useState('');
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [payFor, setPayFor] = useState(null);
  const [setupFor, setSetupFor] = useState(null);
  const groupName = (id) => groups.find((g) => g.id === id)?.name || '—';
  const order = { debt: 0, due: 1, undetermined: 2, advance: 3, paid: 4 };
  const rows = students
    .filter((s) => (!groupId || s.groupId === groupId) && (!status || balances[s.id]?.status === status) && s.name.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => (order[balances[a.id]?.status] ?? 9) - (order[balances[b.id]?.status] ?? 9) || a.name.localeCompare(b.name));

  return (
    <>
      <div className="section__head">
        <div className="filters" style={{ marginBottom: 0, alignItems: 'center' }}>
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={p.search} />
          <select value={groupId} onChange={(e) => setGroupId(e.target.value)}>
            <option value="">{p.allGroups}</option>
            {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">{p.allStatuses}</option>
            {Object.entries(p.status).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </div>
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>{p.student}</th><th>{p.group}</th><th>{p.cols.status}</th><th>{p.cols.owed}</th><th>{p.cols.lessons}</th><th></th></tr></thead>
          <tbody>
            {rows.length === 0 ? <tr><td colSpan={6} style={{ color: 'var(--muted)' }}>{p.noBalances}</td></tr> : rows.map((s) => {
              const b = balances[s.id];
              const cur = b?.currency;
              return (
                <tr key={s.id}>
                  <td className="who__name">{s.name}</td>
                  <td>{groupName(s.groupId)}</td>
                  <td>{b ? <Tag scheme={STATUS_SCHEME[b.status]} dot>{p.status[b.status]}</Tag> : '—'}{b?.status === 'undetermined' && <div className="section__note">{p.reasons[b.reason]}</div>}</td>
                  <td className="amt" title={b && b.status !== 'undetermined' ? p.breakdown(fmtMoney(b.previousDebt, cur), fmtMoney(b.currentDue, cur)) : undefined}>
                    {!b || b.status === 'undetermined' ? '—' : b.owed > 0 ? fmtMoney(b.owed, cur) : b.advance > 0 ? `+${fmtMoney(b.advance, cur)}` : '0'}
                    {b?.previousDebt > 0 && b.currentDue > 0 && <div className="section__note">{p.breakdown(b.previousDebt.toLocaleString(), b.currentDue.toLocaleString())}</div>}
                  </td>
                  <td className="mono">{b?.lessonsThisMonth ?? '—'}</td>
                  <td>
                    <div className="row-actions">
                      <button className="iconbtn" title={p.record} onClick={() => setPayFor(s)}><IconWallet /></button>
                      <button className="iconbtn" title={p.setup} onClick={() => setSetupFor(s)}><IconEdit /></button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {payFor && <CashModal student={payFor} balance={balances[payFor.id]} settings={settings} onClose={() => setPayFor(null)} onSaved={reloadAll} />}
      {setupFor && <SetupModal student={setupFor} tariffs={tariffs} onClose={() => setSetupFor(null)} onSaved={reloadAll} />}
    </>
  );
}

function SetupModal({ student, tariffs, onClose, onSaved }) {
  const { tr } = useLanguage();
  const p = tr.payments;
  const [form, setForm] = useState({
    tariffId: student.tariffId || '', startedOn: student.startedOn || '', endedOn: student.endedOn || '', discountUntil: student.discountUntil || '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      await api(`/payments/students/${student.id}`, { method: 'PATCH', body: form });
      await onSaved(); onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : p.errorGeneric); setBusy(false);
    }
  }
  return (
    <Modal title={p.setupFor(student.name)} onClose={onClose}>
      <form className="panel-form" onSubmit={submit}>
        <div className="panel-form__grid">
          <label className="field" style={{ gridColumn: 'span 2' }}>
            <span>{p.studentTariff}</span>
            <select value={form.tariffId} onChange={(e) => setForm({ ...form, tariffId: e.target.value })}>
              <option value="">{p.useGroupTariff}</option>
              {tariffs.map((t) => <option key={t.id} value={t.id}>{t.name} — {fmtMoney(t.price, t.currency)}</option>)}
            </select>
          </label>
          <label className="field"><span>{p.startedOn}</span><input type="date" value={form.startedOn} onChange={(e) => setForm({ ...form, startedOn: e.target.value })} /><span className="section__note">{p.startedHint}</span></label>
          <label className="field"><span>{p.endedOn}</span><input type="date" value={form.endedOn} onChange={(e) => setForm({ ...form, endedOn: e.target.value })} /><span className="section__note">{p.endedHint}</span></label>
          <label className="field" style={{ gridColumn: 'span 2' }}><span>{p.discountUntil}</span><input type="month" value={form.discountUntil} onChange={(e) => setForm({ ...form, discountUntil: e.target.value })} /><span className="section__note">{p.discountHint}</span></label>
        </div>
        {error && <div className="login__error">{error}</div>}
        <div className="panel-form__actions">
          <button type="button" className="btn btn--ghost btn--sm" onClick={onClose}>{tr.common.cancel}</button>
          <button type="submit" className="btn btn--primary btn--sm" disabled={busy}>{busy ? p.saving : tr.common.save}</button>
        </div>
      </form>
    </Modal>
  );
}

// ---------- Tariffs ----------
function TariffsTab({ tariffs, reloadAll }) {
  const { tr } = useLanguage();
  const p = tr.payments;
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name: '', price: '', currency: 'UZS', effectiveFrom: thisMonth() });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  function open(t) {
    setEditing(t || {});
    setForm({ name: t?.name || '', price: t ? String(t.price) : '', currency: t?.currency || 'UZS', effectiveFrom: thisMonth() });
    setError('');
  }
  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const body = { name: form.name, price: Number(form.price), currency: form.currency, effectiveFrom: form.effectiveFrom };
      if (editing.id) await api(`/payments/tariffs/${editing.id}`, { method: 'PATCH', body });
      else await api('/payments/tariffs', { method: 'POST', body });
      setEditing(null); await reloadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : p.errorGeneric);
    } finally { setBusy(false); }
  }
  async function remove(t) {
    if (!confirm(p.tariff.confirmDelete(t.name))) return;
    try { await api(`/payments/tariffs/${t.id}`, { method: 'DELETE' }); await reloadAll(); }
    catch (err) { alert(err instanceof ApiError ? err.message : p.errorGeneric); }
  }
  const priceChanged = editing?.id && Number(form.price) !== editing.price;

  return (
    <>
      <div className="section__head">
        <span className="section__note">{p.tariff.priceHint}</span>
        <button className="btn btn--primary btn--sm" onClick={() => open(null)}><IconPlus /> {p.tariff.add}</button>
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>{p.tariff.name}</th><th>{p.tariff.price}</th><th>{p.tariff.history}</th><th></th></tr></thead>
          <tbody>
            {tariffs.length === 0 ? <tr><td colSpan={4} style={{ color: 'var(--muted)' }}>{p.tariff.none}</td></tr> : tariffs.map((t) => (
              <tr key={t.id}>
                <td className="who__name">{t.name} <Tag scheme="neutral">{p.tariff.usedBy(t.usedBy)}</Tag></td>
                <td className="amt">{fmtMoney(t.price, t.currency)}</td>
                <td className="section__note">{(t.priceHistory || []).filter((h) => h.from !== '0000-01').map((h) => `${h.from}: ${h.price.toLocaleString()}`).join(' · ') || '—'}</td>
                <td><div className="row-actions">
                  <button className="iconbtn" title={tr.common.edit} onClick={() => open(t)}><IconEdit /></button>
                  <button className="iconbtn" title={tr.common.delete} onClick={() => remove(t)}><IconTrash /></button>
                </div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editing && (
        <Modal title={editing.id ? p.tariff.edit : p.tariff.add} onClose={() => setEditing(null)}>
          <form className="panel-form" onSubmit={submit}>
            <div className="panel-form__grid">
              <label className="field" style={{ gridColumn: 'span 2' }}><span>{p.tariff.name}</span><input value={form.name} maxLength={80} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></label>
              <label className="field"><span>{p.tariff.price}</span><input type="number" min="0" step="1" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} required /></label>
              <label className="field"><span>{p.tariff.currency}</span>
                <select value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select>
              </label>
              {priceChanged && (
                <label className="field" style={{ gridColumn: 'span 2' }}><span>{p.tariff.effectiveFrom}</span><input type="month" value={form.effectiveFrom} onChange={(e) => setForm({ ...form, effectiveFrom: e.target.value })} /></label>
              )}
            </div>
            {error && <div className="login__error">{error}</div>}
            <div className="panel-form__actions">
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setEditing(null)}>{tr.common.cancel}</button>
              <button type="submit" className="btn btn--primary btn--sm" disabled={busy}>{busy ? p.saving : tr.common.save}</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

// ---------- Groups & days off ----------
function CalendarTab({ groups, tariffs, holidays, reloadAll }) {
  const { tr } = useLanguage();
  const p = tr.payments;
  const gr = tr.groups;
  const [picked, setPicked] = useState(new Set());
  const [bulkTariff, setBulkTariff] = useState('');
  const [msg, setMsg] = useState('');
  const [hol, setHol] = useState({ date: '', name: '', groupId: '' });
  const [error, setError] = useState('');
  const days = (g) => [...new Set((g.sessions || []).flatMap((s) => (Array.isArray(s.days) ? s.days : s.day ? [s.day] : [])))];
  const groupName = (id) => groups.find((g) => g.id === id)?.name || '';

  async function setTariff(g, tariffId) {
    try { await api(`/payments/groups/${g.id}`, { method: 'PATCH', body: { tariffId } }); await reloadAll(); }
    catch (err) { alert(err instanceof ApiError ? err.message : p.errorGeneric); }
  }
  async function applyBulk() {
    try {
      const r = await api('/payments/groups/bulk-tariff', { method: 'POST', body: { tariffId: bulkTariff, groupIds: [...picked] } });
      setMsg(p.applied(r.updated)); setPicked(new Set()); await reloadAll();
    } catch (err) { setMsg(err instanceof ApiError ? err.message : p.errorGeneric); }
  }
  async function addHoliday(e) {
    e.preventDefault(); setError('');
    try { await api('/payments/holidays', { method: 'POST', body: hol }); setHol({ date: '', name: '', groupId: '' }); await reloadAll(); }
    catch (err) { setError(err instanceof ApiError ? err.message : p.errorGeneric); }
  }
  async function removeHoliday(h) {
    try { await api(`/payments/holidays/${h.id}`, { method: 'DELETE' }); await reloadAll(); } catch (err) { alert(err.message); }
  }
  const toggle = (id) => setPicked((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  return (
    <>
      <div className="section__head"><span className="section__title">{p.groupsTitle}</span>
        <div className="filters" style={{ marginBottom: 0, alignItems: 'center' }}>
          <select value={bulkTariff} onChange={(e) => setBulkTariff(e.target.value)}>
            <option value="">—</option>
            {tariffs.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <button className="btn btn--ghost btn--sm" disabled={!picked.size || !bulkTariff} onClick={applyBulk}>{p.applyToSelected} ({picked.size})</button>
        </div>
      </div>
      {msg && <div className="section__note" style={{ marginBottom: 8 }}>{msg}</div>}
      <div className="table-wrap" style={{ marginBottom: 22 }}>
        <table>
          <thead><tr>
            <th><input type="checkbox" aria-label={p.selectAll} checked={picked.size === groups.length && groups.length > 0} onChange={(e) => setPicked(e.target.checked ? new Set(groups.map((g) => g.id)) : new Set())} /></th>
            <th>{p.group}</th><th>{p.schedule}</th><th>{p.groupTariff}</th></tr></thead>
          <tbody>
            {groups.map((g) => (
              <tr key={g.id}>
                <td><input type="checkbox" checked={picked.has(g.id)} onChange={() => toggle(g.id)} /></td>
                <td className="who__name">{g.name}</td>
                <td>{days(g).length ? days(g).map((d) => gr.days[d] || d).join(', ') : <span className="section__note">{p.noSchedule}</span>}</td>
                <td>
                  <select value={g.tariffId || ''} onChange={(e) => setTariff(g, e.target.value)}>
                    <option value="">—</option>
                    {tariffs.map((t) => <option key={t.id} value={t.id}>{t.name} — {fmtMoney(t.price, t.currency)}</option>)}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="section__head"><span className="section__title">{p.holidays}</span><span className="section__note">{p.holidayHint}</span></div>
      <form className="panel-form" onSubmit={addHoliday} style={{ marginBottom: 14 }}>
        <div className="panel-form__grid">
          <label className="field"><span>{p.holidayDate}</span><input type="date" value={hol.date} onChange={(e) => setHol({ ...hol, date: e.target.value })} required /></label>
          <label className="field"><span>{p.holidayName}</span><input value={hol.name} maxLength={80} onChange={(e) => setHol({ ...hol, name: e.target.value })} /></label>
          <label className="field"><span>{p.scope}</span>
            <select value={hol.groupId} onChange={(e) => setHol({ ...hol, groupId: e.target.value })}>
              <option value="">{p.allGroups}</option>
              {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
          </label>
        </div>
        {error && <div className="login__error">{error}</div>}
        <div className="panel-form__actions"><button type="submit" className="btn btn--primary btn--sm"><IconPlus /> {p.addHoliday}</button></div>
      </form>
      <div className="table-wrap">
        <table>
          <tbody>
            {holidays.length === 0 ? <tr><td style={{ color: 'var(--muted)' }}>{p.noHolidays}</td></tr> : holidays.map((h) => (
              <tr key={h.id}>
                <td className="date">{h.date}</td><td>{h.name || '—'}</td>
                <td>{h.groupId ? groupName(h.groupId) || '—' : p.allGroups}</td>
                <td><button className="iconbtn" title={tr.common.delete} onClick={() => removeHoliday(h)}><IconTrash /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

// ---------- Settings ----------
function SettingsTab({ settings, reloadAll }) {
  const { tr } = useLanguage();
  const s = tr.payments.settings;
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  async function save(patch) {
    setError(''); setSaved(false);
    try { await api('/payments/settings', { method: 'PUT', body: patch }); await reloadAll(); setSaved(true); }
    catch (err) { setError(err instanceof ApiError ? err.message : tr.payments.errorGeneric); }
  }
  if (!settings) return null;
  return (
    <div className="panel-form" style={{ maxWidth: 640 }}>
      <div className="section__note" style={{ fontWeight: 700 }}>{s.mode}</div>
      {['legacy', 'new'].map((m) => (
        <label key={m} className="checkbox-chip" style={{ justifyContent: 'flex-start' }}>
          <input type="radio" name="paymode" checked={settings.mode === m} onChange={() => save({ mode: m })} />
          <span>{m === 'legacy' ? s.modeLegacy : s.modeNew}</span>
        </label>
      ))}
      <div className="section__note">{s.modeHelp}</div>
      <label className="checkbox-chip" style={{ justifyContent: 'flex-start' }}>
        <input type="checkbox" checked={settings.requireReceipt} onChange={(e) => save({ requireReceipt: e.target.checked })} /><span>{s.requireReceipt}</span>
      </label>
      <label className="checkbox-chip" style={{ justifyContent: 'flex-start' }}>
        <input type="checkbox" checked={settings.allowUnpriced} onChange={(e) => save({ allowUnpriced: e.target.checked })} /><span>{s.allowUnpriced}</span>
      </label>
      <label className="field"><span>{s.ledgerStart}</span>
        <input type="month" defaultValue={settings.ledgerStart} onBlur={(e) => e.target.value && e.target.value !== settings.ledgerStart && save({ ledgerStart: e.target.value })} />
        <span className="section__note">{s.ledgerHelp}</span>
      </label>
      {error && <div className="login__error">{error}</div>}
      {saved && <div className="section__note" style={{ color: 'var(--good)' }}>{s.saved}</div>}
    </div>
  );
}

export default function Payments() {
  const { tr } = useLanguage();
  const p = tr.payments;
  const [tab, setTab] = useState('cash');
  const studentsList = useApiList('/students');
  const groupsList = useApiList('/groups');
  const tariffsRes = useResource('/payments/tariffs');
  const holidaysRes = useResource('/payments/holidays');
  const balancesRes = useResource('/payments/balances');
  const settingsRes = useResource('/payments/settings');

  const tariffs = tariffsRes.data?.items || [];
  const balances = useMemo(() => Object.fromEntries((balancesRes.data?.items || []).map((b) => [b.studentId, b])), [balancesRes.data]);
  // Setup edits (tariff, dates) live on the student/group records, so the
  // lists are refreshed together with the computed numbers.
  async function reloadAll() {
    tariffsRes.reload(); holidaysRes.reload(); balancesRes.reload(); settingsRes.reload();
    await Promise.all([studentsList.refresh(), groupsList.refresh()]);
  }
  const common = { students: studentsList.items, groups: groupsList.items, tariffs, balances, settings: settingsRes.data, reloadAll };

  return (
    <div className="content">
      <div className="section__head">
        <span className="section__title">{p.title}</span>
        <div className="filters" style={{ marginBottom: 0 }}>
          {TABS.map((k) => <button key={k} className="filter" data-active={tab === k} onClick={() => setTab(k)}>{p.tabs[k]}</button>)}
        </div>
      </div>
      {tab === 'cash' && <CashTab {...common} />}
      {tab === 'debts' && <BalancesTab {...common} />}
      {tab === 'tariffs' && <TariffsTab tariffs={tariffs} reloadAll={reloadAll} />}
      {tab === 'calendar' && <CalendarTab groups={groupsList.items} tariffs={tariffs} holidays={holidaysRes.data?.items || []} reloadAll={reloadAll} />}
      {tab === 'settings' && <SettingsTab settings={settingsRes.data} reloadAll={reloadAll} />}
    </div>
  );
}
