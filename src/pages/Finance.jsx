import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, downloadFile } from '../api.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { useLiveRefresh } from '../lib/dataSync.js';
import { periodFor, periodQuery, money } from '../lib/financeUtil.js';
import { monthName } from '../lib/money.js';
import PeriodPicker from '../components/finance/PeriodPicker.jsx';
import CashModal from '../components/finance/CashModal.jsx';
import KpiModal from '../components/finance/KpiModal.jsx';
import MemberCard from '../components/finance/MemberCard.jsx';
import Tip from '../components/Tip.jsx';
import FinanceHistory from '../components/finance/FinanceHistory.jsx';
import { RecurringModal, NameModal, AccessModal, OpeningModal, StudentCardModal, ImportModal } from '../components/finance/FinanceModals.jsx';
import { SalesSettingsModal, IntegrationsModal } from '../components/finance/SalesModals.jsx';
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

  const row = (label, sub, value, cls = '', testId) => (
    <div className={`fin-row ${cls}`} data-testid={testId}><span className="fin-row__label">{label}{sub && <small>{sub}</small>}</span><span className="fin-row__val">{value}</span></div>
  );
  const itemMenu = (kind, name, rent) => (
    <div className="fin-menu">
      <button type="button" className="btn btn--ghost btn--sm" aria-label="⋮" data-testid={`menu-${kind}`} data-name={name} onClick={() => setMenu(menu?.kind === kind && menu.name === name ? null : { kind, name })}>⋮</button>
      {menu?.kind === kind && menu.name === name && (
        <div className="fin-menu__list" role="menu">
          <button type="button" data-testid="menu-edit" onClick={() => { setMenu(null); setModal({ kind: 'rename', what: kind, name }); }}>{f.menu.edit}</button>
          <button type="button" data-testid="menu-recurring" onClick={() => { setMenu(null); setModal({ kind: 'recurring', name, what: kind }); }}>{f.menu.recurring}</button>
          <button type="button" data-testid="menu-remove" onClick={() => { setMenu(null); setConfirm({ kind, name }); }}>{f.menu.remove}</button>
        </div>
      )}
    </div>
  );
  const confirmBox = (kind, name) => (confirm?.kind === kind && confirm.name === name ? (
    <div className="fin-confirm" data-testid="confirm-box">{f.menu.confirmRemove}
      <button type="button" className="btn btn--primary btn--sm" data-testid="confirm-yes" onClick={() => { const c = confirm; setConfirm(null); act(() => api(`/finance/${c.kind === 'cat' ? 'cats' : 'expense-cats'}/${encodeURIComponent(c.name)}`, { method: 'DELETE' })); }}>{f.menu.yes}</button>
      <button type="button" className="btn btn--ghost btn--sm" onClick={() => setConfirm(null)}>{f.menu.no}</button>
      <p className="section__note">{f.menu.removeNote}</p>
    </div>
  ) : null);
  const red = (v) => (v < 0 ? { color: 'var(--bad)' } : undefined);
  const res = r?.result;

  return (
    <div className="content fin-page" data-testid="finance-page">
      <div className="fin-tools">
        <PeriodPicker period={period} onChange={setPeriod} />
        <div className="fin-tools__right">
          <button type="button" className="btn btn--ghost btn--sm" data-testid="import-open" onClick={() => setModal({ kind: 'import' })}>{f.importer.button}</button>
          <button type="button" className="btn btn--ghost btn--sm" data-testid="export-xlsx" disabled={exporting} onClick={exportXlsx}><IconSheet /> {f.exportXlsx}</button>
          <button type="button" className="btn btn--ghost btn--sm" data-testid="open-connections" onClick={() => setModal({ kind: 'connections' })}>⇄ {tr.sales.connections}</button>
          <button type="button" className="btn btn--ghost btn--sm" data-testid="open-sales-settings" onClick={() => setModal({ kind: 'salesSettings' })}>{tr.sales.salesSettings}</button>
          <button type="button" className="btn btn--ghost btn--sm" data-testid="open-access" onClick={() => setModal({ kind: 'access' })}>⚿ {f.permissions(accessCount)}</button>
          <div className="fin-menu">
            <button type="button" className="btn btn--ghost btn--sm" aria-label={f.manageCash} data-testid="cash-menu" onClick={() => setCashMenu(!cashMenu)}>▣ {f.manageCash}</button>
            {cashMenu && (
              <div className="fin-menu__list fin-menu__list--right" role="menu">
                {['salary', 'expense', 'cashin', 'withdraw', 'transfer'].map((t) => <button key={t} type="button" data-testid={`cash-${t}`} onClick={() => { setCashMenu(false); setModal({ kind: 'cash', type: t }); }}>{f.types[t]}</button>)}
                <button type="button" data-testid="open-history" onClick={() => { setCashMenu(false); setView('history'); }}>◷ {f.history}</button>
              </div>
            )}
          </div>
        </div>
      </div>
      {error && <div className="login__error">{error}</div>}
      {!r && !error && <div className="section__note">{f.loading}</div>}
      {r && (
        <>
          <div className="fin-box" data-testid="revenue-box">
            <div className="fin-row fin-head"><span className="fin-row__label">{f.rev.indicator}</span><span className="fin-row__due">{f.rev.planned}</span><span className="fin-row__val">{f.rev.received}</span></div>
            <button type="button" className="fin-row fin-shade fin-click" data-testid="gross-row" onClick={() => setSplit(split === 'gross' ? null : 'gross')}><b className="fin-row__label">{f.rev.gross}</b><b className="fin-row__due" data-label={f.rev.planned} data-testid="gross-planned">{money(r.revenue.expected, unit)}</b><b className="fin-row__val" data-label={f.rev.received} data-testid="gross-received">{money(r.revenue.collected, unit)}</b></button>
            {split === 'gross' && <div className="fin-split" data-testid="gross-split">{['cash', 'card', 'terminal'].map((a) => <div key={a}><span>{f.accounts[a]}</span><b>{money(r.revenue.byAccount[a], unit)}</b></div>)}<p className="section__note">{f.rev.splitNote}</p></div>}
            <div className="fin-row"><span className="fin-row__label">{f.rev.discounts}</span><span className="fin-row__val" data-testid="discounts">{money(r.revenue.discounts, unit)}</span></div>
            <button type="button" className="fin-row fin-shade fin-click" data-testid="cash-row" onClick={() => setSplit(split === 'cash' ? null : 'cash')}><b className="fin-row__label">{f.rev.cashOnHand}</b><b className="fin-row__val" data-testid="cash-total" style={red(r.cash.total)}>{money(r.cash.total, unit)}{!r.cash.known && <small>{f.rev.openingUnknown}</small>}</b></button>
            {split === 'cash' && (
              <div className="fin-split" data-testid="cash-split">{['cash', 'card', 'terminal'].map((a) => <div key={a}><span>{f.accounts[a]}</span><b>{money(r.cash.balances[a], unit)}</b></div>)}
                <p className="section__note">{r.cash.known ? f.rev.cashNote : f.rev.cashUnknown} <button type="button" className="btn btn--ghost btn--sm" data-testid="open-opening" onClick={() => setModal({ kind: 'opening' })}>{f.rev.enterOpening}</button></p></div>
            )}
          </div>

          <div className="fin-box" data-testid="obligations-box">
            <div className="fin-row fin-head"><span className="fin-row__label">{f.obl.kind}</span><span className="fin-row__due">{f.obl.due}</span><span className="fin-row__val">{f.obl.given}</span><span className="fin-row__menu" /></div>
            <div className="fin-row"><button type="button" className="fin-caret" aria-label="toggle" data-testid="toggle-salary" onClick={() => setOpen({ ...open, salary: !open.salary })}>{open.salary ? '▾' : '▸'}</button><b className="fin-row__label">{f.obl.salaries}</b><span className="fin-row__due" data-label={f.obl.due} data-testid="salaries-calculated">{money(r.salaries.due, unit)}</span><b className="fin-row__val" data-label={f.obl.given} data-testid="salaries-given">{money(r.salaries.given, unit)}</b><span className="fin-row__menu" /></div>
            {open.salary && (
              <div className="fin-group">
                {r.salaries.cats.map((c) => (
                  <div key={c.name}>
                    <div className="fin-row" data-testid="cat-row" data-cat={c.name}>
                      <button type="button" className="fin-link fin-row__label" data-testid="cat-link" onClick={() => { setCatName(c.name); setView('category'); }}>{c.name} <span>›</span>{c.rent && <small>{f.obl.recurringTag}</small>}</button>
                      <span className="fin-row__due" data-label={f.obl.due} data-testid="cat-calculated">{money(c.due, unit)}{c.incomplete && <small>{f.obl.kpiMissing}</small>}</span>
                      <span className="fin-row__val" data-label={f.obl.given}>{money(c.given, unit)}</span>
                      <span className="fin-row__menu">{itemMenu('cat', c.name, c.rent)}</span>
                    </div>
                    {confirmBox('cat', c.name)}
                  </div>
                ))}
                <button type="button" className="fin-add" data-testid="add-category" onClick={() => setModal({ kind: 'addCat' })}>{f.obl.addCategory}</button>
              </div>
            )}
            <div className="fin-row"><button type="button" className="fin-caret" aria-label="toggle" data-testid="toggle-expenses" onClick={() => setOpen({ ...open, expenses: !open.expenses })}>{open.expenses ? '▾' : '▸'}</button><b className="fin-row__label">{f.obl.expenses}</b><span className="fin-row__due" data-label={f.obl.due} data-testid="expenses-due">{money(r.expenses.due, unit)}</span><b className="fin-row__val" data-label={f.obl.given} data-testid="expenses-given">{money(r.expenses.given, unit)}</b><span className="fin-row__menu" /></div>
            {open.expenses && (
              <div className="fin-group">
                {r.expenses.items.map((e) => (
                  <div key={e.name}>
                    <div className="fin-row" data-testid="expense-row" data-name={e.name}><span className="fin-row__label">{e.name}{e.monthly > 0 && <small data-testid="expense-usually">{f.obl.usually(money(e.monthly, unit))}</small>}</span><span className="fin-row__due" data-label={f.obl.due} data-testid="expense-due">{e.monthly > 0 ? money(e.due, unit) : ''}</span><span className="fin-row__val" data-label={f.obl.given}>{money(e.given, unit)}</span><span className="fin-row__menu">{itemMenu('expense', e.name)}</span></div>
                    {confirmBox('expense', e.name)}
                  </div>
                ))}
                <button type="button" className="fin-add" data-testid="add-expense" onClick={() => setModal({ kind: 'addExpense' })}>{f.obl.addExpense}</button>
              </div>
            )}
          </div>

          <div className="fin-box" data-testid="result-box">
            <div className="fin-row fin-head"><span className="fin-row__label">{f.result.title} · {r.period.wholeMonth ? `${monthName(r.period.month, lang)} ${r.period.month.slice(0, 4)}` : f.period.range(r.period.from, r.period.to)}{r.period.interim && <em className="fin-interim"> · {f.result.interim}</em>}</span><span className="fin-row__due">{f.result.lessons}</span><span className="fin-row__val">{f.result.amount}</span></div>
            <div className="fin-row" data-testid="row-unearned"><span className="fin-row__label">{f.result.unearned}<small>{f.result.unearnedNote(r.period.asOf)}</small></span><span className="fin-row__due" data-label={f.result.lessons}>{res.unearned.lessons.toLocaleString('en-US')}</span><span className="fin-row__val" data-label={f.result.amount}>{money(res.unearned.amount, unit)}</span></div>
            <div className="fin-row" data-testid="row-debt"><span className="fin-row__label">{f.result.debt}<small>{f.result.debtNote}</small></span><span className="fin-row__due" data-label={f.result.lessons}>{res.debt.lessons}</span><span className="fin-row__val" data-label={f.result.amount}>{money(res.debt.amount, unit)}</span></div>
            <Tip className="fin-row fin-shade" data-testid="row-profit" text={res.profit === null ? f.result.incomplete : f.result.profitTip(money(res.earnedRevenue + res.trialIncome, unit), money(res.salary, unit), money(res.expenses, unit), res.lateLessons ? f.result.lateTip(res.lateLessons, money(res.lateAmount, unit)) : '')}>
              <b className="fin-row__label">{f.result.profit}{res.incomplete && <small>{f.result.incomplete}</small>}</b><span className="fin-row__due" /><b className="fin-row__val" data-testid="profit" style={red(res.profit)}>{res.profit === null ? '—' : money(res.profit, unit)}</b></Tip>
            <div className="fin-row" data-testid="row-withdrawn"><span className="fin-row__label">{f.result.withdrawn}</span><span className="fin-row__due" /><span className="fin-row__val" data-testid="withdrawn">{money(res.withdraw, unit)}</span></div>
            <div className="fin-row fin-shade" data-testid="row-left"><b className="fin-row__label">{f.result.left}<small>{r.period.wholeMonth ? f.result.leftNote(res.carry ? money(res.carry, unit) : '') : f.result.rangeNote}</small></b><span className="fin-row__due" /><b className="fin-row__val" data-testid="left" style={red(res.left)}>{res.left === null ? '—' : money(res.left, unit)}</b></div>
          </div>
          {r.canClose && (
            <div className="fin-close" data-testid="close-month">
              {r.closed ? <span className="fin-good" data-testid="month-closed">{f.result.closedAt((r.closed.at || '').slice(0, 10), r.closed.by)}</span> : <span className="section__note">{f.result.closeHint}</span>}
              {r.closed
                ? <button type="button" className="btn btn--ghost btn--sm" data-testid="reopen-month" onClick={() => act(() => api(`/finance/months/${r.period.month}/close`, { method: 'DELETE' }))}>{f.result.reopen}</button>
                : <button type="button" className="btn btn--primary btn--sm" data-testid="close-month-btn" onClick={() => { if (window.confirm(f.result.closeConfirm)) act(() => api(`/finance/months/${r.period.month}/close`, { method: 'POST' })); }}>{f.result.closeMonth}</button>}
            </div>
          )}
          <p className="section__note">{f.result.note}</p>
        </>
      )}

      {modal?.kind === 'cash' && <CashModal type={modal.type} report={r} onClose={() => setModal(null)} onSaved={refreshAll} />}
      {modal?.kind === 'addCat' && <NameModal title={f.name.addCategory} saveLabel={f.name.add} onSubmit={(name) => api('/finance/cats', { method: 'POST', body: { name } }).then(refreshAll)} onClose={() => setModal(null)} />}
      {modal?.kind === 'addExpense' && <NameModal title={f.name.addExpense} saveLabel={f.name.add} onSubmit={(name) => api('/finance/expense-cats', { method: 'POST', body: { name } }).then(refreshAll)} onClose={() => setModal(null)} />}
      {modal?.kind === 'rename' && <NameModal title={f.name.rename} initial={modal.name} onSubmit={(name) => api(`/finance/${modal.what === 'cat' ? 'cats' : 'expense-cats'}/${encodeURIComponent(modal.name)}`, { method: 'PATCH', body: { name } }).then(refreshAll)} onClose={() => setModal(null)} />}
      {modal?.kind === 'recurring' && <RecurringModal category={modal.name} kind={modal.what} current={cfgData?.cfg?.recurring?.[modal.name]} onClose={() => setModal(null)} onSaved={refreshAll} />}
      {modal?.kind === 'access' && <AccessModal meId={user?.id} onClose={() => setModal(null)} onSaved={refreshAll} />}
      {modal?.kind === 'opening' && <OpeningModal current={cfgData?.cfg?.cashOpening} startMonth={cfgData?.cfg?.startMonth} onClose={() => setModal(null)} onSaved={refreshAll} />}
      {modal?.kind === 'connections' && <IntegrationsModal onClose={() => setModal(null)} />}
      {modal?.kind === 'salesSettings' && <SalesSettingsModal onClose={() => setModal(null)} onSaved={refreshAll} />}
      {modal?.kind === 'import' && <ImportModal onClose={() => setModal(null)} onSaved={refreshAll} />}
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
  const available = (cfgData?.users || []).filter((u) => !assigned.has(u.id));
  const afterChange = async () => { await onConfig(); await load(); };

  return (
    <div className="content fin-page" data-testid="category-page">
      <div className="fin-tools">
        <button type="button" className="btn btn--ghost btn--sm" data-testid="cat-back" onClick={onBack}>{f.cat.back}</button>
        <h2 className="fin-title">{name}</h2>
        <div className="fin-tools__right"><PeriodPicker period={period} onChange={onPeriod} /></div>
      </div>
      {!members && <div className="section__note">{f.loading}</div>}
      {members && members.length === 0 && <div className="section__note" data-testid="cat-empty">{f.cat.none}</div>}
      {members?.map((m) => (
        <MemberCard key={m.userId} data={m} canEdit onKpi={() => setKpiFor(m)} onRemove={() => setRemoveFor(m)} onStudent={setStudentId} salesCtx={salesCtx} onChanged={load} />
      ))}
      {removeFor && (
        <div className="fin-confirm" data-testid="remove-member-confirm">{f.menu.confirmRemove} <b>{removeFor.name}</b>
          <button type="button" className="btn btn--primary btn--sm" data-testid="remove-member-yes" onClick={async () => { await api(`/finance/members/${removeFor.userId}`, { method: 'DELETE' }); setRemoveFor(null); await afterChange(); }}>{f.menu.yes}</button>
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setRemoveFor(null)}>{f.menu.no}</button>
          <p className="section__note">{f.menu.removeNote}</p>
        </div>
      )}
      {available.length > 0 && (
        <section className="fin-unassigned">
          <h3>{f.cat.unassigned}</h3>
          <div className="fin-box">
            {available.map((u) => (
              <div key={u.id} className="fin-row" data-testid="unassigned-row">
                <span className="fin-row__label"><b>{u.name}</b><small>{u.email}</small></span>
                <span className="fin-row__val"><button type="button" className="btn btn--primary btn--sm" data-testid="assign-member" onClick={async () => { await api(`/finance/members/${u.id}`, { method: 'PUT', body: { cat: name } }); await afterChange(); }}>{f.cat.add}</button></span>
              </div>
            ))}
          </div>
        </section>
      )}
      <p className="section__note">{f.cat.note}</p>
      {kpiFor && cfgData && <KpiModal userId={kpiFor.userId} name={kpiFor.name} member={kpiFor} cfg={cfgData.cfg} tariffs={cfgData.tariffs} levels={cfgData.levels} onClose={() => setKpiFor(null)} onSaved={afterChange} />}
      {studentId && <StudentCardModal studentId={studentId} onClose={() => setStudentId(null)} />}
    </div>
  );
}
