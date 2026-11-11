import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../api.js';
import { useApiList } from '../hooks/useApiList.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import Tag from '../components/Tag.jsx';
import Modal from '../components/Modal.jsx';
import FileManager from '../components/FileManager.jsx';
import { IconPlus, IconEdit, IconTrash } from '../components/icons.jsx';

// The "Lesson bases" tab of the Topics page: one folder per teacher and level.
export default function LessonBases({ canEdit, canBuild }) {
  const { t, tr } = useLanguage();
  const b = tr.bases;
  const { items: bases, loading, error, refresh } = useApiList('/lesson-bases');
  const { items: teachers } = useApiList('/teachers');

  const [openId, setOpenId] = useState(null);
  const [form, setForm] = useState(null); // { id?, name, level, teacherId }
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [build, setBuild] = useState(null); // null | { loading, report, error, done }
  const detailRef = useRef(null);

  useEffect(() => {
    if (openId) detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [openId]);

  // Folders grouped under their teacher.
  const byTeacher = [];
  for (const base of bases) {
    const key = base.teacherName || '';
    let group = byTeacher.find((g) => g.key === key);
    if (!group) { group = { key, items: [] }; byTeacher.push(group); }
    group.items.push(base);
  }

  async function saveForm(e) {
    e.preventDefault();
    setFormError('');
    setBusy(true);
    try {
      const body = { name: form.name, level: form.level, teacherId: form.teacherId };
      if (form.id) await api(`/lesson-bases/${form.id}`, { method: 'PATCH', body });
      else {
        const { item } = await api('/lesson-bases', { method: 'POST', body });
        setOpenId(item.id);
      }
      setForm(null);
      await refresh();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : b.errorGeneric);
    } finally {
      setBusy(false);
    }
  }

  async function removeBase(base) {
    if (!confirm(b.confirmDeleteBase(base.name))) return;
    try {
      await api(`/lesson-bases/${base.id}`, { method: 'DELETE' });
      if (openId === base.id) setOpenId(null);
      await refresh();
    } catch (err) {
      alert(err.message);
    }
  }

  async function openBuild() {
    setBuild({ loading: true });
    try {
      const res = await api('/lesson-bases/build-from-lessons?preview=1', { method: 'POST', body: {} });
      setBuild({ report: res.report, lessons: res.lessons });
    } catch (err) {
      setBuild({ error: err instanceof ApiError ? err.message : b.errorGeneric });
    }
  }

  async function runBuild() {
    setBuild((s) => ({ ...s, working: true }));
    try {
      const res = await api('/lesson-bases/build-from-lessons', { method: 'POST', body: {} });
      setBuild({ done: b.buildDone(res.report.filter((r) => r.adding).length, res.lessons) });
      await refresh();
    } catch (err) {
      setBuild({ error: err instanceof ApiError ? err.message : b.errorGeneric });
    }
  }

  const teacherOptions = teachers.map((u) => <option key={u.id} value={u.id}>{u.name}</option>);

  return (
    <>
      <div className="section__head" style={{ marginTop: 0 }}>
        <span className="section__note" style={{ flex: 1, minWidth: 220 }}>{b.intro}</span>
        {canBuild && <button className="btn btn--ghost btn--sm" data-testid="bases-build" onClick={openBuild}>{b.build}</button>}
        {canEdit && (
          <button className="btn btn--primary btn--sm" data-testid="bases-new" onClick={() => { setFormError(''); setForm({ name: '', level: '', teacherId: '' }); }}>
            <IconPlus /> {b.newBase}
          </button>
        )}
      </div>

      {form && (
        <Modal title={form.id ? b.editBase : b.newBase} onClose={() => setForm(null)}>
          <form className="panel-form" onSubmit={saveForm}>
            <div className="panel-form__grid">
              <label className="field" style={{ gridColumn: 'span 2' }}>
                <span>{b.baseName}</span>
                <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
              </label>
              <label className="field">
                <span>{b.level}</span>
                <input value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value })} placeholder={b.levelPlaceholder} required />
              </label>
              <label className="field">
                <span>{b.teacher}</span>
                <select value={form.teacherId} onChange={(e) => setForm({ ...form, teacherId: e.target.value })}>
                  <option value="">{b.noTeacher}</option>
                  {teacherOptions}
                </select>
              </label>
            </div>
            {formError && <div className="login__error">{formError}</div>}
            <div className="panel-form__actions">
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setForm(null)}>{t('common.cancel')}</button>
              <button type="submit" className="btn btn--primary btn--sm" disabled={busy}>{busy ? t('common.saving') : t('common.saveChanges')}</button>
            </div>
          </form>
        </Modal>
      )}

      {build && (
        <Modal title={b.buildTitle} onClose={() => setBuild(null)}>
          <div className="panel-form" data-testid="bases-build-dialog">
            <p className="section__note" style={{ margin: 0 }}>{b.buildHint}</p>
            {build.loading && <p className="section__note">{b.buildScanning}</p>}
            {build.error && <div className="login__error">{build.error}</div>}
            {build.done && <div className="section__note" data-testid="bases-build-done" style={{ color: 'var(--good)', fontWeight: 600 }}>{build.done}</div>}
            {build.report && build.report.length === 0 && <p className="section__note">{b.buildEmpty}</p>}
            {build.report && build.report.length > 0 && (
              <ul className="base-plan">
                {build.report.map((r, i) => (
                  <li key={i}>
                    <div><strong>{r.teacherName || b.noTeacher}</strong> <Tag scheme="accent">{r.level}</Tag></div>
                    <div className="section__note">{b.buildRow(r.lessons, r.adding)} · {b.filesCount(r.files)}</div>
                    <div className="section__note">{b.buildGroups(r.groups.join(', '))}</div>
                  </li>
                ))}
              </ul>
            )}
            {build.report && build.report.length > 0 && build.lessons === 0 && <p className="section__note">{b.buildNothingNew}</p>}
            <div className="panel-form__actions">
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setBuild(null)}>{t('common.cancel')}</button>
              {build.report && build.lessons > 0 && (
                <button type="button" className="btn btn--primary btn--sm" data-testid="bases-build-confirm" disabled={build.working} onClick={runBuild}>
                  {build.working ? t('common.saving') : b.buildConfirm}
                </button>
              )}
            </div>
          </div>
        </Modal>
      )}

      {error && <div className="login__error" style={{ marginBottom: 14 }}>{error}</div>}
      {loading ? (
        <p className="section__note">{b.loading}</p>
      ) : bases.length === 0 ? (
        <p className="section__note">{b.noBases}</p>
      ) : (
        byTeacher.map((g) => (
          <div key={g.key || 'none'} style={{ marginBottom: 18 }}>
            <div className="base-teacher">{g.key || b.noTeacher}</div>
            <div className="card-grid">
              {g.items.map((base) => (
                <div className="group-card" data-base-id={base.id} data-open={openId === base.id} key={base.id}>
                  <div className="group-card__head">
                    <div>
                      <div className="group-card__name">{base.name}</div>
                      <div className="group-card__meta" style={{ marginTop: 4, flexWrap: 'wrap' }}>
                        {b.lessonsCount(base.lessonCount)} · {b.filesCount(base.fileCount)}
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Tag scheme="accent">{base.level}</Tag>
                      {canEdit && (
                        <>
                          <button className="iconbtn" title={t('common.edit')} onClick={() => { setFormError(''); setForm({ id: base.id, name: base.name, level: base.level, teacherId: base.teacherId || '' }); }}><IconEdit /></button>
                          <button className="iconbtn" title={t('common.delete')} onClick={() => removeBase(base)}><IconTrash /></button>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="section__note">
                    {base.pinnedGroups.length ? b.pinnedTo(base.pinnedGroups.map((x) => x.name).join(', ')) : b.notPinned}
                  </div>
                  <button className="btn btn--ghost btn--sm" style={{ alignSelf: 'flex-start' }} onClick={() => setOpenId(openId === base.id ? null : base.id)}>
                    {openId === base.id ? b.close : b.open}
                  </button>
                </div>
              ))}
            </div>
          </div>
        ))
      )}

      {openId && bases.some((x) => x.id === openId) && (
        <div ref={detailRef}>
          <BaseDetail baseId={openId} canEdit={canEdit} onChanged={refresh} />
        </div>
      )}
    </>
  );
}

