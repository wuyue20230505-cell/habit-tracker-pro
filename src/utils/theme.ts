// 外观模式（跟随系统 / 浅色 / 深色）与 4 套温润纸感主题运行时应用

import type { AppLanguage, ColorTheme, ThemeMode } from '../types';
import { getCurrentLanguage, translate, type TranslationKey } from '../i18n';

const THEME_CACHE_KEY = 'habit-theme-pref';

export interface ColorThemeOption {
  id: ColorTheme;
  name: string;
  desc: string;
  paperSwatch: string;
  accentSwatch: string;
  darkPaperSwatch: string;
}

export function getColorThemeDisplay(
  id: ColorTheme,
  lang: AppLanguage = getCurrentLanguage(),
): { name: string; desc: string } {
  return {
    name: translate(`settings.theme.${id}Name` as TranslationKey, undefined, lang),
    desc: translate(`settings.theme.${id}Desc` as TranslationKey, undefined, lang),
  };
}

export const COLOR_THEMES: ColorThemeOption[] = [
  {
    id: 'cream',
    name: '经典奶油纸',
    desc: '柔和淡黄手账纸感',
    paperSwatch: '#fff9e8',
    accentSwatch: '#6366f1',
    darkPaperSwatch: '#14110c',
  },
  {
    id: 'sage',
    name: '鼠尾草绿',
    desc: '沉静植物书页质感',
    paperSwatch: '#f1f6f1',
    accentSwatch: '#2f855a',
    darkPaperSwatch: '#0f1611',
  },
  {
    id: 'apricot',
    name: '暖杏米',
    desc: '日光微暖陶土笔记',
    paperSwatch: '#fff4ec',
    accentSwatch: '#d96b38',
    darkPaperSwatch: '#17100c',
  },
  {
    id: 'mist',
    name: '静谧蓝',
    desc: '清透灰蓝专注纸面',
    paperSwatch: '#f0f5fb',
    accentSwatch: '#3b82f6',
    darkPaperSwatch: '#0d131c',
  },
];

let currentThemeMode: ThemeMode = 'system';
let currentColorTheme: ColorTheme = 'cream';
let mediaBound = false;

function prefersSystemDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function resolveDark(mode: ThemeMode): boolean {
  if (mode === 'dark') return true;
  if (mode === 'light') return false;
  return prefersSystemDark();
}

function syncDom(): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const isDark = resolveDark(currentThemeMode);
  root.classList.toggle('dark', isDark);
  root.dataset.themeMode = currentThemeMode;
  root.dataset.colorTheme = currentColorTheme;

  // 同步浏览器/PWA 状态栏主题色（若缺失则自动创建 meta 标签）
  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta && document.head) {
    meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.appendChild(meta);
  }
  if (meta) {
    const opt = COLOR_THEMES.find((t) => t.id === currentColorTheme) || COLOR_THEMES[0];
    meta.content = isDark ? opt.darkPaperSwatch : opt.paperSwatch;
  }
}

function bindSystemListener(): void {
  if (mediaBound || typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
  mediaBound = true;
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  const onChange = () => {
    if (currentThemeMode === 'system') syncDom();
  };
  if (typeof mq.addEventListener === 'function') {
    mq.addEventListener('change', onChange);
  } else if (typeof mq.addListener === 'function') {
    mq.addListener(onChange);
  }
}

export function applyThemeSettings(theme?: ThemeMode, colorTheme?: ColorTheme): void {
  currentThemeMode = theme === 'light' || theme === 'dark' || theme === 'system' ? theme : 'system';
  currentColorTheme =
    colorTheme === 'cream' || colorTheme === 'sage' || colorTheme === 'apricot' || colorTheme === 'mist'
      ? colorTheme
      : 'cream';
  bindSystemListener();
  syncDom();
  try {
    localStorage.setItem(
      THEME_CACHE_KEY,
      JSON.stringify({ theme: currentThemeMode, colorTheme: currentColorTheme }),
    );
  } catch {
    /* ignore */
  }
}

/** 首帧同步初始化（在 main.tsx 渲染前调用，避免浅/深色闪烁） */
export function initThemeFromStorage(): void {
  try {
    const raw = localStorage.getItem(THEME_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { theme?: ThemeMode; colorTheme?: ColorTheme };
      applyThemeSettings(parsed.theme, parsed.colorTheme);
      return;
    }
  } catch {
    /* ignore */
  }
  applyThemeSettings('system', 'cream');
}
