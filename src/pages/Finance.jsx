import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, downloadFile } from '../api.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { useLiveRefresh } from '../lib/dataSync.js';
import { periodFor, periodQuery, money, initials } from '../lib/financeUtil.js';
import { monthName } from '../lib/money.js';
import PeriodPicker from '../components/finance/PeriodPicker.jsx';
import CashModal from '../components/finance/CashModal.jsx';
import KpiModal from '../components/finance/KpiModal.jsx';
import MemberCard from '../components/finance/MemberCard.jsx';
import Tip from '../components/Tip.jsx';
import FinanceHistory from '../components/finance/FinanceHistory.jsx';
import DailyIncome from '../components/finance/DailyIncome.jsx';
import { RecurringModal, NameModal, AccessModal, OpeningModal, StudentCardModal, ImportModal } from '../components/finance/FinanceModals.jsx';
import { IntegrationsModal } from '../components/finance/SalesModals.jsx';
import { IconSheet } from '../components/icons.jsx';

// The general report ("Umumiy hisobot"): money in, salaries and expenses, the result, and the cash.
export default function Finance() {
  const { tr, lang } = useLanguage();
  const { user } = useAuth();
  const f = tr.finance;
  const [period, setPeriod] = useState(() => periodFor('current'));
  const [view, setView] = useState('report'); // report | history | category
  const [catName, setCatName] = useState('');
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  const [cfgData, setCfgData] = useState(null);
  const [accessCount, setAccessCount] = useState(0);
  const [modal, setModal] = useState(null);
  const [open, setOpen] = useState({ salary: true, expenses: true });
  const [split, setSplit] = useState(null);
  const [menu, setMenu] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [cashMenu, setCashMenu] = useState(false);
  const [exporting, setExporting] = useState(false);

  const load = useCallback(async () => {
    try { setReport(await api(`/finance/report?${periodQuery(period)}`)); setError(''); }
    catch (err) { setError(err instanceof ApiError ? err.message : f.errorGeneric); }
  }, [period]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  useLiveRefresh(load);
  const loadConfig = useCallback(async () => { try { setCfgData(await api('/finance/config')); } catch { /* shown by the report call */ } }, []);
  const loadAccess = useCallback(async () => {
    try { const d = await api('/finance/people-access'); setAccessCount(d.users.filter((u) => u.viaRole || d.reportAccess.includes(u.id)).length); } catch { /* optional */ }
  }, []);
  useEffect(() => { loadConfig(); loadAccess(); }, [loadConfig, loadAccess]);
  const refreshAll = async () => { await Promise.all([load(), loadConfig(), loadAccess()]); };

  async function exportXlsx() {
    setExporting(true);
    try { await downloadFile(`/finance/report/export?${periodQuery(period)}`, 'hisobot.xlsx'); } catch (err) { alert(err.message); } finally { setExporting(false); }
  }
  const act = async (fn) => { try { await fn(); await refreshAll(); } catch (err) { alert(err instanceof ApiError ? err.message : f.errorGeneric); } };
  const r = report;
  const unit = f.money;

  if (view === 'history') return <FinanceHistory period={period} onPeriod={setPeriod} onBack={() => setView('report')} />;
  if (view === 'category') {
    return <CategoryView name={catName} period={period} onPeriod={setPeriod} onBack={() => { setView('report'); refreshAll(); }} cfgData={cfgData} onConfig={refreshAll} />;
  }

  const itemMenu = (kind, name) => (
    <div className="item-actions">
      <button type="button" className="rbtn dots" aria-label={f.menu.edit} data-testid={`menu-${kind}`} data-name={name} onClick={() => setMenu(menu?.kind === kind && menu.name === name ? null : { kind, name })}>⋮</button>
      {menu?.kind === kind && menu.name === name && (
        <div className="item-menu" role="menu">
          <button type="button" data-testid="menu-edit" onClick={() => { setMenu(null); setModal({ kind: 'rename', what: kind, name }); }}>{f.menu.edit}</button>
          <button type="button" data-testid="menu-recurring" onClick={() => { setMenu(null); setModal({ kind: 'recurring', name, what: kind }); }}>{f.menu.recurring}</button>
          <button type="button" data-testid="menu-remove" onClick={() => { setMenu(null); setConfirm({ kind, name }); }}>{f.menu.remove}</button>
        </div>
      )}
    </div>
  );
  const confirmBox = (kind, name) => (confirm?.kind === kind && confirm.name === name ? (
    <div className="rconfirm" data-testid="confirm-box"><span>{f.menu.confirmRemove}</span>
      <button type="button" className="rbtn rprimary" data-testid="confirm-yes" onClick={() => { const c = confirm; setConfirm(null); act(() => api(`/finance/${c.kind === 'cat' ? 'cats' : 'expense-cats'}/${encodeURIComponent(c.name)}`, { method: 'DELETE' })); }}>{f.menu.yes}</button>
      <button type="button" className="rbtn" onClick={() => setConfirm(null)}>{f.menu.no}</button>
      <p className="rmuted">{f.menu.removeNote}</p>
    </div>
  ) : null);
  const red = (v) => (v < 0 ? { color: 'var(--bad)' } : undefined);
  const res = r?.result;
  const cashMenuItems = ['salary', 'expense', 'withdraw', 'transfer'];

  return (
    <div className="report-wrap" data-testid="finance-page">
      <div className="report-inner">
        <div className="report-tools">
          <button type="button" className="rbtn lk-int-btn" data-testid="open-connections" onClick={() => setModal({ kind: 'connections' })}>⇄ &nbsp;{tr.sales.connections}</button>
          <PeriodPicker period={period} onChange={setPeriod} />
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ position: 'relative' }}>
              <button type="button" className="rbtn" aria-label={f.manageCash} data-testid="cash-menu" onClick={() => setCashMenu(!cashMenu)}>▣ &nbsp; {f.manageCash}</button>
              {cashMenu && (
                <div className="rmenu" id="cashMenu" role="menu">
                  {cashMenuItems.map((t) => <button key={t} type="button" data-testid={`cash-${t}`} onClick={() => { setCashMenu(false); setModal({ kind: 'cash', type: t }); }}>{f.types[t]}</button>)}
                  <button type="button" data-testid="open-history" onClick={() => { setCashMenu(false); setView('history'); }}>◷ &nbsp; {f.history}</button>
                </div>
              )}
            </div>
          </div>
        </div>
        {error && <div className="report-error">{error}</div>}
        {!r && !error && <p className="rmuted">{f.loading}</p>}
        {r && (
          <>
            <div className="rbox report-table revenue-table" data-testid="revenue-box">
              <div className="rrow table-head"><span className="label">{f.rev.indicator}</span><span className="due">{f.rev.planned}</span><span className="paid">{f.rev.received}</span></div>
              <button type="button" className="rrow rshade gross-trigger" data-testid="gross-row" aria-haspopup="dialog" onClick={() => setSplit(split === 'gross' ? null : 'gross')}><strong className="label">{f.rev.gross}</strong><strong className="due" data-testid="gross-planned">{money(r.revenue.expected, unit)}</strong><strong className="paid" data-testid="gross-received">{money(r.revenue.collected, unit)}</strong></button>
              {split === 'gross' && (
                <div className="gross-detail" data-testid="gross-split">
                  <div className="gross-detail__grid">{['cash', 'card', 'terminal'].map((a) => <div key={a} className="rinput gross-field"><span>{f.accounts[a]}</span><b>{money(r.revenue.byAccount[a], unit)}</b></div>)}</div>
                  <p className="rmuted">{f.rev.splitNote}</p>
                </div>
              )}
              <div className="rrow"><span className="label">{f.rev.discounts}</span><span className="paid" data-testid="discounts">{money(r.revenue.discounts, unit)}</span></div>
              <button type="button" className="rrow rshade gross-trigger" data-testid="cash-row" aria-haspopup="dialog" onClick={() => setSplit(split === 'cash' ? null : 'cash')}><strong className="label">{f.rev.cashOnHand}</strong><strong className="paid" data-testid="cash-total" style={red(r.cash.total)}>{money(r.cash.total, unit)}{!r.cash.known && <small style={{ display: 'block' }}>{f.rev.openingUnknown}</small>}</strong></button>
              {split === 'cash' && (
                <div className="gross-detail" data-testid="cash-split">
                  <div className="gross-detail__grid">{['cash', 'card', 'terminal'].map((a) => <div key={a} className="rinput gross-field"><span>{f.accounts[a]}</span><b>{money(r.cash.balances[a], unit)}</b></div>)}</div>
                  <p className="rmuted">{r.cash.known ? f.rev.cashNote : f.rev.cashUnknown} <button type="button" className="rbtn" data-testid="open-opening" onClick={() => setModal({ kind: 'opening' })}>{f.rev.enterOpening}</button></p>
                </div>
              )}
            </div>

            <DailyIncome days={r.revenue.daily} unit={unit} />

            <div className="rbox report-table obligations" data-testid="obligations-box">
              <div className="rrow table-head"><span className="label">{f.obl.kind}</span><span className="due">{f.obl.due}</span><span className="paid">{f.obl.given}</span><span className="action-space" /></div>
              <div className="rrow"><button type="button" className="radd" aria-label="toggle" data-testid="toggle-salary" onClick={() => setOpen({ ...open, salary: !open.salary })}>{open.salary ? '▾' : '▸'}</button><strong className="label">{f.obl.salaries}</strong><span className="due" data-testid="salaries-calculated">{money(r.salaries.due, unit)}</span><strong className="paid" data-testid="salaries-given">{money(r.salaries.given, unit)}</strong><span className="action-space" /></div>
              {open.salary && (
                <div className="rgroup">
                  {r.salaries.cats.map((c) => (
                    <div key={c.name}>
                      <div className="rrow" data-testid="cat-row" data-cat={c.name}>
                        <button type="button" className="category-link label" data-testid="cat-link" onClick={() => { setCatName(c.name); setView('category'); }}>{c.name} <span>›</span>{c.rent && <small>{f.obl.recurringTag}</small>}</button>
                        <span className="due" data-testid="cat-calculated">{money(c.due, unit)}{c.incomplete && <small>{f.obl.kpiMissing}</small>}</span>
                        <span className="paid">{money(c.given, unit)}</span>
                        {itemMenu('cat', c.name)}
                      </div>
                      {confirmBox('cat', c.name)}
                    </div>
                  ))}
                  <button type="button" className="radd" data-testid="add-category" onClick={() => setModal({ kind: 'addCat' })}>{f.obl.addCategory}</button>
                </div>
              )}
              <div className="rrow"><button type="button" className="radd" aria-label="toggle" data-testid="toggle-expenses" onClick={() => setOpen({ ...open, expenses: !open.expenses })}>{open.expenses ? '▾' : '▸'}</button><strong className="label">{f.obl.expenses}</strong><span className="due" data-testid="expenses-due">{money(r.expenses.due, unit)}</span><strong className="paid" data-testid="expenses-given">{money(r.expenses.given, unit)}</strong><span className="action-space" /></div>
              {open.expenses && (
                <div className="rgroup">
                  {r.expenses.items.map((e) => (
                    <div key={e.name}>
                      <div className="rrow" data-testid="expense-row" data-name={e.name}><span className="label">{e.name}{e.monthly > 0 && <small className="lk-sub" data-testid="expense-usually">{f.obl.usually(money(e.monthly, unit))}</small>}</span><span className="due" data-testid="expense-due">{e.monthly > 0 ? money(e.due, unit) : ''}</span><span className="paid">{money(e.given, unit)}</span>{itemMenu('expense', e.name)}</div>
                      {confirmBox('expense', e.name)}
                    </div>
                  ))}
                  <button type="button" className="radd" data-testid="add-expense" onClick={() => setModal({ kind: 'addExpense' })}>{f.obl.addExpense}</button>
                </div>
              )}
            </div>

            <div className="lk-box" data-testid="result-box">
              <div className="lk-row lk-head"><span className="lk-label">{f.result.title} · {r.period.wholeMonth ? `${monthName(r.period.month, lang)} ${r.period.month.slice(0, 4)}` : f.period.range(r.period.from, r.period.to)}{r.period.interim && <> · <span className="lk-interim">{f.result.interim}</span></>}</span><span className="lk-count">{f.result.lessons}</span><span className="lk-sum">{f.result.amount}</span></div>
              <div className="lk-row" data-testid="row-unearned"><span className="lk-label">{f.result.unearned}<small>{f.result.unearnedNote(r.period.asOf)}</small></span><span className="lk-count">{res.unearned.lessons.toLocaleString('en-US')} {f.result.unit}</span><span className="lk-sum">{money(res.unearned.amount, unit)}</span></div>
              <div className="lk-row" data-testid="row-debt"><span className="lk-label">{f.result.debt}<small>{f.result.debtNote}</small></span><span className="lk-count">{res.debt.lessons} {f.result.unit}</span><span className="lk-sum">{money(res.debt.amount, unit)}</span></div>
              <Tip className="lk-row lk-total" data-testid="row-profit" text={res.profit === null ? f.result.incomplete : f.result.profitTip(money(res.earnedRevenue + res.trialIncome, unit), money(res.salary, unit), money(res.expenses, unit), res.lateLessons ? f.result.lateTip(res.lateLessons, money(res.lateAmount, unit)) : '')}>
                <span className="lk-label"><b>{f.result.profit}</b>{res.incomplete && <small>{f.result.incomplete}</small>}<span className="lk-tip-mark" aria-hidden="true">ⓘ</span></span><span className="lk-count" /><span className="lk-sum"><b data-testid="profit" style={red(res.profit)}>{res.profit === null ? '—' : money(res.profit, unit)}</b></span></Tip>
              <div className="lk-row" data-testid="row-withdrawn"><span className="lk-label">{f.result.withdrawn}</span><span className="lk-count" /><span className="lk-sum" data-testid="withdrawn">{money(res.withdraw, unit)}</span></div>
              <div className="lk-row lk-total" data-testid="row-left"><span className="lk-label"><b>{f.result.left}</b><small>{r.period.wholeMonth ? f.result.leftNote(res.carry ? money(res.carry, unit) : '') : f.result.rangeNote}</small></span><span className="lk-count" /><span className="lk-sum"><b data-testid="left" style={red(res.left)}>{res.left === null ? '—' : money(res.left, unit)}</b></span></div>
            </div>
            {r.canClose && (
              <div className="rconfirm" data-testid="close-month">
                {r.closed ? <span className="lk-ok" data-testid="month-closed">{f.result.closedAt((r.closed.at || '').slice(0, 10), r.closed.by)}</span> : <span className="rmuted">{f.result.closeHint}</span>}
                {r.closed
                  ? <button type="button" className="rbtn" data-testid="reopen-month" onClick={() => act(() => api(`/finance/months/${r.period.month}/close`, { method: 'DELETE' }))}>{f.result.reopen}</button>
                  : <button type="button" className="rbtn rprimary" data-testid="close-month-btn" onClick={() => { if (window.confirm(f.result.closeConfirm)) act(() => api(`/finance/months/${r.period.month}/close`, { method: 'POST' })); }}>{f.result.closeMonth}</button>}
              </div>
            )}
            <p className="rnote">{f.result.note}</p>
          </>
        )}
      </div>

      {modal?.kind === 'cash' && <CashModal type={modal.type} report={r} onClose={() => setModal(null)} onSaved={refreshAll} />}
      {modal?.kind === 'addCat' && <NameModal title={f.name.addCategory} saveLabel={f.name.add} placeholder={f.name.catPh} onSubmit={(name) => api('/finance/cats', { method: 'POST', body: { name } }).then(refreshAll)} onClose={() => setModal(null)} />}
      {modal?.kind === 'addExpense' && <NameModal title={f.name.addExpense} saveLabel={f.name.add} placeholder={f.name.expensePh} onSubmit={(name) => api('/finance/expense-cats', { method: 'POST', body: { name } }).then(refreshAll)} onClose={() => setModal(null)} />}
      {modal?.kind === 'rename' && <NameModal title={f.name.rename} initial={modal.name} onSubmit={(name) => api(`/finance/${modal.what === 'cat' ? 'cats' : 'expense-cats'}/${encodeURIComponent(modal.name)}`, { method: 'PATCH', body: { name } }).then(refreshAll)} onClose={() => setModal(null)} />}
      {modal?.kind === 'recurring' && <RecurringModal category={modal.name} kind={modal.what} current={cfgData?.cfg?.recurring?.[modal.name]} onClose={() => setModal(null)} onSaved={refreshAll} />}
      {modal?.kind === 'opening' && <OpeningModal current={cfgData?.cfg?.cashOpening} startMonth={cfgData?.cfg?.startMonth} onClose={() => setModal(null)} onSaved={refreshAll} />}
      {modal?.kind === 'connections' && <IntegrationsModal onClose={() => setModal(null)} />}
    </div>
  );
}