function BaseDetail({ baseId, canEdit, onChanged }) {
  const { t, tr } = useLanguage();
  const b = tr.bases;
  const [data, setData] = useState(null);
  const [expanded, setExpanded] = useState(() => new Set());
  const [form, setForm] = useState(null); // { id?, period, topic }
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      setData(await api(`/lesson-bases/${baseId}`));
    } catch (err) {
      setData({ error: err.message });
    }
  }
  useEffect(() => { setData(null); load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [baseId]);
  async function reload() { await load(); await onChanged(); }

  async function save(e) {
    e.preventDefault();
    setFormError('');
    setBusy(true);
    try {
      const body = { period: form.period, topic: form.topic };
      if (form.id) await api(`/base-lessons/${form.id}`, { method: 'PATCH', body });
      else await api(`/lesson-bases/${baseId}/lessons`, { method: 'POST', body });
      setForm(null);
      await reload();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : b.errorGeneric);
    } finally {
      setBusy(false);
    }
  }

  async function remove(l) {
    if (!confirm(b.confirmDeleteLesson(l.topic))) return;
    try {
      await api(`/base-lessons/${l.id}`, { method: 'DELETE' });
      await reload();
    } catch (err) {
      alert(err.message);
    }
  }

  const toggle = (id) => setExpanded((prev) => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });

  if (!data) return <p className="section__note">{b.loading}</p>;
  if (data.error) return <div className="login__error">{data.error}</div>;
  return (
    <div className="row-detail" data-testid="base-detail">
      <div className="row-detail__head" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <span style={{ flex: 1, minWidth: 160 }}>{data.item.name}</span>
        {canEdit && (
          <button className="btn btn--primary btn--sm" data-testid="base-add-lesson" onClick={() => { setFormError(''); setForm({ period: '', topic: '' }); }}>
            <IconPlus /> {b.addLesson}
          </button>
        )}
      </div>

      {form && (
        <Modal title={form.id ? b.editLesson : b.addLesson} onClose={() => setForm(null)}>
          <form className="panel-form" onSubmit={save}>
            <div className="panel-form__grid">
              <label className="field">
                <span>{b.period}</span>
                <input value={form.period} onChange={(e) => setForm({ ...form, period: e.target.value })} placeholder={b.periodPlaceholder} />
              </label>
              <label className="field" style={{ gridColumn: 'span 2' }}>
                <span>{b.topic}</span>
                <input value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })} required />
              </label>
            </div>
            {formError && <div className="login__error">{formError}</div>}
            <div className="panel-form__actions">
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setForm(null)}>{t('common.cancel')}</button>
              <button type="submit" className="btn btn--primary btn--sm" disabled={busy}>{busy ? t('common.saving') : t('common.saveChanges')}</button>
            </div>
          </form>
        </Modal>
      )}

      {data.lessons.length === 0 ? (
        <p className="section__note" style={{ padding: 18, margin: 0 }}>{b.emptyBase}</p>
      ) : (
        <div style={{ padding: '4px 18px 14px' }}>
          {data.lessons.map((l, i) => (
            <div className="base-lesson" key={l.id} data-base-lesson-id={l.id}>
              <div className="base-lesson__row">
                <span className="date base-lesson__no">{i + 1}</span>
                <button className="link-btn base-lesson__topic" onClick={() => toggle(l.id)}>{l.topic}</button>
                {l.period && <span className="section__note">{l.period}</span>}
                <button className="link-btn" onClick={() => toggle(l.id)}>{tr.files.count((l.materials || []).length)}</button>
                {canEdit && (
                  <div className="row-actions">
                    <button className="iconbtn" title={t('common.edit')} onClick={() => { setFormError(''); setForm({ id: l.id, period: l.period || '', topic: l.topic }); }}><IconEdit /></button>
                    <button className="iconbtn" title={t('common.delete')} onClick={() => remove(l)}><IconTrash /></button>
                  </div>
                )}
              </div>
              {expanded.has(l.id) && (
                <div className="base-lesson__files">
                  <FileManager basePath="base-lessons" recordId={l.id} fieldName="materials" files={l.materials || []} label={b.materials} canEdit={canEdit} allowLink onChange={reload} />
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
