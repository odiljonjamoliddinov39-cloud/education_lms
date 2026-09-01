import { createContext, useContext, useMemo, useState } from 'react';
import { translations } from './translations.js';

const STORAGE_KEY = 'launchdeck.lang';
const LanguageContext = createContext(null);

function deepMerge(base, overlay) {
  const out = { ...base };
  for (const key of Object.keys(overlay)) {
    const b = base[key], o = overlay[key];
    out[key] = b && o && typeof b === 'object' && typeof o === 'object' && !Array.isArray(b)
      ? deepMerge(b, o)
      : o;
  }
  return out;
}

function getPath(obj, path) {
  return path.split('.').reduce((acc, k) => (acc == null ? acc : acc[k]), obj);
}

export function LanguageProvider({ children }) {
  const [lang, setLangState] = useState(() => localStorage.getItem(STORAGE_KEY) || 'en');

  function setLang(next) {
    localStorage.setItem(STORAGE_KEY, next);
    setLangState(next);
  }

  // Every language falls back to English for any key it doesn't define,
  // so a partial translation never crashes or shows a blank string.
  const tr = useMemo(() => deepMerge(translations.en, translations[lang] || {}), [lang]);

  const t = useMemo(() => (path) => {
    const value = getPath(tr, path);
    return typeof value === 'string' ? value : path;
  }, [tr]);

  return (
    <LanguageContext.Provider value={{ lang, setLang, t, tr }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used within LanguageProvider');
  return ctx;
}
