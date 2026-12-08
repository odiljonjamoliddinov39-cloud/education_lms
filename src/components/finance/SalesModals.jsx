import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../../api.js';
import { useLanguage } from '../../i18n/LanguageContext.jsx';
import RModal from './RModal.jsx';

// **bold** in the strings
const bold = (text) => String(text).split('**').map((x, i) => (i % 2 ? <b key={i}>{x}</b> : x));

const EXT_STAGES = ['NEW', 'QUALIFIED', 'TRIAL_SET', 'JUNK'];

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
    <div className="lk-int-copy"><label>{label}</label><div><code data-testid="int-copy-value">{value}</code><button type="button" className="rbtn" onClick={() => copy(value)}>{t.copy}</button></div>{note && <small>{note}</small>}</div>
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
    <div className="lk-int-map">{EXT_STAGES.map((k) => <label key={k}><span>{t.stages[k]}</span><input className="rinput" data-testid={`int-stage-${k}`} placeholder={hint[k]} value={draft.stageMap?.[k] || ''} onChange={(e) => setDraft({ ...draft, stageMap: { ...draft.stageMap, [k]: e.target.value.trim() } })} /></label>)}</div>
  );
  const userTable = (ph) => (data?.operators?.length
    ? <div className="lk-int-map">{data.operators.map((o) => <label key={o.id}><span>{o.name}</span><input className="rinput" data-testid="int-user" placeholder={ph} value={draft.userMap?.[o.id] || ''} onChange={(e) => setDraft({ ...draft, userMap: { ...draft.userMap, [o.id]: e.target.value.trim() } })} /></label>)}</div>
    : <div className="rmuted">{t.noOperators}</div>);
  const step = (n, title, body) => <section className="lk-int-step"><h4><span>{n}</span>{title}</h4>{body}</section>;
  const msgBox = msg && <p className={`lk-int-msg ${msg.ok ? 'ok' : 'err'}`} data-testid="int-msg">{msg.text}</p>;

  let body;
  if (!open) {
    body = (
      <>
        <div className="lk-int-lead"><p className="rmuted">{bold(t.lead)}</p>
        <ul className="lk-int-ol">{t.flow.map((x, i) => <li key={i}>{bold(x)}</li>)}</ul></div>
        <div className="lk-int-list">
          {['bitrix24', 'amocrm', 'api'].map((k) => (
            <button key={k} type="button" className="lk-int-card" data-testid={`int-card-${k}`} onClick={() => start(k)}>
              <span><b>{t.services[k].name}</b><small>{t.services[k].sub}</small>{item(k).status === 'on' && <small>{t.connectedBy(item(k).connectedBy || '—', (item(k).connectedAt || '').slice(0, 10))}</small>}</span>
              <span className={`lk-int-chip ${item(k).status === 'on' ? 'on' : ''}`} data-testid={`int-status-${k}`}>{item(k).status === 'on' ? t.on : t.off}</span>
            </button>
          ))}
        </div>
      </>
    );
  } else if (open === 'bitrix24') {
    body = (
      <>
        {step(1, t.bx.webhookTitle, <><ol className="lk-int-ol">{t.bx.webhookSteps.map((x, i) => <li key={i}>{x}</li>)}</ol>
          <div className="lk-int-row"><input className="rinput" data-testid="int-url" placeholder={cur.urlMasked ? t.savedValue(cur.urlMasked) : 'https://academy.bitrix24.uz/rest/1/xxxxxxxxxxxx/'} value={draft.url} onChange={(e) => { setDraft({ ...draft, url: e.target.value }); setVerified(false); }} /><button type="button" className="rbtn" data-testid="int-verify" disabled={busy} onClick={verify}>{t.verify}</button></div>{msgBox}</>)}
        {step(2, t.bx.stagesTitle, <><p className="rmuted">{t.bx.stagesHint}</p>{stageTable({ NEW: 'NEW', QUALIFIED: 'UC_…', TRIAL_SET: 'UC_…', JUNK: 'JUNK' })}
          <label className="field"><span>{t.bx.trialField}</span><input className="rinput" data-testid="int-trial-field" placeholder="UF_CRM_…" value={draft.trialDateField} onChange={(e) => setDraft({ ...draft, trialDateField: e.target.value.trim().toUpperCase() })} /></label></>)}
        {step(3, t.operators, <><p className="rmuted">{t.bx.usersHint}</p>{userTable('12')}</>)}
        {step(4, t.bx.eventsTitle, <><p className="rmuted">{t.bx.eventsHint}</p>{row(t.address, `${base}/api/integrations/bitrix24/events?token=${cur.eventToken || ''}`, t.bx.eventsNote)}
          <label className="field"><span>{t.bx.appToken}{cur.appTokenSet ? ` · ${t.set}` : ''}</span><input className="rinput" data-testid="int-app-token" value={draft.appToken} onChange={(e) => setDraft({ ...draft, appToken: e.target.value.trim() })} /></label>
          {cur.lastSyncAt && <p className="rmuted">{t.lastSync((cur.lastSyncAt || '').slice(0, 16).replace('T', ' '))}{cur.lastError ? ` · ${cur.lastError}` : ''}</p>}</>)}
      </>
    );
  } else if (open === 'amocrm') {
    body = (
      <>
        {step(1, t.amo.title, <><ol className="lk-int-ol">{t.amo.steps.map((x, i) => <li key={i}>{x}</li>)}</ol>
          <div className="lk-int-row"><input className="rinput" data-testid="int-subdomain" placeholder="academy" value={draft.subdomain} onChange={(e) => { setDraft({ ...draft, subdomain: e.target.value.trim() }); setVerified(false); }} /><span className="rmuted">.amocrm.ru</span></div>
          <div className="lk-int-row"><input className="rinput" data-testid="int-secret" placeholder={cur.secretMasked ? t.savedValue(cur.secretMasked) : t.amo.secret} value={draft.secret} onChange={(e) => { setDraft({ ...draft, secret: e.target.value }); setVerified(false); }} /><button type="button" className="rbtn" data-testid="int-verify" disabled={busy} onClick={verify}>{t.verify}</button></div>{msgBox}</>)}
        {step(2, t.amo.stagesTitle, <>{stageTable({ NEW: 'status_id', QUALIFIED: 'status_id', TRIAL_SET: 'status_id', JUNK: 'status_id' })}</>)}
        {step(3, t.operators, userTable(t.amo.userId))}
        {step(4, t.amo.eventsTitle, <>{row(t.address, `${base}/api/integrations/amocrm/events?token=${cur.eventToken || ''}`)}</>)}
      </>
    );
  } else {
    const sample = JSON.stringify({ name: 'Ali Valiyev', phone: '+998901234567', course: 'Offline', stage: 'NEW', operator_email: 'operator@gmail.com', external_id: 'form-1024' }, null, 2);
    body = (
      <>
        {step(1, t.api.how, <p className="rmuted">{t.api.howText}</p>)}
        {step(2, t.api.keyTitle, <>{row(t.api.url, `${base}/api/integrations/leads`)}{cur.apiKey ? row(t.api.key, cur.apiKey, t.api.keyNote) : <p className="rmuted">{t.api.noKey}</p>}
          <div className="row-actions"><button type="button" className="rbtn" data-testid="int-newkey" disabled={busy} onClick={() => save({ newKey: true })}>{cur.apiKey ? t.api.newKey : t.api.makeKey}</button></div>{msgBox}</>)}
        {step(3, t.api.dataTitle, <><pre className="lk-int-pre">{sample}</pre><p className="rmuted">{t.api.dataNote}</p></>)}
      </>
    );
  }
  return (
    <RModal title={open ? `${t.title} · ${t.services[open].name}` : t.title} onClose={onClose} className="lk-int-modal">
      <div className="lk-int" data-testid="integrations">
        {open && <div className="lk-int-top"><button type="button" className="rbtn" data-testid="int-back" onClick={() => setOpen(null)}>← {t.title}</button><span className={`lk-int-chip ${cur.status === 'on' ? 'on' : ''}`}>{cur.status === 'on' ? t.on : t.off}</span></div>}
        {body}
        {open && (
          <div className="date-actions">
            {cur.status === 'on' && <button type="button" className="rbtn" data-testid="int-off" onClick={off}>{offAsk ? t.offAgain : t.off2}</button>}
            {open === 'bitrix24' && cur.status === 'on' && <button type="button" className="rbtn" data-testid="int-sync" onClick={async () => { try { const r = await api('/integrations/bitrix24/sync', { method: 'POST' }); setMsg({ ok: !r.error, text: r.error || t.synced(r.synced) }); load(); } catch (e) { setMsg({ ok: false, text: e.message }); } }}>{t.sync}</button>}
            {open !== 'api' && <button type="button" className="rbtn rprimary" data-testid="int-save" disabled={busy || (!verified && cur.status !== 'on')} onClick={() => save()}>{cur.status === 'on' ? t.save : t.connect}</button>}
            <button type="button" className="rbtn" onClick={onClose}>{t.close}</button>
          </div>
        )}
      </div>
    </RModal>
  );
}
