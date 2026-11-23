import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../api.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { useLiveRefresh } from '../lib/dataSync.js';
import { periodFor, periodQuery } from '../lib/financeUtil.js';
import PeriodPicker from '../components/finance/PeriodPicker.jsx';
import MemberCard from '../components/finance/MemberCard.jsx';
import { StudentCardModal } from '../components/finance/FinanceModals.jsx';

// "Hisobot": a person's own salary and KPI for the chosen period, with the students behind it.
export default function MyReport() {
  const { tr } = useLanguage();
  const f = tr.finance;
  const [period, setPeriod] = useState(() => periodFor('current'));
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [studentId, setStudentId] = useState(null);
  const load = useCallback(async () => {
    try { setData(await api(`/finance/me?${periodQuery(period)}`)); setError(''); } catch (err) { setError(err instanceof ApiError ? err.message : f.errorGeneric); }
  }, [period]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  useLiveRefresh(load);
  return (
    <div className="content fin-page" data-testid="my-report">
      <div className="fin-tools"><div className="fin-tools__right"><PeriodPicker period={period} onChange={setPeriod} /></div></div>
      {error && <div className="login__error">{error}</div>}
      {data && data.member === false && (
        <div className="fin-member" data-testid="my-report-none"><b>{f.member.undetermined}</b><div className="section__note">{f.member.reasonLine(f.member.noSettings)}</div></div>
      )}
      {data && data.member !== false && <MemberCard data={data} canEdit={false} onStudent={setStudentId} />}
      {studentId && <StudentCardModal studentId={studentId} onClose={() => setStudentId(null)} />}
    </div>
  );
}
