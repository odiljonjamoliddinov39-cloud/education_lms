import { useLanguage } from '../i18n/LanguageContext.jsx';

const LANGS = ['en', 'ru', 'uz'];

export default function LangToggle() {
  const { lang, setLang } = useLanguage();
  return (
    <div className="lang-toggle">
      {LANGS.map((code) => (
        <button
          key={code}
          className={code === lang ? 'active' : ''}
          onClick={() => setLang(code)}
        >
          {code}
        </button>
      ))}
    </div>
  );
}
