import { useState } from 'react';
import { api } from '../api.js';
import { getInitData, openTelegramLink } from '../telegram.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';

// The Mini App's default entry point for anyone without a saved session:
// pick Online or Offline, then either
//  - Online: new-or-existing -> name -> pick a live online group -> get a
//    one-time join link (no payment gate — see server/telegram/routes.js)
//  - Offline: pick a group -> type full name -> matched to an existing
//    student in that group, or a new one is created
// "Already have an account?" drops back to the plain email/password form
// for anyone who'd rather not re-register.
export default function Register({ onSuccess, onUseLogin }) {
  const { t, tr } = useLanguage();
  const r = tr.register;

  const [mode, setMode] = useState(null); // 'online' | 'offline'
  const [step, setStep] = useState('choice');
  const [isNew, setIsNew] = useState(null);
  const [name, setName] = useState('');
  const [groupItems, setGroupItems] = useState([]);
  const [groupId, setGroupId] = useState('');
  const [loadingGroups, setLoadingGroups] = useState(false);
  const [groupsFailed, setGroupsFailed] = useState(false);
  const [lastMode, setLastMode] = useState('offline');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  async function loadGroups(m) {
    setLoadingGroups(true);
    setGroupsFailed(false);
    setLastMode(m);
    setError('');
    try {
      const res = await api(`/telegram/register/groups?mode=${m}${m === 'online' && isNew === true ? '&new=1' : ''}`);
      if (!Array.isArray(res?.items)) throw new Error('Unexpected response');
      setGroupItems(res.items);
    } catch {
      // A failed request is not an empty list: say so, and let the student
      // retry, instead of showing "no groups available".
      setGroupItems([]);
      setGroupsFailed(true);
    } finally {
      setLoadingGroups(false);
    }
  }

  function chooseMode(m) {
    setMode(m);
    setError('');
    if (m === 'online') {
      setStep('newOrExisting');
    } else {
      setStep('group');
      loadGroups('offline');
    }
  }

  function chooseIsNew(value) {
    setIsNew(value);
    setError('');
    setStep('name');
  }

  function onOnlineNameNext(e) {
    e.preventDefault();
    if (!name.trim()) return;
    setError('');
    setStep('group');
    loadGroups('online');
  }

  function chooseOfflineGroup(id) {
    setGroupId(id);
    setError('');
    setStep('name');
  }

  async function submit(gId) {
    setError('');
    setBusy(true);
    try {
      const initData = getInitData();
      const res = await api('/telegram/register', {
        method: 'POST',
        body: { mode, groupId: gId, name: name.trim(), isNew: isNew === true, initData },
      });
      if (mode === 'online' || res.pendingAdmission) {
        setResult(res);
        setStep('done');
      } else {
        onSuccess(res);
      }
    } catch (err) {
      setError(registerErrorText(err));
    } finally {
      setBusy(false);
    }
  }

  // Server answers are English; map the known ones to the student's language.
  function registerErrorText(err) {
    if (err?.network || err?.status >= 500) return r.loadError;
    const known = {
      'open-from-bot': r.openFromBot,
      'verify-failed': r.verifyFailed,
      'name-not-found': r.nameNotFound,
      'linked-elsewhere': r.linkedElsewhere,
      'group-not-found': r.groupGone,
    };
    return known[err?.code] || err?.message || t('common.errorGeneric');
  }

  function chooseOnlineGroup(id) {
    setGroupId(id);
    submit(id);
  }

  function onOfflineNameSubmit(e) {
    e.preventDefault();
    if (!name.trim()) return;
    submit(groupId);
  }

  function goBack() {
    setError('');
    if (step === 'newOrExisting' || step === 'group') {
      setMode(null);
      setStep('choice');
    } else if (step === 'name') {
      setStep(mode === 'online' ? 'newOrExisting' : 'group');
    }
  }

  const showBack = step !== 'choice' && step !== 'done';

  return (
    <div className="center-screen">
      {showBack && (
        <button type="button" className="back-btn" onClick={goBack} style={{ alignSelf: 'flex-start' }}>
          ← {t('common.back')}
        </button>
      )}

      {step === 'choice' && (
        <>
          <h2>{r.title}</h2>
          <p className="muted" style={{ margin: '0 0 4px' }}>{r.subtitle}</p>
          <div className="choice-grid">
            <button type="button" className="choice-btn" onClick={() => chooseMode('online')}>
              <span className="choice-btn__title">{r.online}</span>
              <span className="choice-btn__hint">{r.onlineHint}</span>
            </button>
            <button type="button" className="choice-btn" onClick={() => chooseMode('offline')}>
              <span className="choice-btn__title">{r.offline}</span>
              <span className="choice-btn__hint">{r.offlineHint}</span>
            </button>
          </div>
          <button type="button" className="back-btn" onClick={onUseLogin} style={{ marginTop: 8 }}>
            {r.useLogin}
          </button>
        </>
      )}

      {step === 'newOrExisting' && (
        <>
          <h2>{r.newOrExistingTitle}</h2>
          <div className="choice-grid">
            <button type="button" className="choice-btn" onClick={() => chooseIsNew(true)}>
              <span className="choice-btn__title">{r.newStudent}</span>
            </button>
            <button type="button" className="choice-btn" onClick={() => chooseIsNew(false)}>
              <span className="choice-btn__title">{r.existingStudent}</span>
            </button>
          </div>
        </>
      )}

      {step === 'name' && mode === 'online' && (
        <form className="login-form" onSubmit={onOnlineNameNext}>
          <h2 style={{ margin: 0 }}>{r.nameTitle}</h2>
          <label className="login-field">
            <span>{r.nameLabel}</span>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
          </label>
          {error && <p className="upload-error" style={{ margin: 0 }}>{error}</p>}
          <button type="submit" className="login-submit">{r.next}</button>
        </form>
      )}

      {step === 'group' && (
        <>
          <h2>{mode === 'online' ? r.onlineGroupTitle : r.offlineGroupTitle}</h2>
          {loadingGroups && <p className="muted">{t('common.loading')}</p>}
          {!loadingGroups && groupsFailed && (
            <>
              <p className="upload-error" style={{ margin: 0 }}>{r.loadError}</p>
              <button type="button" className="login-submit" style={{ maxWidth: 320 }} onClick={() => loadGroups(lastMode)}>
                {t('common.retry')}
              </button>
            </>
          )}
          {!loadingGroups && !groupsFailed && groupItems.length === 0 && <p className="empty-state">{r.noGroups}</p>}
          {!loadingGroups && groupItems.length > 0 && (
            <div className="group-list">
              {groupItems.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  className="group-list__item"
                  disabled={busy}
                  onClick={() => (mode === 'online' ? chooseOnlineGroup(g.id) : chooseOfflineGroup(g.id))}
                >
                  {g.name}{g.level ? ` · ${g.level}` : ''}
                </button>
              ))}
            </div>
          )}
          {error && <p className="upload-error" style={{ margin: 0 }}>{error}</p>}
          {busy && <p className="muted">{r.connecting}</p>}
        </>
      )}

      {step === 'name' && mode === 'offline' && (
        <form className="login-form" onSubmit={onOfflineNameSubmit}>
          <h2 style={{ margin: 0 }}>{r.nameTitle}</h2>
          <p className="muted" style={{ margin: '0 0 4px' }}>{r.offlineNameHint}</p>
          <label className="login-field">
            <span>{r.nameLabel}</span>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
          </label>
          {error && <p className="upload-error" style={{ margin: 0 }}>{error}</p>}
          <button type="submit" className="login-submit" disabled={busy}>{busy ? r.connecting : r.connect}</button>
        </form>
      )}

      {step === 'done' && (
        <>
          <h2>{r.doneTitle}</h2>
          {result?.pendingAdmission ? (
            <p className="muted" style={{ margin: '0 0 4px' }}>{r.doneHintPending}</p>
          ) : result?.inviteLink ? (
            <>
              <p className="muted" style={{ margin: '0 0 4px' }}>{r.doneHintWithLink}</p>
              <button type="button" className="upload-btn" onClick={() => openTelegramLink(result.inviteLink)}>
                {r.joinGroupOnce}
              </button>
            </>
          ) : (
            <p className="muted" style={{ margin: '0 0 4px' }}>{r.doneHintNoLink}</p>
          )}
          <button type="button" className="login-submit" style={{ maxWidth: 320 }} onClick={() => onSuccess(result)}>
            {r.continueToApp}
          </button>
        </>
      )}

      <div className="login__footer" style={{ marginTop: 20 }}>
        <span className="login__footer-label">{t('common.madeBy')}</span>
        <img src="/space-engineering-mark.png" alt="" className="login__footer-mark" />
        <span className="login__footer-name">Space Engineering</span>
      </div>
    </div>
  );
}
