import { useState } from 'react';
import { useLanguage } from '../../i18n/LanguageContext.jsx';
import { money, kpiSummary, initials } from '../../lib/financeUtil.js';
import SalesCard from './SalesCard.jsx';

const Eye = ({ open }) => (open
  ? <svg className="staff-eye-open" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6Z" /><circle cx="12" cy="12" r="2.5" /></svg>
  : <svg className="staff-eye-closed" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M9 6.5a10 10 0 0 1 3-.5c6 0 10 6 10 6a16 16 0 0 1-2.6 2.8M6 8a17 17 0 0 0-4 4s4 6 10 6a10 10 0 0 0 4-.8" /></svg>);

// One line per group the person works in: their role there (main teacher or support), students, lessons and what it pays.
function RoleBreakdown({ r }) {
  const { tr } = useLanguage();
  const f = tr.finance; const m = f.member; const t = m.roles;
  const mainRows = r.rows || []; const supRows = r.assistant?.rows || [];
  const line = (g, role) => {
    const rows = role === 'main' ? mainRows.filter((x) => x.groupId === g.id) : supRows.filter((x) => x.groupId === g.id);
    return {
      key: `${role}-${g.id}`, name: g.name, role, students: g.students,
      lessons: role === 'main' ? Math.max(0, ...rows.map((x) => x.lessons)) : Math.max(0, ...rows.map((x) => x.sessions)),
      amount: rows.reduce((n, x) => n + (x.amount || 0), 0),
    };
  };
  const lines = [...r.roles.main.map((g) => line(g, 'main')), ...r.roles.support.map((g) => line(g, 'support'))];
  if (!lines.length) return null;
  return (
    <div className="lk-scroll member-roles__table" data-testid="role-breakdown">
      <table className="lk-table">
        <thead><tr><th>{t.group}</th><th>{t.role}</th><th className="num">{t.studentsCol}</th><th className="num">{t.lessonsCol}</th><th className="num">{t.amountCol}</th></tr></thead>
        <tbody>
          {lines.map((x) => (
            <tr key={x.key} data-testid="role-row" data-role={x.role}>
              <td>{x.name}</td>
              <td><span className={`lk-tag${x.role === 'support' ? '' : ' lk-tag--main'}`}>{x.role === 'main' ? t.mainTag : t.supportTag}</span></td>
              <td className="num">{x.students}</td><td className="num">{x.lessons}</td><td className="num"><b>{money(x.amount, f.money)}</b></td>
            </tr>
          ))}
        </tbody>
        <tfoot><tr><td colSpan={4}>{m.total2}</td><td className="num"><b>{money(lines.reduce((n, x) => n + x.amount, 0), f.money)}</b></td></tr></tfoot>
      </table>
    </div>
  );
}

// The teacher's plan for the month: what they are due to earn if every scheduled lesson is taught, how much of it is
// already earned, and how much rests on students who have not paid yet (those lessons still earn once taught).
function MonthPlan({ plan, onStudent, hasSupport }) {
  const { tr } = useLanguage();
  const f = tr.finance; const p = f.member.plan;
  const pct = plan.kpiPlanned > 0 ? Math.min(100, Math.round((plan.kpiEarned / plan.kpiPlanned) * 100)) : 0;
  return (
    <section className="member-plan" data-testid="member-plan">
      <div className="member-plan__head"><b>{p.title}</b><small>{p.hint}</small></div>
      <div className="member-plan__stats">
        <div><small>{p.planned}</small><b data-testid="plan-total">{money(plan.totalPlanned, f.money)}</b>{plan.fixed > 0 && <small>{p.fixedPart(money(plan.fixed, f.money))}</small>}</div>
        <div><small>{p.earned}</small><b data-testid="plan-earned">{money(plan.kpiEarned, f.money)}</b></div>
        <div><small>{p.left}</small><b data-testid="plan-left">{money(plan.kpiRemaining, f.money)}</b></div>
        <div><small>{p.waitingPay}</small><b data-testid="plan-waiting" className={plan.waitingAmount > 0 ? 'lk-warn' : ''}>{money(plan.waitingAmount, f.money)}</b></div>
      </div>
      <div className="member-plan__bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${pct}%` }} /></div>
      <div className="member-plan__line">
        <span>{p.lessons(plan.lessons.held, plan.lessons.planned)}</span>
        <span className="lk-ok">{p.covered(plan.lessons.covered)}</span>
        {plan.lessons.waiting > 0 && <span className="lk-warn">{p.waiting(plan.lessons.waiting)}</span>}
      </div>
      {plan.lessons.unmarked > 0 && <small className="member-plan__note">{p.unmarked(plan.lessons.unmarked)}</small>}
      {hasSupport && <small className="member-plan__note" data-testid="plan-support-note">{p.supportNote}</small>}
      {plan.rows.length ? (
        <details className="staff-student-details member-plan__students">
          <summary><span>{p.students(plan.rows.length)}</span><Eye open /><Eye /></summary>
          <div className="lk-scroll staff-student-scroll">
            <table className="lk-table">
              <thead><tr><th>{p.student}</th><th className="num">{p.lessonsCol}</th><th>{p.paidUntil}</th><th className="num">{p.kpiCol}</th></tr></thead>
              <tbody>
                {plan.rows.map((s) => (
                  <tr key={s.student.id} data-testid="plan-student-row">
                    <td><button type="button" className="lk-link" onClick={() => onStudent?.(s.student.id)}>{s.student.name}</button>{s.group && <small>{s.group}</small>}</td>
                    <td className="num"><b>{s.lessons}</b><small>{p.taught(s.held)} · {p.toCome(s.upcoming)}</small>{s.waiting > 0 && <span className="lk-tag lk-tag--debt">{p.waiting(s.waiting)}</span>}</td>
                    <td>{s.paidUntil || <span className="lk-warn">{p.noPayment}</span>}</td>
                    <td className="num"><b>{money(s.amount, f.money)}</b>{s.waitingAmount > 0 && <small>{money(s.waitingAmount, f.money)} {p.unpaidWord}</small>}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><td>{f.member.total2}</td><td className="num">{plan.lessons.planned}</td><td /><td className="num"><b>{money(plan.kpiPlanned, f.money)}</b></td></tr></tfoot>
            </table>
          </div>
        </details>
      ) : <div className="rempty">{p.empty}</div>}
    </section>
  );
}

// One person's salary, as in the report prototype: who and how the KPI works, the fixed part / KPI / total (and what was paid),
// then the students behind the KPI. `canEdit` adds the ⋮ menu (salary/KPI settings, remove from the report).
export default function MemberCard({ data, canEdit, onKpi, onRemove, onStudent, salesCtx, onChanged, kpiCtx }) {
  const { tr } = useLanguage();
  const f = tr.finance; const m = f.member;
  const [menu, setMenu] = useState(false);
  const r = data;
  const periodWords = r.period.wholeMonth ? m.periodWords.month : m.periodWords.range;
  // The 4th column: paid, given in advance, what is left (or closed / paid ahead)
  const status = [];
  if (r.paid) status.push(<div key="paid" className="payroll-paid">{m.paid} · {money(r.paid, f.money)}</div>);
  if (r.advance) status.push(<small key="adv" className="payroll-advance">{m.advance} · {money(r.advance, f.money)}</small>);
  if (r.paid || r.advance) {
    if (r.incomplete) status.push(<small key="b">{m.kpiWaiting}</small>);
    else if (r.balance > 0) status.push(<small key="b">{m.balance(money(r.balance, f.money))}</small>);
    else if (r.balance === 0 || (r.balance < 0 && r.carryOut)) {
      status.push(<small key="b" className="payroll-closed">{r.period.wholeMonth ? m.closed : m.fullyPaid}</small>);
      if (r.carryOut) status.push(<small key="c" className="payroll-carry" data-testid="carry-out">{m.carryOut(money(r.carryOut, f.money))}</small>);
    } else status.push(<small key="b" className="payroll-overpaid" data-testid="overpaid"><b>−{money(-r.balance, f.money)}</b> · {m.overpaidNext}</small>);
  }
  const hasStatus = status.length > 0;
  return (
    <section className="staff-report-entry" data-testid="member-card" data-user-id={r.userId}>
      <section className="staff-pay-report">
        <div className="staff-pay-card">
          <div className="employee-row assigned-employee">
            <span className="rav">{initials(r.name)}</span>
            <div className="employee-name"><b>{r.name}</b><small>{r.email}</small>{r.start && <small>{f.cat.since(r.start)}</small>}</div>
            <span className="employee-role">{r.roleName || r.cat}</span>
            <span className="employee-kpi" data-testid="member-kpi-text">{r.missing ? m.noSettings2 : kpiSummary(r.kpi, f, kpiCtx)}</span>
            {canEdit && (
              <div className="item-actions">
                <button type="button" className="rbtn dots" aria-label="⋮" data-testid="member-menu" onClick={() => setMenu(!menu)}>⋮</button>
                {menu && (
                  <div className="item-menu" role="menu">
                    <button type="button" data-testid="member-kpi" onClick={() => { setMenu(false); onKpi?.(r); }}>{m.menuKpi}</button>
                    <button type="button" data-testid="member-remove" onClick={() => { setMenu(false); onRemove?.(r); }}>{m.menuRemove}</button>
                  </div>
                )}
              </div>
            )}
          </div>
          <table className="staff-pay-summary" aria-label={m.title}>
            <thead><tr><th scope="col">{m.fixed}</th><th scope="col">{m.kpiSum}</th>{r.assistant && <th scope="col">{tr.assistant.member.kpi}</th>}<th scope="col">{m.total}</th>{hasStatus && <th scope="col">{m.status}</th>}</tr></thead>
            <tbody><tr>
              <td data-testid="member-fixed">{money(r.fixed, f.money)}</td>
              <td data-testid="member-kpi-sum">{r.missing ? m.undetermined : money(r.kpiTotal, f.money)}{r.missing && <small>{m.reasonLine(m.noSettings)}</small>}{r.incomplete && !r.missing && <small>{m.someNoRate}</small>}</td>
              {r.assistant && <td data-testid="member-assistant-sum">{money(r.assistant.total, f.money)}</td>}
              <td data-testid="member-total"><b>{money(r.total, f.money)}</b></td>
              {hasStatus && <td className="payroll-status">{status}</td>}
            </tr></tbody>
          </table>
        </div>

        {r.roles && (r.roles.main.length > 0 || r.roles.support.length > 0) && (
          <div className="member-roles" data-testid="member-roles">
            {r.roles.main.length > 0 && <div><b>{m.roles.main}</b> {r.roles.main.map((g) => `${g.name} (${g.students})`).join(' · ')}</div>}
            {r.roles.support.length > 0 && <div><b>{m.roles.support}</b> {r.roles.support.map((g) => `${g.name} (${g.students})`).join(' · ')}</div>}
            {r.roles.supportNoRate && <small className="lk-warn" data-testid="roles-support-norate">{m.roles.noRate}</small>}
            {r.roles.clash.length > 0 && <small className="lk-warn" data-testid="roles-clash">{m.roles.clash(r.roles.clash.join(', '))}</small>}
            <RoleBreakdown r={r} />
          </div>
        )}

        {r.plan && r.mode === 'lesson' && <MonthPlan plan={r.plan} onStudent={onStudent} hasSupport={Boolean(r.roles && r.roles.support.length)} />}

        {r.mode === 'lesson' && (
          <details className="staff-student-details" data-testid="member-students">
            <summary><span>{m.students(r.rows.length, r.lessonsHeld, periodWords)}</span><Eye open /><Eye /></summary>
            {r.rows.length ? (
              <div className="lk-scroll staff-student-scroll">
                <table className="lk-table">
                  <thead><tr><th>{m.name}</th><th className="num">{m.held}</th><th className="num">{m.percent}</th><th className="num">{m.kpi}</th></tr></thead>
                  <tbody>
                    {r.rows.map((s) => (
                      <tr key={s.student.id} data-testid="member-student-row">
                        <td><button type="button" className="lk-link" data-testid="student-link" onClick={() => onStudent?.(s.student.id)}>{s.student.name}</button>{s.group && <small>{s.group}</small>}</td>
                        <td className="num"><b>{s.lessons}</b> {m.lessonUnit}{s.debtLessons > 0 && <div><span className="lk-tag lk-tag--debt">{m.onCredit(s.debtLessons)}</span></div>}{s.trialLessons > 0 && <div><span className="lk-tag">{m.trial(s.trialLessons)}</span></div>}</td>
                        <td className="num">{s.ruleMissing ? <span className="lk-warn">{m.noRate}</span> : s.fixedPerPackage != null ? m.perPackage(money(s.fixedPerPackage, f.money)) : <>{s.basePercent}%{s.bonusPercent ? <> <span className="lk-bonus">+{s.bonusPercent}%</span></> : null}</>}</td>
                        <td className="num"><b>{money(s.amount, f.money)}</b></td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot><tr><td>{m.total2}</td><td className="num">{r.rows.reduce((n, s) => n + s.lessons, 0)} {m.lessonUnit}</td><td /><td className="num"><b>{money(r.kpiTotal, f.money)}</b></td></tr></tfoot>
                </table>
              </div>
            ) : <div className="rempty">{m.empty}</div>}
          </details>
        )}

        {r.assistant && (
          <details className="staff-student-details" data-testid="member-assistant">
            <summary><span>{tr.assistant.summary(r.assistant.sessionsHeld, r.assistant.rows.length)}</span><Eye open /><Eye /></summary>
            {r.assistant.rows.length ? (
              <div className="lk-scroll staff-student-scroll">
                <table className="lk-table">
                  <thead><tr><th>{tr.assistant.member.name}</th><th className="num">{tr.assistant.member.sessions}</th><th className="num">{tr.assistant.member.percent}</th><th className="num">{tr.assistant.member.amount}</th></tr></thead>
                  <tbody>{r.assistant.rows.map((x) => (
                    <tr key={x.id}><td><button type="button" className="lk-link" onClick={() => onStudent?.(x.id)}>{x.name}</button><small>{x.group}</small></td><td className="num">{x.sessions}</td>
                      <td className="num">{x.ruleMissing ? m.noRate : x.percent != null ? <>{x.percent}%{x.bonusPercent ? <> <span className="lk-bonus">+{x.bonusPercent}%</span></> : null}</> : m.perPackage(money(x.fixedPerPackage, f.money))}</td><td className="num"><b>{money(x.amount, f.money)}</b></td></tr>
                  ))}</tbody>
                  <tfoot><tr><td>{tr.assistant.member.total}</td><td className="num">{r.assistant.rows.reduce((t, x) => t + x.sessions, 0)}</td><td /><td className="num"><b>{money(r.assistant.total, f.money)}</b></td></tr></tfoot>
                </table>
              </div>
            ) : <div className="rempty">{tr.assistant.member.empty}</div>}
          </details>
        )}

        {r.mode === 'creation' && r.lines.length > 0 && (
          <details className="staff-student-details">
            <summary><span>{m.payments} ({r.lines.length})</span><Eye open /><Eye /></summary>
            <div className="lk-scroll staff-student-scroll"><table className="lk-table"><tbody>{r.lines.map((l, i) => <tr key={i}><td>{l.date}</td><td>{l.student}</td><td className="num"><b>{money(l.earned, f.money)}</b></td></tr>)}</tbody></table></div>
          </details>
        )}

        {r.sales && salesCtx && <SalesCard data={r} sales={r.sales} ctx={salesCtx} manager={canEdit} onChanged={onChanged} />}
      </section>
    </section>
  );
}
