import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../../api.js';
import { useLanguage } from '../../i18n/LanguageContext.jsx';
import Modal from '../Modal.jsx';
import { initials } from '../../lib/financeUtil.js';

// Who confirms trials (online and offline) and who sees the operators' conversion numbers.
export function SalesSettingsModal({ onClose, onSaved }) {
  const { tr } = useLanguage();
  const s = tr.sales.settings;
  const [ctx, setCtx] = useState(null);
  const [admins, setAdmins] = useState({ online: '', offline: '' });
  const [viewers, setViewers] = useState([]);
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { api('/sales/context').then((c) => { setCtx(c); setAdmins({ online: c.trialAdmins.online || '', offline: c.trialAdmins.offline || '' }); setViewers(c.viewers); }).catch((e) => setError(e.message)); }, []);
  async function submit(e) {
    e.preventDefault(); if (busy) return;
    setBusy(true); setError('');
    try {
      await api('/sales/trial-admins', { method: 'PUT', body: { online: admins.online || null, offline: admins.offline || null } });
      await api('/sales/viewers', { method: 'PUT', body: { ids: viewers } });
      await onSaved?.(); onClose();
    } catch (err) { setError(err instanceof ApiError ? err.message : tr.finance.errorGeneric); setBusy(false); }
  }
  const pick = (kind) => (
    <label className="field"><span>{s[kind]}</span>
      <select data-testid={`trial-admin-${kind}`} value={admins[kind]} onChange={(e) => setAdmins({ ...admins, [kind]: e.target.value })}>
        <option value="">{s.none}</option>{ctx?.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
  );
  return (
    <Modal title={s.title} onClose={onClose}>
      <form className="panel-form" onSubmit={submit} data-testid="sales-settings">
        <div className="section__note">{s.trialHint}</div>
        {pick('offline')}{pick('online')}
        <div className="section__note">{s.viewersHint}</div>
        <div className="fin-access">
          {ctx?.users.map((u) => (
            <label key={u.id} className="fin-access__row"><input type="checkbox" data-testid="viewer-check" data-user-id={u.id} checked={viewers.includes(u.id)} onChange={() => setViewers((v) => (v.includes(u.id) ? v.filter((x) => x !== u.id) : [...v, u.id]))} /><span className="fin-av">{initials(u.name)}</span><span><b>{u.name}</b><small>{u.email}</small></span></label>
          ))}
        </div>
        {error && <div className="login__error" data-testid="sales-settings-error">{error}</div>}
        <div className="panel-form__actions"><button type="button" className="btn btn--ghost btn--sm" onClick={onClose}>{s.cancel}</button><button type="submit" className="btn btn--primary btn--sm" data-testid="sales-settings-save" disabled={busy}>{s.save}</button></div>
      </form>
    </Modal>
  );
}

const EXT_STAGES = ['NEW', 'TRIAL_SET', 'JUNK'];

