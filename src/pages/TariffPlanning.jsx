import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../api.js';
import { useApiList } from '../hooks/useApiList.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import Tag from '../components/Tag.jsx';
import HolidaysModal from '../components/HolidaysModal.jsx';
import Modal from '../components/Modal.jsx';
import CalendarModal from '../components/CalendarModal.jsx';
import { IconPlus, IconEdit, IconTrash, IconCalendar } from '../components/icons.jsx';
import { fmtMoney, thisMonth } from '../lib/money.js';
import { useLiveRefresh } from '../lib/dataSync.js';
import { LEVELS, levelOf, tariffLevelLabel, tariffFits } from '../lib/levels.js';

const CURRENCIES = ['UZS', 'USD', 'RUB'];

export default function TariffPlanning() {
  const { tr } = useLanguage();
  const p = tr.payments;
  const pl = p.plan;
  const tariffsList = useApiList('/payments/tariffs');
  const groupsList = useApiList('/groups');
  const tariffs = tariffsList.items;
  const groups = groupsList.items;
  const [settings, setSettings] = useState(null);
  const [editing, setEditing] = useState(null);
  const [showHolidays, setShowHolidays] = useState(false);
  const [form, setForm] = useState({ name: '', price: '', trialPrice: '', lessonsPerPayment: '', currency: 'UZS', effectiveFrom: thisMonth(), levelFrom: '', levelTo: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState(new Set());
  const [bulkTariff, setBulkTariff] = useState('');
  const [msg, setMsg] = useState('');
  const [calGroup, setCalGroup] = useState(null);
  const month = thisMonth();
  const [calendars, setCalendars] = useState({});
  // Narrows the group list (and the tariffs offered) to one level.
  const [levelFilter, setLevelFilter] = useState('');

  const loadExtras = useCallback(() => {
    api('/payments/settings').then(setSettings).catch(() => {});
    api('/payments/overview').then((o) => setCalendars(o.calendars || {})).catch(() => {});
  }, []);
  useEffect(() => { loadExtras(); }, [loadExtras]);
  useLiveRefresh(loadExtras);
  const reload = async () => {
    await Promise.all([tariffsList.refresh(), groupsList.refresh()]);
    api('/payments/overview').then((o) => setCalendars(o.calendars || {})).catch(() => {});
  };

  function open(t) {
    setEditing(t || {});
    setForm({ name: t?.name || '', price: t ? String(t.price) : '', trialPrice: Number.isSafeInteger(t?.trialPrice) ? String(t.trialPrice) : '', lessonsPerPayment: Number.isInteger(t?.lessonsPerPayment) ? String(t.lessonsPerPayment) : '', currency: t?.currency || 'UZS', effectiveFrom: thisMonth(), levelFrom: t?.levelFrom || '', levelTo: t?.levelTo || '' });
    setError('');
  }
  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const body = { name: form.name, price: Number(form.price), trialPrice: form.trialPrice === '' ? null : Number(form.trialPrice), lessonsPerPayment: form.lessonsPerPayment === '' ? null : Number(form.lessonsPerPayment), currency: form.currency, effectiveFrom: form.effectiveFrom, levelFrom: form.levelFrom, levelTo: form.levelTo };
      if (editing.id) await api(`/payments/tariffs/${editing.id}`, { method: 'PATCH', body });
      else await api('/payments/tariffs', { method: 'POST', body });
      setEditing(null); await reload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : p.errorGeneric);
    } finally { setBusy(false); }
  }
  async function remove(t) {
    if (!confirm(pl.confirmDelete(t.name))) return;
    try { await api(`/payments/tariffs/${t.id}`, { method: 'DELETE' }); await reload(); }
    catch (err) { alert(err instanceof ApiError ? err.message : p.errorGeneric); }
  }
  async function setGroupTariff(g, tariffId) {
    try { await api(`/payments/groups/${g.id}`, { method: 'PATCH', body: { tariffId } }); await reload(); }
    catch (err) { alert(err instanceof ApiError ? err.message : p.errorGeneric); }
  }
  async function applyBulk() {
    try {
      const r = await api('/payments/groups/bulk-tariff', { method: 'POST', body: { tariffId: bulkTariff, groupIds: [...picked] } });
      setMsg(pl.applied(r.updated)); setPicked(new Set()); await reload();
    } catch (err) { setMsg(err instanceof ApiError ? err.message : p.errorGeneric); }
  }
  async function save(patch) {
    try { setSettings(await api('/payments/settings', { method: 'PUT', body: patch })); } catch (err) { alert(err.message); }
  }
  const toggle = (id) => setPicked((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  // The group list can be narrowed to one level; tariffs that fit a level come first.
  const shownGroups = levelFilter ? groups.filter((g) => levelOf(g.level) === levelFilter) : groups;
  const tariffsFor = (level) => [...tariffs].sort((a, b) => Number(tariffFits(b, level) && Boolean(b.levelFrom)) - Number(tariffFits(a, level) && Boolean(a.levelFrom)));
  const setLevel = (key, value) => setForm((f) => {
    if (!value) return { ...f, levelFrom: '', levelTo: '' };
    const next = { ...f, [key]: value };
    if (value && !f[key === 'levelFrom' ? 'levelTo' : 'levelFrom']) next[key === 'levelFrom' ? 'levelTo' : 'levelFrom'] = value;
    // Keep the range the right way round.
    if (next.levelFrom && next.levelTo && LEVELS.indexOf(next.levelFrom) > LEVELS.indexOf(next.levelTo)) next[key === 'levelFrom' ? 'levelTo' : 'levelFrom'] = value;
    return next;
  });
  const priceChanged = editing?.id && Number(form.price) !== editing.price;

  return (
    <div className="content">
      <div className="section__head">
        <span className="section__title">{p.planTitle}</span>
        <button className="btn btn--ghost btn--sm" data-testid="open-holidays" onClick={() => setShowHolidays(true)}>{tr.holidays.button}</button>
        <button className="btn btn--primary btn--sm" onClick={() => open(null)}><IconPlus /> {pl.add}</button>
      </div>
      {showHolidays && <HolidaysModal canEdit onClose={() => setShowHolidays(false)} onSaved={loadExtras} />}
      <div className="section__note" style={{ marginBottom: 8 }}>{pl.tariffHint}</div>
      <div className="table-wrap" style={{ marginBottom: 24 }}>
        <table className="table-cards">
          <thead><tr><th>{pl.name}</th><th>{pl.level}</th><th>{pl.price}</th><th>{pl.trialPrice}</th><th>{pl.history}</th><th></th></tr></thead>
          <tbody>
            {tariffs.length === 0 ? <tr><td colSpan={6} style={{ color: 'var(--muted)' }}>{pl.none}</td></tr> : tariffs.map((t) => (
              <tr key={t.id}>
                <td className="who__name cell--full">{t.name} <Tag scheme="neutral">{pl.usedBy(t.usedBy)}</Tag></td>
                <td data-label={pl.level} data-testid="tariff-level">{t.levelFrom ? <Tag scheme="accent">{tariffLevelLabel(t)}</Tag> : <span className="section__note">{pl.anyLevel}</span>}</td>
                <td className="amt" data-label={pl.price}>{fmtMoney(t.price, t.currency)}<div className="section__note">{t.lessonsPerPayment === 0 ? pl.perMonth : pl.perLessons(Number.isInteger(t.lessonsPerPayment) ? t.lessonsPerPayment : 12)}</div></td>
                <td className="amt" data-label={pl.trialPrice}>{Number.isSafeInteger(t.trialPrice) ? fmtMoney(t.trialPrice, t.currency) : pl.trialNone}</td>
                <td className="section__note cell--full" data-label={pl.history}>{(t.priceHistory || []).filter((h) => h.from !== '0000-01').map((h) => `${h.from}: ${h.price.toLocaleString()}`).join(' · ') || '—'}</td>
                <td className="cell--full"><div className="row-actions">
                  <button className="iconbtn" title={tr.common.edit} onClick={() => open(t)}><IconEdit /></button>
                  <button className="iconbtn" title={tr.common.delete} onClick={() => remove(t)}><IconTrash /></button>
                </div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="section__head">
        <span className="section__title">{pl.groups}</span>
        <div className="filters" style={{ marginBottom: 0, alignItems: 'center' }}>
          <select data-testid="level-filter" value={levelFilter} onChange={(e) => { setLevelFilter(e.target.value); setPicked(new Set()); setBulkTariff(''); }} aria-label={pl.level}>
            <option value="">{pl.allLevels}</option>
            {LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
          </select>
          <select value={bulkTariff} onChange={(e) => setBulkTariff(e.target.value)} aria-label={pl.groupTariff}>
            <option value="">—</option>
            {tariffsFor(levelFilter).map((t) => <option key={t.id} value={t.id}>{t.name}{t.levelFrom ? ` · ${tariffLevelLabel(t)}` : ''}</option>)}
          </select>
          <button className="btn btn--ghost btn--sm" disabled={!picked.size || !bulkTariff} onClick={applyBulk}>{pl.applyToSelected} ({picked.size})</button>
        </div>
      </div>
      {msg && <div className="section__note" style={{ marginBottom: 8 }}>{msg}</div>}
      <label className="checkbox-chip" style={{ justifyContent: 'flex-start', marginBottom: 8 }}>
        <input type="checkbox" data-testid="select-all-groups" checked={shownGroups.length > 0 && shownGroups.every((g) => picked.has(g.id))} onChange={(e) => setPicked(e.target.checked ? new Set(shownGroups.map((g) => g.id)) : new Set())} />
        <span>{pl.selectAll}</span>
      </label>
      <div className="table-wrap" style={{ marginBottom: 24 }}>
        <table className="table-cards">
          <thead><tr><th>{pl.group}</th><th>{pl.groupLevel}</th><th>{pl.lessons}</th><th>{pl.groupTariff}</th></tr></thead>
          <tbody>
            {shownGroups.length === 0 && <tr><td colSpan={4} style={{ color: 'var(--muted)' }}>{pl.noGroupsAtLevel}</td></tr>}
            {shownGroups.map((g) => {
              const cal = calendars[g.id];
              return (
                <tr key={g.id}>
                  <td className="who__name cell--full">
                    <label style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <input type="checkbox" checked={picked.has(g.id)} onChange={() => toggle(g.id)} aria-label={g.name} />
                      <span>{g.name}</span>
                    </label>
                  </td>
                  <td data-label={pl.groupLevel}>{g.level ? <Tag scheme="accent">{g.level}</Tag> : <span className="section__note">—</span>}</td>
                  <td data-label={pl.lessons}>
                    <button className="btn btn--ghost btn--sm" onClick={() => setCalGroup(g)}>
                      <IconCalendar /> {cal?.days?.length ? p.calendar.count(cal.days.length) : <span className="section__note">{p.calendar.none}</span>}
                    </button>
                  </td>
                  <td data-label={pl.groupTariff}>
                    <select value={g.tariffId || ''} onChange={(e) => setGroupTariff(g, e.target.value)}>
                      <option value="">—</option>
                      {tariffsFor(levelOf(g.level)).map((t) => <option key={t.id} value={t.id}>{t.name}{t.levelFrom ? ` · ${tariffLevelLabel(t)}` : ''} — {fmtMoney(t.price, t.currency)}</option>)}
                    </select>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {settings && (
        <div className="panel-form" style={{ maxWidth: 640 }}>
          <div className="section__note" style={{ fontWeight: 700 }}>{pl.settings}</div>
          <div className="section__note" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <span>{p.mode.label}:</span>
            {['legacy', 'new'].map((m) => <button key={m} className="filter" data-active={settings.mode === m} onClick={() => save({ mode: m })}>{p.mode[m]}</button>)}
          </div>
          <div className="section__note">{p.mode.help}</div>
          <label className="checkbox-chip" style={{ justifyContent: 'flex-start' }}>
            <input type="checkbox" checked={settings.requireReceipt} onChange={(e) => save({ requireReceipt: e.target.checked })} /><span>{pl.requireReceipt}</span>
          </label>
        </div>
      )}

      {editing && (
        <Modal title={editing.id ? pl.edit : pl.add} onClose={() => setEditing(null)}>
          <form className="panel-form" onSubmit={submit}>
            <div className="panel-form__grid">
              <label className="field" style={{ gridColumn: 'span 2' }}><span>{pl.name}</span><input value={form.name} maxLength={80} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></label>
              <label className="field"><span>{pl.levelFrom}</span>
                <select data-testid="level-from" value={form.levelFrom} onChange={(e) => setLevel('levelFrom', e.target.value)}>
                  <option value="">{pl.anyLevel}</option>
                  {LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
                </select>
              </label>
              <label className="field"><span>{pl.levelTo}</span>
                <select data-testid="level-to" value={form.levelTo} onChange={(e) => setLevel('levelTo', e.target.value)}>
                  <option value="">{pl.anyLevel}</option>
                  {LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
                </select>
              </label>
              <span className="section__note" style={{ gridColumn: '1 / -1', marginTop: -6 }}>{pl.levelHint}</span>
              <label className="field"><span>{pl.price}</span><input type="number" min="0" step="1" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} required /></label>
              <label className="field"><span>{pl.currency}</span>
                <select value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select>
              </label>
              <label className="field" style={{ gridColumn: 'span 2' }}><span>{pl.trialPrice}</span><input type="number" min="0" step="1" value={form.trialPrice} onChange={(e) => setForm({ ...form, trialPrice: e.target.value })} /><span className="section__note">{pl.trialHint}</span></label>
              <label className="field" style={{ gridColumn: 'span 2' }}><span>{pl.lessonsPerPayment}</span><input type="number" min="0" max="31" step="1" data-testid="lessons-per-payment" placeholder="12" value={form.lessonsPerPayment} onChange={(e) => setForm({ ...form, lessonsPerPayment: e.target.value })} /><span className="section__note">{pl.lessonsHint}</span></label>
              {priceChanged && (
                <label className="field" style={{ gridColumn: 'span 2' }}><span>{pl.effectiveFrom}</span><input type="month" value={form.effectiveFrom} onChange={(e) => setForm({ ...form, effectiveFrom: e.target.value })} /></label>
              )}
            </div>
            {error && <div className="login__error">{error}</div>}
            <div className="panel-form__actions">
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setEditing(null)}>{tr.common.cancel}</button>
              <button type="submit" className="btn btn--primary btn--sm" disabled={busy}>{busy ? p.saving : p.save}</button>
            </div>
          </form>
        </Modal>
      )}
      {calGroup && <CalendarModal group={calGroup} month={month} canEdit onClose={() => setCalGroup(null)} onSaved={reload} />}
    </div>
  );
}
