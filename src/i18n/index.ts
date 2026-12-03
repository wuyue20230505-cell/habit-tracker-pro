// 零依赖轻量中英双语 i18n 引擎（支持组件外纯函数调用 + React useSyncExternalStore 热切换）

import { useSyncExternalStore } from 'react';
import type { AppLanguage } from '../types';
import { getAppName, resolveDefaultLanguage } from '../config/app';
import { zh, type TranslationKey } from './zh';
import { en } from './en';

export type { TranslationKey };
export { zh, en };

const LANG_STORAGE_KEY = 'habit-lang-pref';

const DICTS: Record<AppLanguage, Record<TranslationKey, string>> = {
  'zh-CN': zh,
  en,
};

let currentLang: AppLanguage = resolveDefaultLanguage();
const listeners = new Set<() => void>();

function syncDocumentMetadata(lang: AppLanguage): void {
  if (typeof document === 'undefined') return;
  if (document.documentElement) {
    document.documentElement.lang = lang;
  }
  document.title = getAppName(lang);
}

function notify(): void {
  for (const fn of listeners) fn();
}

export function getCurrentLanguage(): AppLanguage {
  return currentLang;
}

export function setCurrentLanguage(
  lang: AppLanguage,
  opts: { persist?: boolean } = { persist: true },
): void {
  const normalized: AppLanguage = lang === 'en' ? 'en' : 'zh-CN';
  const changed = normalized !== currentLang;
  currentLang = normalized;
  if (opts.persist !== false) {
    try {
      localStorage.setItem(LANG_STORAGE_KEY, normalized);
    } catch {
      /* storage unavailable */
    }
  }
  syncDocumentMetadata(normalized);
  if (changed) notify();
}

export function resolveQueryLanguage(search?: string): AppLanguage | null {
  const rawSearch =
    search !== undefined
      ? search
      : typeof window !== 'undefined'
        ? window.location.search
        : '';
  if (!rawSearch) return null;
  try {
    const q = (new URLSearchParams(rawSearch).get('lang') || '').trim().toLowerCase();
    if (q === 'en' || q.startsWith('en-')) return 'en';
    if (q === 'zh' || q === 'zh-cn' || q.startsWith('zh-')) return 'zh-CN';
  } catch {
    /* ignore malformed query */
  }
  return null;
}

/** 首帧同步初始化语言（在 main.tsx 渲染前调用，避免首屏闪烁；支持 ?lang=en|zh 深链覆盖） */
export function initLanguageFromStorage(): AppLanguage {
  const fromQuery = resolveQueryLanguage();
  if (fromQuery) {
    currentLang = fromQuery;
    syncDocumentMetadata(fromQuery);
    return fromQuery;
  }
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === 'en' || saved === 'zh-CN') {
      currentLang = saved;
      syncDocumentMetadata(saved);
      return saved;
    }
  } catch {
    /* ignore */
  }
  const fallback = resolveDefaultLanguage();
  currentLang = fallback;
  syncDocumentMetadata(fallback);
  return fallback;
}

export function translate(
  key: TranslationKey,
  params?: Record<string, string | number>,
  langOverride?: AppLanguage,
): string {
  const lang = langOverride ?? currentLang;
  let text = DICTS[lang][key] ?? DICTS['zh-CN'][key] ?? key;
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      text = text.replaceAll(`{${k}}`, String(v));
    }
  }
  return text;
}

export const t = translate;

export function subscribeLanguage(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useI18n() {
  const lang = useSyncExternalStore(subscribeLanguage, getCurrentLanguage, getCurrentLanguage);
  return {
    lang,
    isEn: lang === 'en',
    isZh: lang === 'zh-CN',
    t: (key: TranslationKey, params?: Record<string, string | number>) =>
      translate(key, params, lang),
    setLang: (next: AppLanguage) => setCurrentLanguage(next),
  };
}
