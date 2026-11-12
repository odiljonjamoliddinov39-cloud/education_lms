import { useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError } from '../api.js';
import { useApiList } from '../hooks/useApiList.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import Tag from '../components/Tag.jsx';
import { IconSearch } from '../components/icons.jsx';

const LEVEL_SCHEME = { error: 'bad', warn: 'warn', info: 'neutral' };
const LEVELS = ['all', 'info', 'warn', 'error'];

export default function Logs() {
  const { t, tr } = useLanguage();
  const lg = tr.logs;
  const { items, loading, error, refresh } = useApiList('/logs');
  const [clearing, setClearing] = useState(false);
  const [clearError, setClearError] = useState('');
  const [search, setSearch] = useState('');
  const [level, setLevel] = useState('all');
  const intervalRef = useRef(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((entry) => {
      if (level !== 'all' && entry.level !== level) return false;
      if (q && !entry.message.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [items, search, level]);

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

      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
        <div className="search" style={{ flex: '1 1 240px', minWidth: 200, width: 'auto' }}>
          <label className="search__field">
            <IconSearch />
            <input type="text" placeholder={lg.searchPlaceholder} value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {LEVELS.map((lv) => (
            <button key={lv} type="button" className="filter" data-active={level === lv} onClick={() => setLevel(lv)}>
              {lg.levels[lv]}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 8, marginLeft: 'auto' }}>
          <button type="button" className="btn btn--ghost btn--sm" onClick={refresh}>{lg.refresh}</button>
          <button type="button" className="btn btn--ghost btn--sm" onClick={onClear} disabled={clearing}>
            {clearing ? lg.clearing : lg.clear}
          </button>
        </div>
      </div>

      <div className="section__note" style={{ marginBottom: 8 }}>{lg.countShown(filtered.length, items.length)}</div>

      {error && <div className="login__error" style={{ marginBottom: 14 }}>{error}</div>}
      {clearError && <div className="login__error" style={{ marginBottom: 14 }}>{clearError}</div>}

      <div className="table-wrap">
        <table className="table-cards">
          <thead>
            <tr><th style={{ width: 160 }}>{lg.colTime}</th><th style={{ width: 90 }}>{lg.colLevel}</th><th>{lg.colMessage}</th></tr>
          </thead>
          <tbody>
            {loading && items.length === 0 ? (
              <tr><td colSpan={3} style={{ color: 'var(--muted)' }}>{t('common.loading')}</td></tr>
            ) : items.length === 0 ? (
              <tr><td colSpan={3} style={{ color: 'var(--muted)' }}>{lg.empty}</td></tr>
            ) : filtered.length === 0 ? (
              <tr><td colSpan={3} style={{ color: 'var(--muted)' }}>{lg.noMatches}</td></tr>
            ) : (
              filtered.map((entry) => (
                <tr key={entry.id}>
                  <td className="mono section__note" data-label={lg.colTime}>{new Date(entry.timestamp).toLocaleString()}</td>
                  <td data-label={lg.colLevel}><Tag scheme={LEVEL_SCHEME[entry.level] || 'neutral'} dot>{entry.level}</Tag></td>
                  <td className="mono cell--full" style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{entry.message}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
