import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, downloadFile } from '../../api.js';
import { useLanguage } from '../../i18n/LanguageContext.jsx';
import { ImportModal } from './FinanceModals.jsx';
import { periodFor, periodQuery } from '../../lib/financeUtil.js';

// On "Team & Roles", as in the report prototype: who sees the general report, who confirms the trials, who sees the operators'
// conversion numbers. Only the people who see the general report get these boxes. Every tick is saved at once.
export default function ReportSettingsBoxes() {
  const { tr } = useLanguage();
  const s = tr.sales.team;
  const [allowed, setAllowed] = useState(false);
  const [access, setAccess] = useState(null); // {reportAccess, users}
  const [ctx, setCtx] = useState(null);
  const [error, setError] = useState('');
  const [importing, setImporting] = useState(false);
  const load = useCallback(async () => {
    try {
      const a = await api('/finance/access');
      setAllowed(Boolean(a.general));
      if (!a.general) return;
      const [acc, c] = await Promise.all([api('/finance/people-access'), api('/sales/context')]);
      setAccess(acc); setCtx(c);
    } catch { /* not shown to people without the report */ }
  }, []);
  useEffect(() => { load(); }, [load]);
  if (!allowed || !access || !ctx) return null;

  async function run(fn) { setError(''); try { await fn(); await load(); } catch (e) { setError(e instanceof ApiError ? e.message : tr.finance.errorGeneric); } }
  const toggleAccess = (id, on) => {
    const next = on ? [...new Set([...access.reportAccess, id])] : access.reportAccess.filter((x) => x !== id);
    if (!next.length) { setError(tr.finance.access.minOne); return; }
    return run(() => api('/finance/people-access', { method: 'PUT', body: { ids: next } }));
  };
  const toggleViewer = (id, on) => run(() => api('/sales/viewers', { method: 'PUT', body: { ids: on ? [...new Set([...ctx.viewers, id])] : ctx.viewers.filter((x) => x !== id) } }));
  const setAdmin = (kind, id) => run(() => api('/sales/trial-admins', { method: 'PUT', body: { ...ctx.trialAdmins, [kind]: id || null } }));
  const admins = ctx.users.filter((u) => u.role === 'administrator' || u.role === 'admin' || u.role === 'sales_manager');
  const exportXlsx = async () => { try { await downloadFile(`/finance/report/export?${periodQuery(periodFor('current'))}`, 'hisobot.xlsx'); } catch (e) { setError(e.message); } };

  return (
    <div className="report-wrap" data-testid="report-settings" style={{ paddingBottom: 0 }}>
      <div className="rbox lk-team-admins lk-conv" data-testid="access-box">
        <div><b>{s.accessTitle}</b><small>{s.accessHint}</small></div>
        <div className="lk-conv-list">
          {access.users.map((u) => <label key={u.id} className="lk-chk"><input type="checkbox" data-testid="access-check" data-user-id={u.id} checked={access.reportAccess.includes(u.id)} onChange={(e) => toggleAccess(u.id, e.target.checked)} /> {u.name}</label>)}
        </div>
      </div>
      <div className="rbox lk-team-admins" data-testid="trial-box">
        <div><b>{s.trialTitle}</b><small>{s.trialHint}</small></div>
        {['offline', 'online'].map((kind) => (
          <label key={kind}>{s[kind]} <select className="rinput" data-testid={`trial-admin-${kind}`} value={ctx.trialAdmins[kind] || ''} onChange={(e) => setAdmin(kind, e.target.value)}>
            <option value="">{s.none}</option>{admins.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
        ))}
      </div>
      <div className="rbox lk-team-admins lk-conv" data-testid="viewers-box">
        <div><b>{s.viewersTitle}</b><small>{s.viewersHint}</small></div>
        <div className="lk-conv-list">
          {ctx.users.map((u) => <label key={u.id} className="lk-chk"><input type="checkbox" data-testid="viewer-check" data-user-id={u.id} checked={ctx.viewers.includes(u.id)} onChange={(e) => toggleViewer(u.id, e.target.checked)} /> {u.name}</label>)}
        </div>
      </div>
      <div className="rbox lk-team-admins" data-testid="tools-box">
        <div><b>{s.toolsTitle}</b><small>{s.toolsHint}</small></div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button type="button" className="rbtn" data-testid="export-xlsx" onClick={exportXlsx}>{tr.finance.exportXlsx}</button>
          <button type="button" className="rbtn" data-testid="import-open" onClick={() => setImporting(true)}>{tr.finance.importer.button}</button>
        </div>
      </div>
      {error && <p className="report-error" data-testid="report-settings-error">{error}</p>}
      {importing && <ImportModal onClose={() => setImporting(false)} onSaved={load} />}
    </div>
  );
}
