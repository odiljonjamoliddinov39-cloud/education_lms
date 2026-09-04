import { useLanguage } from '../i18n/LanguageContext.jsx';

export default function RatingStars({ rating }) {
  const { t } = useLanguage();

  return (
    <div className="card">
      <span className="section-title" style={{ margin: 0 }}>{t('rating.title')}</span>
      {rating > 0 ? (
        <div className="rating-stars" aria-label={`${rating}/5`}>
          {[1, 2, 3, 4, 5].map((n) => (
            <span key={n} className="rating-stars__star" data-filled={n <= rating}>★</span>
          ))}
        </div>
      ) : (
        <div className="muted" style={{ fontSize: 13, marginTop: 6 }}>{t('rating.notRated')}</div>
      )}
    </div>
  );
}
