import { useLanguage } from '../i18n/LanguageContext.jsx';

export default function Splash() {
  const { t } = useLanguage();
  return (
    <div className="splash-screen">
      <span className="brand-avatar" aria-hidden="true">
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="10" cy="7" r="3.2" />
          <path d="M3.6 17c.6-3.4 3.2-5.2 6.4-5.2s5.8 1.8 6.4 5.2" />
        </svg>
      </span>
      <span className="brand">Toshqondiy Academy</span>
      <div className="splash-screen__spinner" aria-hidden="true" />
      <div className="login__footer">
        <span className="login__footer-label">{t('common.madeBy')}</span>
        <img src="/space-engineering-mark.png" alt="" className="login__footer-mark" />
        <span className="login__footer-name">Space Engineering</span>
      </div>
    </div>
  );
}