// ---- one category: its people with their salary details, and the accounts that are not in the report yet
function CategoryView({ name, period, onPeriod, onBack, cfgData, onConfig }) {
  const { tr } = useLanguage();
  const f = tr.finance;
  const [members, setMembers] = useState(null);
  const [kpiFor, setKpiFor] = useState(null);
  const [studentId, setStudentId] = useState(null);
  const [removeFor, setRemoveFor] = useState(null);
  const [salesCtx, setSalesCtx] = useState(null);
  useEffect(() => { api('/sales/context').then(setSalesCtx).catch(() => {}); }, []);
  const ids = Object.entries(cfgData?.cfg?.assignments || {}).filter(([, c]) => c === name).map(([id]) => id);
  const key = ids.join(',');
  const load = useCallback(async () => {
    if (!cfgData) return;
    const list = await Promise.all(ids.map((id) => api(`/finance/member/${id}?${periodQuery(period)}`)));
    setMembers(list);
  }, [key, period, cfgData]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  useLiveRefresh(load);
  const assigned = new Set(Object.keys(cfgData?.cfg?.assignments || {}));
  const catOf = cfgData?.cfg?.assignments || {};
  const available = (cfgData?.users || []).filter((u) => catOf[u.id] !== name);
  const afterChange = async () => { await onConfig(); await load(); };
  const kpiCtx = { tariffs: cfgData?.tariffs || [], levels: cfgData?.levels || [] };

  return (
    <div className="report-wrap" data-testid="category-page">
      <div className="category-heading">
        <button type="button" className="rbtn" data-testid="cat-back" onClick={onBack}>{f.cat.back}</button>
        <h2>{name}</h2>
      </div>
      {!members && <p className="rmuted">{f.loading}</p>}
      {members && members.length === 0 && <div className="rbox employee-table"><div className="rempty" data-testid="cat-empty">{f.cat.none}</div></div>}
      {members && members.length > 0 && (
        <div className="rbox employee-table">
          {members.map((m) => (
            <MemberCard key={m.userId} data={m} canEdit onKpi={() => setKpiFor(m)} onRemove={() => setRemoveFor(m)} onStudent={setStudentId} salesCtx={salesCtx} onChanged={load} kpiCtx={kpiCtx} />
          ))}
        </div>
      )}
      {removeFor && (
        <div className="rconfirm" data-testid="remove-member-confirm"><span>{f.menu.confirmRemove} <b>{removeFor.name}</b></span>
          <button type="button" className="rbtn rprimary" data-testid="remove-member-yes" onClick={async () => { await api(`/finance/members/${removeFor.userId}`, { method: 'DELETE' }); setRemoveFor(null); await afterChange(); }}>{f.menu.yes}</button>
          <button type="button" className="rbtn" onClick={() => setRemoveFor(null)}>{f.menu.no}</button>
          <p className="rmuted">{f.menu.removeNote}</p>
        </div>
      )}
      {available.length > 0 && (
        <details className="unassigned lk-add-staff" data-testid="unassigned">
          <summary><h3>{f.cat.addStaff}</h3><span className="rmuted">{f.cat.staffCount(available.length)}</span></summary>
          <p className="rmuted">{f.cat.addStaffNote}</p>
          <div className="rbox employee-table">
            {available.map((u) => (
              <div key={u.id} className="employee-row" data-testid="unassigned-row">
                <span className="rav">{initials(u.name)}</span>
                <div className="employee-name"><b>{u.name}</b><small>{u.email}</small></div>
                <span className="employee-role">{u.role}</span>
                <span className="employee-kpi" />
                <button type="button" className="rbtn" data-testid="assign-member" onClick={async () => { await api(`/finance/members/${u.id}`, { method: 'PUT', body: { cat: name } }); await afterChange(); }}>{catOf[u.id] ? <>{f.cat.assign} <small className="rmuted">{f.cat.now(catOf[u.id])}</small></> : f.cat.add}</button>
              </div>
            ))}
          </div>
        </details>
      )}
      <p className="rnote">{f.cat.note}</p>
      {kpiFor && cfgData && <KpiModal userId={kpiFor.userId} name={kpiFor.name} cfg={cfgData.cfg} tariffs={cfgData.tariffs} levels={cfgData.levels} onClose={() => setKpiFor(null)} onSaved={afterChange} />}
      {studentId && <StudentCardModal studentId={studentId} onClose={() => setStudentId(null)} />}
    </div>
  );
}
