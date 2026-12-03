// 应用级全局可配置常量（单代码库支持中文/英文双版本与环境变量覆盖）

import type { AppLanguage, WeekStartDay } from '../types';

export type AppEdition = 'cn' | 'en';

function readEnv(key: string): string | undefined {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  const val = env?.[key];
  return typeof val === 'string' ? val.trim() : undefined;
}

const RAW_EDITION = readEnv('VITE_EDITION')?.toLowerCase();
export const APP_EDITION: AppEdition = RAW_EDITION === 'en' ? 'en' : 'cn';
export const IS_EN_EDITION = APP_EDITION === 'en';

export const BRAND_NAMES: Record<AppLanguage, string> = {
  'zh-CN': '打卡番茄钟',
  en: 'PaperHabit',
};

export const DEFAULT_SUPPORT_EMAILS: Record<AppLanguage, string> = {
  'zh-CN': '515327096@qq.com',
  en: 'support@paperhabit.app',
};

const ENV_APP_NAME = readEnv('VITE_APP_NAME');
const ENV_SUPPORT_EMAIL = readEnv('VITE_SUPPORT_EMAIL');
const ENV_DEFAULT_LANG = readEnv('VITE_DEFAULT_LANG');

export function getAppName(lang: AppLanguage = IS_EN_EDITION ? 'en' : 'zh-CN'): string {
  return ENV_APP_NAME || BRAND_NAMES[lang];
}

export function getSupportEmail(lang: AppLanguage = IS_EN_EDITION ? 'en' : 'zh-CN'): string {
  return ENV_SUPPORT_EMAIL || DEFAULT_SUPPORT_EMAILS[lang];
}

export const APP_NAME = getAppName(IS_EN_EDITION ? 'en' : 'zh-CN');
export const SUPPORT_EMAIL = getSupportEmail(IS_EN_EDITION ? 'en' : 'zh-CN');

/**
 * 解析默认语言优先级：
 * 1. 构建/运行环境变量 VITE_DEFAULT_LANG (zh / zh-CN / en)
 * 2. 构建版本 VITE_EDITION (cn / en)
 * 3. 浏览器语言 navigator.language（非浏览器 Node 环境回落 zh-CN，保障单测默认稳定）
 */
export function resolveDefaultLanguage(opts?: {
  envDefaultLang?: string;
  envEdition?: string;
  browserLang?: string;
  isBrowser?: boolean;
}): AppLanguage {
  const defaultLang = (opts?.envDefaultLang ?? ENV_DEFAULT_LANG)?.toLowerCase();
  if (defaultLang === 'en' || defaultLang?.startsWith('en-')) return 'en';
  if (defaultLang === 'zh' || defaultLang === 'zh-cn' || defaultLang?.startsWith('zh')) return 'zh-CN';

  const edition = (opts?.envEdition ?? RAW_EDITION)?.toLowerCase();
  if (edition === 'en') return 'en';
  if (edition === 'cn') return 'zh-CN';

  const inBrowser = opts?.isBrowser ?? (typeof window !== 'undefined' && typeof document !== 'undefined');
  if (inBrowser) {
    const navLang = (
      opts?.browserLang ??
      (typeof navigator !== 'undefined' ? navigator.language : '')
    ).toLowerCase();
    if (navLang) {
      return navLang.startsWith('zh') ? 'zh-CN' : 'en';
    }
  }
  return 'zh-CN';
}

/**
 * 每周起始日解析：
 * - 用户在设置中心明确选择时严格尊重用户设置；
 * - 未显式设置时，英文模式默认周日（sunday），中文模式默认周一（monday）。
 */
export function resolveWeekStartsOn(
  pref: WeekStartDay | undefined,
  lang: AppLanguage,
): WeekStartDay {
  if (pref === 'monday' || pref === 'sunday') return pref;
  return lang === 'en' ? 'sunday' : 'monday';
}

/** 是否直接访问独立隐私政策路径（允许在未同意前直出可读政策正文，且不触发任何外部请求） */
export function isStandalonePrivacyPath(pathname?: string): boolean {
  const path =
    pathname !== undefined
      ? pathname
      : typeof window !== 'undefined'
        ? window.location.pathname
        : '';
  return /^\/privacy\/?$/i.test(path);
}
