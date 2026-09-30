import { useState } from 'react';
import { login } from '../api.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import PasswordInput from '../components/PasswordInput.jsx';

export default function Login({ onSuccess, onBack }) {
  const { t } = useLanguage();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await login(email, password);
      onSuccess(res);
    } catch (err) {
      setError(err.message || t('login.errorGeneric'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="center-screen">
      {onBack && (
        <button type="button" className="back-btn" onClick={onBack} style={{ alignSelf: 'flex-start' }}>
          ← {t('common.back')}
        </button>
      )}
      <form className="card login-form" onSubmit={onSubmit}>
        <h2 style={{ margin: 0 }}>{t('login.title')}</h2>
        <p className="muted" style={{ margin: '0 0 4px' }}>{t('login.subtitle')}</p>
        <label className="login-field">
          <span>{t('login.email')}</span>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="username" />
        </label>
        <label className="login-field">
          <span>{t('login.password')}</span>
          <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
        </label>
        {error && <p className="upload-error" style={{ margin: 0 }}>{error}</p>}
        <button type="submit" className="login-submit" disabled={busy}>{busy ? t('login.signingIn') : t('login.submit')}</button>
      </form>

      <div className="login__footer">
        <span className="login__footer-label">{t('common.madeBy')}</span>
        <img src="/space-engineering-mark.png" alt="" className="login__footer-mark" />
        <span className="login__footer-name">Space Engineering</span>
      </div>
    </div>
  );
}
