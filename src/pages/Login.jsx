import { useState } from 'react';
import { useAuth } from '../auth/AuthContext.jsx';
import { IconOrbit, IconLock } from '../components/icons.jsx';

export default function Login() {
  const { login } = useAuth();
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
      setError(err.message || 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login">
      <form className="login__card" onSubmit={onSubmit}>
        <div className="login__brand">
          <IconOrbit className="login__mark" />
          <div>
            <div className="login__word">LAUNCH DECK</div>
            <div className="login__sub">Space Eng. Academy</div>
          </div>
        </div>

        <h1 className="login__title">Sign in</h1>
        <p className="login__note">Use the account your administrator gave you.</p>

        <label className="field">
          <span>Email</span>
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
          <span>Password</span>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            required
          />
        </label>

        {error && <div className="login__error">{error}</div>}

        <button className="btn btn--primary" type="submit" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>

        <div className="login__hint">
          <IconLock />
          First time here? Default admin: <code>admin@launchdeck.local</code> / <code>admin123</code>
        </div>
      </form>
    </div>
  );
}
