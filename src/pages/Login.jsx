import { useState } from 'react';
import { useAuth } from '../auth/AuthContext.jsx';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import LanguageSwitcher from '../components/LanguageSwitcher.jsx';
import PasswordInput from '../components/PasswordInput.jsx';

export default function Login() {
  const { login } = useAuth();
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
      await login(email, password);
    } catch (err) {
      setError(err.message || t('login.errorGeneric'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login">
      <div className="login__lang">
        <LanguageSwitcher />
      </div>
      <form className="login__card" onSubmit={onSubmit}>
        <div className="login__brand">
          <img src="/logo.jpg" alt="" className="login__mark" />
          <div className="login__word">TOSHQONDIY ACADEMY</div>
        </div>

        <h1 className="login__title">{t('login.title')}</h1>
        <p className="login__note">{t('login.note')}</p>

        <label className="field">
          <span>{t('login.email')}</span>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@academy.edu"
            required
            autoFocus
          />
        </label>
        <label className="field">
          <span>{t('login.password')}</span>
          <PasswordInput
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            required
          />
        </label>

        {error && <div className="login__error">{error}</div>}

        <button className="btn btn--primary" type="submit" disabled={busy}>
          {busy ? t('login.signingIn') : t('login.signIn')}
        </button>
      </form>

      <div className="login__footer">
        <span className="login__footer-label">{t('common.madeBy')}</span>
        <img src="/space-engineering-mark.png" alt="" className="login__footer-mark" />
        <span className="login__footer-name">Space Engineering</span>
      </div>
    </div>
  );
}
