import { useState } from 'react';
import { api, ApiError } from '../api.js';
import { useApiList } from '../hooks/useApiList.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { IconStar } from '../components/icons.jsx';

function StarRating({ value, busy, onRate }) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;

  return (
    <div className="star-rating" onMouseLeave={() => setHover(0)}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          className="star-rating__star"
          data-filled={n <= shown}
          disabled={busy}
          onMouseEnter={() => setHover(n)}
          onClick={() => onRate(n)}
          aria-label={`${n} star${n === 1 ? '' : 's'}`}
        >
          <IconStar fill={n <= shown ? 'currentColor' : 'none'} />
        </button>
      ))}
    </div>
  );
}

export default function Ratings() {
  const { tr } = useLanguage();
  const rt = tr.ratings;
  const { items: students, loading, error, refresh } = useApiList('/ratings');
  const [busyId, setBusyId] = useState(null);
  const [rowError, setRowError] = useState('');

  async function rate(student, stars) {
    setRowError('');
    setBusyId(student.id);
    try {
      await api(`/students/${student.id}/rating`, { method: 'PATCH', body: { stars } });
      await refresh();
    } catch (err) {
      setRowError(err instanceof ApiError ? err.message : rt.errorGeneric);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="content">
      <div className="section__head">
        <span className="section__title">{rt.title}</span>
        <span className="section__note">{rt.subtitle}</span>
      </div>

      {error && <div className="login__error" style={{ marginBottom: 14 }}>{error}</div>}
      {rowError && <div className="login__error" style={{ marginBottom: 14 }}>{rowError}</div>}

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>{rt.colStudent}</th>
              <th>{rt.colGroup}</th>
              <th>{rt.colRating}</th>
              <th>{rt.colUpdated}</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={4} style={{ color: 'var(--muted)' }}>{rt.loading}</td></tr>
            ) : students.length === 0 ? (
              <tr><td colSpan={4} style={{ color: 'var(--muted)' }}>{rt.noStudents}</td></tr>
            ) : (
              students.map((s) => (
                <tr key={s.id}>
                  <td className="who__name">{s.name}</td>
                  <td>{s.groupName || '—'}</td>
                  <td>
                    <StarRating value={s.rating} busy={busyId === s.id} onRate={(stars) => rate(s, stars)} />
                  </td>
                  <td className="date">{s.ratedAt ? new Date(s.ratedAt).toLocaleDateString() : rt.notRated}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
