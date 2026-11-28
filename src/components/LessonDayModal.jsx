import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../api.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import Modal from './Modal.jsx';
import StarRating from './StarRating.jsx';
import { formatDay } from './DatePicker.jsx';

// One lesson of one day, opened from the timetable by the teacher: the group, the topic (from the linked base), who came with
// stars, and Save (the lesson was taught, so it is counted and paid). At the bottom left the lesson can be moved to another day
// or cancelled: the next free day takes its place on the calendar.
export default function LessonDayModal({ groupId, groupName, date, start = '', end = '', onClose, onChanged }) {
  const { tr, lang } = useLanguage();
  const d = tr.lessonDay;
  const [data, setData] = useState(null);
  const [att, setAtt] = useState({});
  const [stars, setStars] = useState({});
  const [topicId, setTopicId] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState('main'); // main | move | cancel
  const [next, setNext] = useState(undefined); // the next free day for a cancelled lesson: undefined = loading, null = none
  const [move, setMove] = useState({ to: '', start, end });

  const apply = useCallback((v) => {
    setData(v);
    setAtt(Object.fromEntries(v.students.map((s) => [s.id, s.present])));
    setStars(Object.fromEntries(v.students.map((s) => [s.id, s.stars || 0])));
    setTopicId(v.topicId || '');
  }, []);
  useEffect(() => {
    api(`/groups/${groupId}/lesson-day/${date}`).then(apply).catch((e) => setError(e.message));
  }, [groupId, date, apply]);

  async function run(fn) {
    setBusy(true); setError('');
    try { await fn(); await onChanged?.(); } catch (e) { setError(e instanceof ApiError ? e.message : tr.finance.errorGeneric); } finally { setBusy(false); }
  }
  const save = () => run(async () => {
    const ratings = Object.fromEntries(Object.entries(stars).filter(([, n]) => n > 0));
    const v = await api(`/groups/${groupId}/lesson-day/${date}/save`, { method: 'POST', body: { topicId: topicId || undefined, attendance: att, ratings } });
    apply(v); onClose();
  });
  const openCancel = async () => {
    setMode('cancel'); setError(''); setNext(undefined);
    try { setNext((await api(`/groups/${groupId}/lesson-day/${date}/next-free`)).next); } catch (e) { setNext(null); setError(e.message); }
  };
  const doCancel = () => run(async () => { await api(`/groups/${groupId}/lesson-day/${date}/cancel`, { method: 'POST', body: {} }); onClose(); });
  const doMove = () => run(async () => {
    await api(`/groups/${groupId}/attendance/${date}/move`, { method: 'POST', body: { to: move.to, start: move.start, end: move.end } });
    onClose();
  });

  const students = data?.students || [];
  const allMarked = students.length > 0 && students.every((s) => typeof att[s.id] === 'boolean');
  const canSave = Boolean(data?.canMark) && allMarked && !busy;
  const stateLine = !data ? '' : data.state === 'done' ? d.stateDone : data.state === 'missing' ? d.stateMissing : data.state === 'moved' ? d.stateMoved(formatDay(data.moved?.to || '', lang)) : '';

  return (
    <Modal title={groupName} onClose={onClose} wide>
      <div className="lday" data-testid="lesson-day">
        <div className="lday__meta">
          <span className="mono">{formatDay(date, lang)}{start ? ` · ${start}–${end}` : ''}</span>
          {stateLine && <span className={`lday__state lday__state--${data.state}`} data-testid="lday-state" data-state={data.state}>{stateLine}</span>}
        </div>
        {error && <div className="login__error" data-testid="lday-error">{error}</div>}
        {!data && !error && <div className="section__note">{tr.finance.loading}</div>}

        {data && mode === 'main' && (
          <>
            <label className="field lday__topic">
              <span>{d.topic}</span>
              <select data-testid="lday-topic" value={topicId} disabled={!data.canMark || busy} onChange={(e) => setTopicId(e.target.value)}>
                <option value="">{data.currentTopic ? d.currentTopic(data.currentTopic) : !data.group.hasBase ? d.noBase : data.topics.length ? d.pickTopic : d.noTopics}</option>
                {data.topics.map((t) => <option key={t.id} value={t.id}>{t.period ? `${t.period} · ` : ''}{t.topic}</option>)}
              </select>
            </label>
            {!data.canMark && <div className="section__note">{d.future}</div>}
            <div className="lday__head">
              <b>{d.students}</b>
              {data.canMark && students.length > 0 && <button type="button" className="lday__all" data-testid="lday-all" onClick={() => setAtt(Object.fromEntries(students.map((s) => [s.id, true])))}>{d.allCame}</button>}
            </div>
            {students.length === 0 && <div className="section__note">{d.noStudents}</div>}
            <div className="lday__list" data-testid="lday-students">
              {students.map((s) => (
                <div key={s.id} className="lday__row" data-testid="lday-student" data-student-id={s.id}>
                  <span className="lday__name">{s.name}</span>
                  {data.canRate && <span className="lday__stars"><StarRating value={stars[s.id] || 0} busy={!data.canMark} onRate={(n) => setStars({ ...stars, [s.id]: n })} /></span>}
                  <span className="lday__att">
                    <button type="button" className="btn btn--sm lday__btn" data-on={att[s.id] === true} data-kind="came" data-testid="lday-came" disabled={!data.canMark} onClick={() => setAtt({ ...att, [s.id]: true })}>{d.came}</button>
                    <button type="button" className="btn btn--sm lday__btn" data-on={att[s.id] === false} data-kind="absent" data-testid="lday-absent" disabled={!data.canMark} onClick={() => setAtt({ ...att, [s.id]: false })}>{d.absent}</button>
                  </span>
                </div>
              ))}
            </div>
            {data.canMark && !allMarked && students.length > 0 && <div className="section__note">{d.markEvery}</div>}
            <div className="lday__foot">
              <span className="lday__left">
                <button type="button" className="btn btn--ghost btn--sm" data-testid="lday-move" disabled={busy || data.state === 'moved'} onClick={() => { setMode('move'); setError(''); }}>{d.move}</button>
                <button type="button" className="btn btn--ghost btn--sm lday__missed" data-testid="lday-cancel" disabled={busy || data.state === 'moved'} onClick={openCancel}>{d.cancelLesson}</button>
              </span>
              <button type="button" className="btn btn--primary" data-testid="lday-save" disabled={!canSave} title={d.payNote} onClick={save}>{busy ? d.saving : d.save}</button>
            </div>
          </>
        )}

        {data && mode === 'move' && (
          <div className="lday__panel" data-testid="lday-move-panel">
            <div className="lday__panelTitle">{d.moveTitle}</div>
            <div className="section__note">{d.moveHint}</div>
            <label className="field"><span>{d.moveDay}</span><input type="date" data-testid="lday-move-date" min={data.today} value={move.to} onChange={(e) => setMove({ ...move, to: e.target.value })} /></label>
            <div className="lday__times">
              <label className="field"><span>{d.moveFrom}</span><input type="time" data-testid="lday-move-start" value={move.start} onChange={(e) => setMove({ ...move, start: e.target.value })} /></label>
              <label className="field"><span>{d.moveTo}</span><input type="time" data-testid="lday-move-end" value={move.end} onChange={(e) => setMove({ ...move, end: e.target.value })} /></label>
            </div>
            <div className="lday__foot">
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setMode('main')}>{d.back}</button>
              <button type="button" className="btn btn--primary" data-testid="lday-move-confirm" disabled={busy || !move.to} onClick={doMove}>{d.moveConfirm}</button>
            </div>
          </div>
        )}

        {data && mode === 'cancel' && (
          <div className="lday__panel" data-testid="lday-cancel-panel">
            <div>{d.cancelAsk}</div>
            {next === undefined && <div className="section__note">{tr.finance.loading}</div>}
            {next && <div className="lday__next" data-testid="lday-next">{d.cancelNext(formatDay(next.to, lang), next.start ? ` · ${next.start}–${next.end}` : '')}</div>}
            {next === null && <div className="login__error" data-testid="lday-next-none">{d.cancelNone}</div>}
            <div className="lday__foot">
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setMode('main')}>{d.cancel}</button>
              <button type="button" className="btn btn--primary lday__missedYes" data-testid="lday-cancel-confirm" disabled={busy || !next} onClick={doCancel}>{d.cancelYes}</button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
