import { useLanguage } from '../i18n/LanguageContext.jsx';

export default function Unlinked() {
  const { t } = useLanguage();
  return (
    <div className="center-screen">
      <h2>{t('common.notLinkedTitle')}</h2>
      <p className="muted" style={{ margin: 0, maxWidth: 320 }}>{t('common.notLinkedBody')}</p>
      <div className="code-hint">/start YOUR-CODE</div>
    </div>
  );
}
