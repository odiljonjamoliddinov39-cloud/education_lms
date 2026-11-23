import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../api.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { useLiveRefresh } from '../lib/dataSync.js';
import { periodFor, periodQuery } from '../lib/financeUtil.js';
import PeriodPicker from '../components/finance/PeriodPicker.jsx';
import MemberCard from '../components/finance/MemberCard.jsx';
import { StudentCardModal } from '../components/finance/FinanceModals.jsx';
import LeadsPanel from '../components/finance/LeadsPanel.jsx';
import AssistantSessions from '../components/AssistantSessions.jsx';

// "Hisobot": a person's own salary and KPI for the chosen period, with the students behind it.
export default function MyReport() {
  const { tr } = useLanguage();
  const f = tr.finance;
  const [period, setPeriod] = useState(() => periodFor('current'));
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [studentId, setStudentId] = useState(null);
  const [salesCtx, setSalesCtx] = useState(null);
  const [kpiCtx, setKpiCtx] = useState({ tariffs: [], levels: [] });
  useEffect(() => { api('/payments/tariffs').then((r) => setKpiCtx((c) => ({ ...c, tariffs: (r.items || []).map((t) => ({ id: t.id, name: t.name })) }))).catch(() => {}); }, []);
  const [mine, setMine] = useState(null);
  const loadMine = useCallback(async () => { try { setMine(await api('/assistant/mine')); } catch { setMine(null); } }, []);
  useEffect(() => { loadMine(); }, [loadMine]);
  useEffect(() => { api('/sales/context').then(setSalesCtx).catch(() => {}); }, []);
  const load = useCallback(async () => {
    try { setData(await api(`/finance/me?${periodQuery(period)}`)); setError(''); } catch (err) { setError(err instanceof ApiError ? err.message : f.errorGeneric); }
  }, [period]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  useLiveRefresh(load);
  return (
    <div className="report-wrap" data-testid="my-report">
      <div className="report-tools" style={{ justifyContent: 'flex-end' }}><PeriodPicker period={period} onChange={setPeriod} /></div>
      {error && <div className="report-error">{error}</div>}
      {data && data.member === false && (
        <div className="rbox employee-table" data-testid="my-report-none"><div className="rempty"><b>{f.member.undetermined}</b><br />{f.member.reasonLine(f.member.noSettings)}</div></div>
      )}
      {data && data.member !== false && <div className="rbox employee-table"><MemberCard data={data} canEdit={false} onStudent={setStudentId} salesCtx={salesCtx} onChanged={load} kpiCtx={kpiCtx} /></div>}
      {mine && mine.sessions.length > 0 && (
        <div className="rbox" data-testid="my-assistant"><div className="lk-card"><b>{tr.assistant.mine}</b><AssistantSessions sessions={mine.sessions} showGroup onMarked={async () => { await loadMine(); await load(); }} /></div></div>
      )}
      {salesCtx && (salesCtx.adminOnline || salesCtx.adminOffline) && (
        <div className="rbox" data-testid="my-trials"><div className="lk-card"><LeadsPanel ctx={salesCtx} admin showSeller onChanged={load} /></div></div>
      )}
      {studentId && <StudentCardModal studentId={studentId} onClose={() => setStudentId(null)} />}
    </div>
  );
}
