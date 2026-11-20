import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../../api.js';
import { useLanguage } from '../../i18n/LanguageContext.jsx';
import { useLiveRefresh } from '../../lib/dataSync.js';
import { periodQuery, money } from '../../lib/financeUtil.js';
import PeriodPicker from './PeriodPicker.jsx';
import Modal from '../Modal.jsx';

// Every cash-book entry and student payment in the period, with cancelling.
export default function FinanceHistory({ period, onPeriod, onBack }) {
  const { tr } = useLanguage();
  const f = tr.finance; const h = f.hist;
  const [filter, setFilter] = useState('all');
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [ask, setAsk] = useState(null);
  const cancelled = filter === 'cancelled';
  const load = useCallback(async () => {
    try { setItems((await api(`/finance/transactions?${periodQuery(period)}&type=${cancelled ? 'all' : filter}${cancelled ? '&cancelled=1' : ''}`)).items); setError(''); }
    catch (err) { setError(err instanceof ApiError ? err.message : f.errorGeneric); }
  }, [period, filter, cancelled]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  useLiveRefresh(load);

  async function cancel() {
    const id = ask; setAsk(null);
    try { await api(`/finance/transactions/${id}/cancel`, { method: 'POST' }); await load(); } catch (err) { alert(err instanceof ApiError ? err.message : f.errorGeneric); }
  }
  const acct = (t) => (t.to ? `${f.accounts[t.from] || t.from} → ${f.accounts[t.to] || t.to}` : f.accounts[t.from] || t.from || '');

  return (
    <div className="content fin-page" data-testid="history-page">
      <div className="fin-tools">
        <button type="button" className="btn btn--ghost btn--sm" data-testid="history-back" onClick={onBack}>{h.back}</button>
        <div className="fin-tools__right">
          <PeriodPicker period={period} onChange={onPeriod} />
          <select className="fin-select" aria-label={h.all} data-testid="history-filter" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="all">{h.all}</option>
            {['salary', 'expense', 'cashin', 'withdraw', 'transfer', 'category', 'income'].map((t) => <option key={t} value={t}>{f.types[t]}</option>)}
            <option value="cancelled">{h.cancelled}</option>
          </select>
        </div>
      </div>
      {error && <div className="login__error">{error}</div>}
      <div className="table-wrap">
        <table className="table-cards" data-testid="history-table">
          <thead><tr><th>{h.time}</th><th>{h.type}</th><th>{h.who}</th><th>{h.amount}</th><th>{h.cash}</th><th>{h.actor}</th><th>{h.note}</th><th>{cancelled ? h.cancelledAt : h.actions}</th></tr></thead>
          <tbody>
            {(items || []).map((t) => (
              <tr key={t.id} data-testid="history-row" data-type={t.type}>
                <td data-label={h.time}>{t.date}<br /><small>{t.time}</small></td>
                <td data-label={h.type}>{f.types[t.type] || t.type}</td>
                <td data-label={h.who}>{t.payee}</td>
                <td className="amt" data-label={h.amount}>{money(t.amount, f.money)}</td>
                <td data-label={h.cash}>{acct(t)}</td>
                <td data-label={h.actor}>{t.actor}</td>
                <td data-label={h.note}>{t.note}{t.salaryMonth && <small style={{ display: 'block' }}>{h.salaryFor(t.salaryMonth)}</small>}{t.readonly && <small style={{ display: 'block' }}>{h.readonly}</small>}</td>
                <td data-label={cancelled ? h.cancelledAt : h.actions}>{cancelled ? (t.cancelledAt ? new Date(Date.parse(t.cancelledAt) + 5 * 3600 * 1000).toISOString().slice(0, 16).replace('T', ' ') : '') : t.readonly ? '' : <button type="button" className="btn btn--ghost btn--sm" data-testid="history-cancel" onClick={() => setAsk(t.id)}>{h.cancel}</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {items && items.length === 0 && <div className="section__note" style={{ padding: 16 }} data-testid="history-empty">{h.none}</div>}
      </div>
      <p className="section__note">{h.shown}</p>
      {ask && (
        <Modal title={h.cancel} onClose={() => setAsk(null)}>
          <div className="panel-form"><div>{h.confirm}</div>
            <div className="panel-form__actions"><button type="button" className="btn btn--ghost btn--sm" onClick={() => setAsk(null)}>{f.menu.no}</button><button type="button" className="btn btn--primary btn--sm" data-testid="history-cancel-yes" onClick={cancel}>{f.menu.yes}</button></div></div>
        </Modal>
      )}
    </div>
  );
}
