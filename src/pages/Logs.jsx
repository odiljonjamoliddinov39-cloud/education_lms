import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../api.js';
import { useApiList } from '../hooks/useApiList.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import Tag from '../components/Tag.jsx';

const LEVEL_SCHEME = { error: 'bad', warn: 'warn', info: 'neutral' };

export default function Logs() {
  const { t, tr } = useLanguage();
  const lg = tr.logs;
  const { items, loading, error, refresh } = useApiList('/logs');
  const [clearing, setClearing] = useState(false);
  const [clearError, setClearError] = useState('');
  const intervalRef = useRef(null);

  // Polls while this page is open — logs are only useful live, and the
  // admin viewing this is almost always mid-way through reproducing
  // something right now.
  useEffect(() => {
    intervalRef.current = setInterval(refresh, 5000);
    return () => clearInterval(intervalRef.current);
  }, [refresh]);

  async function onClear() {
    if (!confirm(lg.confirmClear)) return;
    setClearError('');
    setClearing(true);
    try {
      await api('/logs', { method: 'DELETE' });
      await refresh();
    } catch (err) {
      setClearError(err instanceof ApiError ? err.message : lg.errorGeneric);
    } finally {
      setClearing(false);
    }
  }

  return (
    <div className="content">
      <div className="section__head">
        <span className="section__title">{lg.title}</span>
        <span className="section__note">{lg.subtitle}</span>
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginBottom: 14 }}>
        <button type="button" className="btn btn--ghost btn--sm" onClick={refresh}>{lg.refresh}</button>
        <button type="button" className="btn btn--ghost btn--sm" onClick={onClear} disabled={clearing}>
          {clearing ? lg.clearing : lg.clear}
        </button>
      </div>

      {error && <div className="login__error" style={{ marginBottom: 14 }}>{error}</div>}
      {clearError && <div className="login__error" style={{ marginBottom: 14 }}>{clearError}</div>}

      <div className="table-wrap">
        <table>
          <thead>
            <tr><th style={{ width: 160 }}>{lg.colTime}</th><th style={{ width: 90 }}>{lg.colLevel}</th><th>{lg.colMessage}</th></tr>
          </thead>
          <tbody>
            {loading && items.length === 0 ? (
              <tr><td colSpan={3} style={{ color: 'var(--muted)' }}>{t('common.loading')}</td></tr>
            ) : items.length === 0 ? (
              <tr><td colSpan={3} style={{ color: 'var(--muted)' }}>{lg.empty}</td></tr>
            ) : (
              items.map((entry) => (
                <tr key={entry.id}>
                  <td className="mono section__note">{new Date(entry.timestamp).toLocaleString()}</td>
                  <td><Tag scheme={LEVEL_SCHEME[entry.level] || 'neutral'} dot>{entry.level}</Tag></td>
                  <td className="mono" style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{entry.message}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
