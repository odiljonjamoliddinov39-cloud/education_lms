import { useState } from 'react';
import { useLanguage } from '../../i18n/LanguageContext.jsx';
import Tag from '../Tag.jsx';
import { money, kpiSummary, initials } from '../../lib/financeUtil.js';
import { IconEye, IconEyeOff } from '../icons.jsx';
import SalesCard from './SalesCard.jsx';

// One person's salary: fixed part, KPI, total and what was paid, then the students behind the KPI.
// `canEdit` adds the menu (salary/KPI settings, remove from the report).
export default function MemberCard({ data, canEdit, onKpi, onRemove, onStudent, salesCtx, onChanged }) {
  const { tr } = useLanguage();
  const f = tr.finance;
  const m = f.member;
  const [menu, setMenu] = useState(false);
  const r = data;
  const periodWords = r.period.wholeMonth ? m.periodWords.month : m.periodWords.range;
  const status = [];
  if (r.paid) status.push(<div key="paid" className="fin-status__line">{m.paid} · {money(r.paid, f.money)}</div>);
  if (r.advance) status.push(<div key="adv" className="fin-status__line">{m.advance} · {money(r.advance, f.money)}</div>);
  if (r.paid || r.advance) {
    if (r.incomplete) status.push(<small key="b">{m.kpiWaiting}</small>);
    else if (r.balance > 0) status.push(<small key="b">{m.balance(money(r.balance, f.money))}</small>);
    else if (r.balance < 0 && r.carryOut) { status.push(<small key="b" className="fin-good">{m.closed}</small>); status.push(<small key="c" data-testid="carry-out">{m.carryOut(money(r.carryOut, f.money))}</small>); }
    else if (r.balance < 0) status.push(<small key="b" className="fin-bad" data-testid="overpaid">{m.overpaid(money(-r.balance, f.money))}</small>);
    else if (r.closed) status.push(<small key="b" className="fin-good">{m.closed}</small>);
  }
  return (
    <section className="fin-member" data-testid="member-card" data-user-id={r.userId}>
      <div className="fin-member__head">
        <span className="fin-av">{initials(r.name)}</span>
        <div className="fin-member__who">
          <b>{r.name}</b>
          <small>{r.email}</small>
          {r.start && <small>{f.cat.since(r.start)}</small>}
        </div>
        <span className="fin-member__cat">{r.cat}</span>
        <span className="fin-member__kpi">{kpiSummary(r.kpi, f)}</span>
        {canEdit && (
          <div className="fin-menu">
            <button type="button" className="btn btn--ghost btn--sm" aria-label="⋮" data-testid="member-menu" onClick={() => setMenu(!menu)}>⋮</button>
            {menu && (
              <div className="fin-menu__list" role="menu">
                <button type="button" data-testid="member-kpi" onClick={() => { setMenu(false); onKpi?.(r); }}>{m.menuKpi}</button>
                <button type="button" data-testid="member-remove" onClick={() => { setMenu(false); onRemove?.(r); }}>{m.menuRemove}</button>
              </div>
            )}
          </div>
        )}
      </div>
      <div className="fin-summary table-cards-wrap">
        <div><span>{m.fixed}</span><b data-testid="member-fixed">{money(r.fixed, f.money)}</b></div>
        <div><span>{m.kpiSum}</span><b data-testid="member-kpi-sum">{r.missing ? m.undetermined : money(r.kpiTotal, f.money)}</b>{r.missing && <small>{m.reasonLine(m.noSettings)}</small>}{r.incomplete && !r.missing && <small>{m.someNoRate}</small>}</div>
        <div><span>{m.total}</span><b data-testid="member-total">{money(r.total, f.money)}</b></div>
        {status.length > 0 && <div className="fin-status"><span>{m.status}</span>{status}</div>}
      </div>
      {r.assistant && (
        <details className="fin-details" data-testid="member-assistant">
          <summary><span>{tr.assistant.summary(r.assistant.sessionsHeld, r.assistant.rows.length)} · <b data-testid="member-assistant-sum">{money(r.assistant.total, f.money)}</b></span><IconEye className="fin-eye fin-eye--open" /><IconEyeOff className="fin-eye fin-eye--closed" /></summary>
          {r.assistant.rows.length ? (
            <div className="table-wrap" style={{ boxShadow: 'none' }}>
              <table className="table-cards">
                <thead><tr><th>{tr.assistant.member.name}</th><th>{tr.assistant.member.sessions}</th><th>{tr.assistant.member.percent}</th><th>{tr.assistant.member.amount}</th></tr></thead>
                <tbody>{r.assistant.rows.map((x) => (
                  <tr key={x.id}><td data-label={tr.assistant.member.name}><button type="button" className="fin-linkbtn" onClick={() => onStudent?.(x.id)}>{x.name}</button><small>{x.group}</small></td><td data-label={tr.assistant.member.sessions}>{x.sessions}</td>
                    <td data-label={tr.assistant.member.percent}>{x.ruleMissing ? m.noRate : x.percent != null ? `${x.percent}%${x.bonusPercent ? ` +${x.bonusPercent}%` : ''}` : m.perLesson(money(x.fixedPerLesson, f.money))}</td><td data-label={tr.assistant.member.amount}>{money(x.amount, f.money)}</td></tr>
                ))}</tbody>
                <tfoot><tr><td>{tr.assistant.member.total}</td><td>{r.assistant.rows.reduce((t, x) => t + x.sessions, 0)}</td><td /><td>{money(r.assistant.total, f.money)}</td></tr></tfoot>
              </table>
            </div>
          ) : <div className="section__note">{tr.assistant.member.empty}</div>}
        </details>
      )}
      {r.sales && salesCtx && <SalesCard data={r} sales={r.sales} ctx={salesCtx} manager={canEdit} onChanged={onChanged} />}
      {r.mode === 'lesson' && (
        <details className="fin-details" data-testid="member-students">
          <summary><span>{m.students(r.rows.length, r.lessonsHeld, periodWords)}</span><IconEye className="fin-eye fin-eye--open" /><IconEyeOff className="fin-eye fin-eye--closed" /></summary>
          {r.rows.length ? (
            <div className="table-wrap" style={{ boxShadow: 'none' }}>
              <table className="table-cards">
                <thead><tr><th>{m.name}</th><th>{m.held}</th><th>{m.percent}</th><th>{m.kpi}</th></tr></thead>
                <tbody>
                  {r.rows.map((s) => (
                    <tr key={s.student.id} data-testid="member-student-row">
                      <td className="cell--full"><button type="button" className="fin-linkbtn" data-testid="student-link" onClick={() => onStudent?.(s.student.id)}>{s.student.name}</button></td>
                      <td data-label={m.held}><b>{s.lessons}</b>{s.debtLessons > 0 && <Tag scheme="warn">{m.onCredit(s.debtLessons)}</Tag>}{s.trialLessons > 0 && <Tag scheme="neutral">{m.trial(s.trialLessons)}</Tag>}</td>
                      <td data-label={m.percent}>{s.ruleMissing ? <span className="fin-bad">{m.noRate}</span> : s.fixedPerLesson != null ? m.perLesson(money(s.fixedPerLesson, f.money)) : `${s.basePercent}%${s.bonusPercent ? ` +${s.bonusPercent}%` : ''}`}</td>
                      <td className="amt" data-label={m.kpi}><b>{money(s.amount, f.money)}</b></td>
                    </tr>
                  ))}
                </tbody>
                <tfoot><tr><td>{m.total2}</td><td>{r.rows.reduce((n, s) => n + s.lessons, 0)}</td><td /><td className="amt"><b>{money(r.kpiTotal, f.money)}</b></td></tr></tfoot>
              </table>
            </div>
          ) : <div className="section__note" style={{ padding: 12 }}>{m.empty}</div>}
        </details>
      )}
      {(r.mode === 'payment' || r.mode === 'creation') && r.lines.length > 0 && (
        <details className="fin-details">
          <summary>{m.payments} ({r.lines.length})</summary>
          <ul className="fin-lines">{r.lines.map((l, i) => <li key={i}><span>{l.date}</span><span>{l.student}</span><b>{money(l.earned, f.money)}</b></li>)}</ul>
        </details>
      )}
    </section>
  );
}