// "Ulanishlar": Bitrix24, amoCRM and the API key for any other system. Secrets are typed here once and stay on the server.
export function IntegrationsModal({ onClose }) {
  const { tr } = useLanguage();
  const t = tr.sales.integrations;
  const [data, setData] = useState(null);
  const [open, setOpen] = useState(null); // service key
  const [draft, setDraft] = useState({});
  const [msg, setMsg] = useState(null); // {ok, text}
  const [verified, setVerified] = useState(false);
  const [busy, setBusy] = useState(false);
  const [offAsk, setOffAsk] = useState(false);
  const load = useCallback(async () => { try { setData(await api('/integrations')); } catch (e) { setMsg({ ok: false, text: e.message }); } }, []);
  useEffect(() => { load(); }, [load]);
  const item = (k) => data?.items.find((i) => i.key === k) || {};
  const start = (k) => { const c = item(k); setOpen(k); setMsg(null); setVerified(false); setOffAsk(false); setDraft({ url: '', secret: '', subdomain: c.subdomain || '', stageMap: { ...(c.stageMap || {}) }, userMap: { ...(c.userMap || {}) }, trialDateField: c.trialDateField || '', appToken: '' }); };
  const base = data?.base || '';
  const cur = open ? item(open) : {};
  const copy = (text) => { try { navigator.clipboard?.writeText(text); setMsg({ ok: true, text: t.copied }); } catch { /* clipboard may be blocked */ } };
  const row = (label, value, note) => (
    <div className="fin-int-copy"><label>{label}</label><div><code data-testid="int-copy-value">{value}</code><button type="button" className="btn btn--ghost btn--sm" onClick={() => copy(value)}>{t.copy}</button></div>{note && <small>{note}</small>}</div>
  );
  async function verify() {
    setBusy(true); setMsg(null);
    try { const r = await api(`/integrations/${open}/verify`, { method: 'POST', body: { url: draft.url, subdomain: draft.subdomain, secret: draft.secret } }); setVerified(true); setMsg({ ok: true, text: t.verifiedOk(r.stages.length) }); setDraft((d) => ({ ...d, stages: r.stages })); }
    catch (e) { setVerified(false); setMsg({ ok: false, text: e.message }); } finally { setBusy(false); }
  }
  async function save(extra = {}) {
    setBusy(true); setMsg(null);
    try {
      const body = open === 'api' ? extra : { url: draft.url || undefined, secret: draft.secret || undefined, subdomain: draft.subdomain || undefined, stageMap: draft.stageMap, userMap: draft.userMap, trialDateField: open === 'bitrix24' ? draft.trialDateField : undefined, appToken: open === 'bitrix24' && draft.appToken ? draft.appToken : undefined };
      await api(`/integrations/${open}`, { method: 'PUT', body });
      await load(); if (open === 'api') { setMsg({ ok: true, text: extra.newKey ? t.newKeyMade : t.saved }); } else setOpen(null);
    } catch (e) { setMsg({ ok: false, text: e instanceof ApiError ? e.message : tr.finance.errorGeneric }); } finally { setBusy(false); }
  }
  async function off() {
    if (!offAsk) { setOffAsk(true); return; }
    await api(`/integrations/${open}`, { method: 'DELETE' }); await load(); setOpen(null);
  }
  const stageTable = (hint) => (
    <div className="fin-int-map">{EXT_STAGES.map((k) => <label key={k}><span>{t.stages[k]}</span><input data-testid={`int-stage-${k}`} placeholder={hint[k]} value={draft.stageMap?.[k] || ''} onChange={(e) => setDraft({ ...draft, stageMap: { ...draft.stageMap, [k]: e.target.value.trim() } })} /></label>)}</div>
  );
  const userTable = (ph) => (data?.operators?.length
    ? <div className="fin-int-map">{data.operators.map((o) => <label key={o.id}><span>{o.name}</span><input data-testid="int-user" placeholder={ph} value={draft.userMap?.[o.id] || ''} onChange={(e) => setDraft({ ...draft, userMap: { ...draft.userMap, [o.id]: e.target.value.trim() } })} /></label>)}</div>
    : <div className="section__note">{t.noOperators}</div>);
  const step = (n, title, body) => <section className="fin-int-step"><h4><span>{n}</span>{title}</h4>{body}</section>;
  const msgBox = msg && <p className={`fin-int-msg ${msg.ok ? 'ok' : 'err'}`} data-testid="int-msg">{msg.text}</p>;

  let body;
  if (!open) {
    body = (
      <>
        <div className="section__note">{t.lead}</div>
        <ul className="fin-int-ol">{t.flow.map((x, i) => <li key={i}>{x}</li>)}</ul>
        <div className="fin-int-list">
          {['bitrix24', 'amocrm', 'api'].map((k) => (
            <button key={k} type="button" className="fin-int-card" data-testid={`int-card-${k}`} onClick={() => start(k)}>
              <span><b>{t.services[k].name}</b><small>{t.services[k].sub}</small>{item(k).status === 'on' && <small>{t.connectedBy(item(k).connectedBy || '—', (item(k).connectedAt || '').slice(0, 10))}</small>}</span>
              <span className={`fin-int-chip ${item(k).status === 'on' ? 'on' : ''}`} data-testid={`int-status-${k}`}>{item(k).status === 'on' ? t.on : t.off}</span>
            </button>
          ))}
        </div>
      </>
    );
  } else if (open === 'bitrix24') {
    body = (
      <>
        {step(1, t.bx.webhookTitle, <><ol className="fin-int-ol">{t.bx.webhookSteps.map((x, i) => <li key={i}>{x}</li>)}</ol>
          <div className="fin-int-row"><input data-testid="int-url" placeholder={cur.urlMasked ? t.savedValue(cur.urlMasked) : 'https://academy.bitrix24.uz/rest/1/xxxxxxxxxxxx/'} value={draft.url} onChange={(e) => { setDraft({ ...draft, url: e.target.value }); setVerified(false); }} /><button type="button" className="btn btn--ghost btn--sm" data-testid="int-verify" disabled={busy} onClick={verify}>{t.verify}</button></div>{msgBox}</>)}
        {step(2, t.bx.stagesTitle, <><p className="section__note">{t.bx.stagesHint}</p>{stageTable({ NEW: 'NEW', TRIAL_SET: 'UC_…', JUNK: 'JUNK' })}
          <label className="field"><span>{t.bx.trialField}</span><input data-testid="int-trial-field" placeholder="UF_CRM_…" value={draft.trialDateField} onChange={(e) => setDraft({ ...draft, trialDateField: e.target.value.trim().toUpperCase() })} /></label></>)}
        {step(3, t.operators, <><p className="section__note">{t.bx.usersHint}</p>{userTable('12')}</>)}
        {step(4, t.bx.eventsTitle, <><p className="section__note">{t.bx.eventsHint}</p>{row(t.address, `${base}/api/integrations/bitrix24/events?token=${cur.eventToken || ''}`, t.bx.eventsNote)}
          <label className="field"><span>{t.bx.appToken}{cur.appTokenSet ? ` · ${t.set}` : ''}</span><input data-testid="int-app-token" value={draft.appToken} onChange={(e) => setDraft({ ...draft, appToken: e.target.value.trim() })} /></label>
          {cur.lastSyncAt && <p className="section__note">{t.lastSync((cur.lastSyncAt || '').slice(0, 16).replace('T', ' '))}{cur.lastError ? ` · ${cur.lastError}` : ''}</p>}</>)}
      </>
    );
  } else if (open === 'amocrm') {
    body = (
      <>
        {step(1, t.amo.title, <><ol className="fin-int-ol">{t.amo.steps.map((x, i) => <li key={i}>{x}</li>)}</ol>
          <div className="fin-int-row"><input data-testid="int-subdomain" placeholder="academy" value={draft.subdomain} onChange={(e) => { setDraft({ ...draft, subdomain: e.target.value.trim() }); setVerified(false); }} /><span className="section__note">.amocrm.ru</span></div>
          <div className="fin-int-row"><input data-testid="int-secret" placeholder={cur.secretMasked ? t.savedValue(cur.secretMasked) : t.amo.secret} value={draft.secret} onChange={(e) => { setDraft({ ...draft, secret: e.target.value }); setVerified(false); }} /><button type="button" className="btn btn--ghost btn--sm" data-testid="int-verify" disabled={busy} onClick={verify}>{t.verify}</button></div>{msgBox}</>)}
        {step(2, t.amo.stagesTitle, <>{stageTable({ NEW: 'status_id', TRIAL_SET: 'status_id', JUNK: 'status_id' })}</>)}
        {step(3, t.operators, userTable(t.amo.userId))}
        {step(4, t.amo.eventsTitle, <>{row(t.address, `${base}/api/integrations/amocrm/events?token=${cur.eventToken || ''}`)}</>)}
      </>
    );
  } else {
    const sample = JSON.stringify({ name: 'Ali Valiyev', phone: '+998901234567', course: 'Offline', stage: 'NEW', operator_email: 'operator@gmail.com', external_id: 'form-1024' }, null, 2);
    body = (
      <>
        {step(1, t.api.how, <p className="section__note">{t.api.howText}</p>)}
        {step(2, t.api.keyTitle, <>{row(t.api.url, `${base}/api/integrations/leads`)}{cur.apiKey ? row(t.api.key, cur.apiKey, t.api.keyNote) : <p className="section__note">{t.api.noKey}</p>}
          <div className="row-actions"><button type="button" className="btn btn--ghost btn--sm" data-testid="int-newkey" disabled={busy} onClick={() => save({ newKey: true })}>{cur.apiKey ? t.api.newKey : t.api.makeKey}</button></div>{msgBox}</>)}
        {step(3, t.api.dataTitle, <><pre className="fin-int-pre">{sample}</pre><p className="section__note">{t.api.dataNote}</p></>)}
      </>
    );
  }
  return (
    <Modal title={open ? `${t.title} · ${t.services[open].name}` : t.title} onClose={onClose} wide>
      <div className="fin-int" data-testid="integrations">
        {open && <div className="fin-int-top"><button type="button" className="btn btn--ghost btn--sm" data-testid="int-back" onClick={() => setOpen(null)}>← {t.title}</button><span className={`fin-int-chip ${cur.status === 'on' ? 'on' : ''}`}>{cur.status === 'on' ? t.on : t.off}</span></div>}
        {body}
        {open && (
          <div className="panel-form__actions">
            {cur.status === 'on' && <button type="button" className="btn btn--ghost btn--sm" data-testid="int-off" onClick={off}>{offAsk ? t.offAgain : t.off2}</button>}
            {open === 'bitrix24' && cur.status === 'on' && <button type="button" className="btn btn--ghost btn--sm" data-testid="int-sync" onClick={async () => { try { const r = await api('/integrations/bitrix24/sync', { method: 'POST' }); setMsg({ ok: !r.error, text: r.error || t.synced(r.synced) }); load(); } catch (e) { setMsg({ ok: false, text: e.message }); } }}>{t.sync}</button>}
            {open !== 'api' && <button type="button" className="btn btn--primary btn--sm" data-testid="int-save" disabled={busy || (!verified && cur.status !== 'on')} onClick={() => save()}>{cur.status === 'on' ? t.save : t.connect}</button>}
            <button type="button" className="btn btn--ghost btn--sm" onClick={onClose}>{t.close}</button>
          </div>
        )}
      </div>
    </Modal>
  );
}
