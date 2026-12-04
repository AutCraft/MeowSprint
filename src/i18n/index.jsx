import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import en from './locales/en.js';
import th from './locales/th.js';
import zh from './locales/zh.js';
import ja from './locales/ja.js';
import fr from './locales/fr.js';

export const LANG_STORAGE_KEY = 'meowsprint_lang_v1';
export const DEFAULT_LANG = 'en';

export const SUPPORTED_LANGUAGES = [
  { code: 'en', label: 'English', nativeLabel: 'English', short: 'EN', intlLocale: 'en-US', aiLanguageName: 'English' },
  { code: 'th', label: 'Thai', nativeLabel: 'ไทย', short: 'TH', intlLocale: 'th-TH', aiLanguageName: 'Thai' },
  { code: 'zh', label: 'Chinese', nativeLabel: '中文', short: '中文', intlLocale: 'zh-CN', aiLanguageName: 'Simplified Chinese' },
  { code: 'ja', label: 'Japanese', nativeLabel: '日本語', short: '日本語', intlLocale: 'ja-JP', aiLanguageName: 'Japanese' },
  { code: 'fr', label: 'French', nativeLabel: 'Français', short: 'FR', intlLocale: 'fr-FR', aiLanguageName: 'French' },
];

const LOCALE_MAPS = { en, th, zh, ja, fr };
const SUPPORTED_CODES = new Set(SUPPORTED_LANGUAGES.map((l) => l.code));

export function normalizeLang(code) {
  const c = String(code || '').trim().toLowerCase().slice(0, 2);
  return SUPPORTED_CODES.has(c) ? c : DEFAULT_LANG;
}

export function getStoredLang() {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    if (saved) return normalizeLang(saved);
  } catch {
    // ignore storage errors
  }
  return DEFAULT_LANG;
}

export function getLanguageMeta(lang = DEFAULT_LANG) {
  const code = normalizeLang(lang);
  return SUPPORTED_LANGUAGES.find((l) => l.code === code) || SUPPORTED_LANGUAGES[0];
}

export function getIntlLocale(lang) {
  return getLanguageMeta(lang || getStoredLang()).intlLocale;
}

export function getAiLanguageName(lang) {
  return getLanguageMeta(lang || getStoredLang()).aiLanguageName;
}

function interpolate(template, vars) {
  if (!vars || typeof template !== 'string') return template;
  return template.replace(/\{\{(\w+)\}\}/g, (_, k) => {
    const val = vars[k];
    return val === undefined || val === null ? '' : String(val);
  });
}

export function translate(key, vars, lang) {
  const activeLang = normalizeLang(lang || getStoredLang());
  const map = LOCALE_MAPS[activeLang] || {};
  const fallbackEn = LOCALE_MAPS.en || {};
  const raw =
    (Object.prototype.hasOwnProperty.call(map, key) && map[key] !== '' ? map[key] : undefined) ??
    (Object.prototype.hasOwnProperty.call(fallbackEn, key) ? fallbackEn[key] : undefined) ??
    key;
  return interpolate(raw, vars);
}

const I18nContext = createContext({
  lang: DEFAULT_LANG,
  setLang: () => {},
  t: (key, vars) => translate(key, vars, DEFAULT_LANG),
  intlLocale: 'en-US',
  aiLanguageName: 'English',
  languages: SUPPORTED_LANGUAGES,
  languageMeta: SUPPORTED_LANGUAGES[0],
});

export function LanguageProvider({ children }) {
  const [lang, setLangState] = useState(() => getStoredLang());

  const setLang = useCallback((nextLang) => {
    const clean = normalizeLang(nextLang);
    setLangState(clean);
    try {
      localStorage.setItem(LANG_STORAGE_KEY, clean);
    } catch {
      // ignore
    }
    if (typeof document !== 'undefined') {
      document.documentElement.lang = clean;
    }
  }, []);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
    }
  }, [lang]);

  const meta = useMemo(() => getLanguageMeta(lang), [lang]);

  const t = useCallback((key, vars) => translate(key, vars, lang), [lang]);

  const value = useMemo(
    () => ({
      lang,
      setLang,
      t,
      intlLocale: meta.intlLocale,
      aiLanguageName: meta.aiLanguageName,
      languages: SUPPORTED_LANGUAGES,
      languageMeta: meta,
    }),
    [lang, setLang, t, meta]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  return useContext(I18nContext);
}
