import type { AppLanguage, WeekStartDay } from '../types';
import { getCurrentLanguage } from '../i18n';

/** 生成 RFC 4122 v4 UUID，兼容不支持 crypto.randomUUID 的老旧 Android WebView / 非 HTTPS 环境 */
export function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40; // version 4
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // variant RFC 4122
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

/** 本地时区的 YYYY-MM-DD（不要用 toISOString：东八区 0–8 点会退到前一天） */
export function formatLocalDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** 将 ISO 时间戳或 YYYY-MM-DD 安全转为本地 YYYY-MM-DD */
export function toLocalDateString(isoOrDate: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoOrDate)) return isoOrDate;
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return isoOrDate.slice(0, 10);
  return formatLocalDate(d);
}

export function today(): string {
  return formatLocalDate(new Date());
}

/** 解析 YYYY-MM-DD 为 UTC 午夜毫秒时间戳（彻底免疫欧美夏令时 DST 23h/25h 偏移） */
export function parseUtcMidnight(dateStr: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr);
  if (!m) return Number.NaN;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/** 两个 YYYY-MM-DD 日期相差的整数天数（toDate - fromDate），使用 UTC 午夜差免疫 DST */
export function diffDays(fromDate: string, toDate: string): number {
  const a = parseUtcMidnight(fromDate);
  const b = parseUtcMidnight(toDate);
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.round((b - a) / 86_400_000);
}

/** 给 YYYY-MM-DD 加减天数，返回 YYYY-MM-DD（UTC 日历运算，完全不受本地时区与 DST 影响） */
export function shiftDate(dateStr: string, days: number): string {
  const ms = parseUtcMidnight(dateStr);
  if (Number.isNaN(ms)) return dateStr;
  const d = new Date(ms);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** 取 YYYY-MM-DD 的星期索引（0=周日..6=周六），UTC 日历运算免疫 DST */
export function getDayOfWeek(dateStr: string): number {
  const ms = parseUtcMidnight(dateStr);
  if (Number.isNaN(ms)) return 0;
  return new Date(ms).getUTCDay();
}

export function formatDate(date: string, lang: AppLanguage = getCurrentLanguage()): string {
  const ms = parseUtcMidnight(date);
  if (Number.isNaN(ms)) return date;
  const d = new Date(ms);
  if (lang === 'en') {
    return new Intl.DateTimeFormat('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(d);
  }
  const month = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  return `${month}月${day}日 ${weekdays[d.getUTCDay()]}`;
}

export function formatYearMonth(
  year: number,
  month1Based: number,
  lang: AppLanguage = getCurrentLanguage(),
): string {
  if (lang === 'en') {
    return new Intl.DateTimeFormat('en-US', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(Date.UTC(year, month1Based - 1, 1)));
  }
  return `${year}年${month1Based}月`;
}

export function formatMonthDay(
  month1Based: number,
  day: number,
  lang: AppLanguage = getCurrentLanguage(),
): string {
  if (lang === 'en') {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(Date.UTC(2024, month1Based - 1, day)));
  }
  return `${month1Based}月${day}日`;
}

export function formatDateTime(d: Date, lang: AppLanguage = getCurrentLanguage()): string {
  if (lang === 'en') {
    return new Intl.DateTimeFormat('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d);
  }
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function getWeekStart(date: Date, weekStartsOn: WeekStartDay = 'monday'): Date {
  const d = new Date(date);
  const day = d.getDay();
  const offset = weekStartsOn === 'sunday' ? -day : (day === 0 ? -6 : 1 - day);
  d.setDate(d.getDate() + offset);
  d.setHours(0, 0, 0, 0);
  return d;
}

/** 计算 YYYY-MM-DD 所在周的起止日期（UTC 日历运算免疫 DST，支持周一/周日起始） */
export function getWeekRange(
  dateStr: string,
  weekStartsOn: WeekStartDay = 'monday',
): { start: string; end: string } {
  const dow = getDayOfWeek(dateStr); // 0=周日..6=周六
  const offset = weekStartsOn === 'sunday' ? -dow : (dow === 0 ? -6 : 1 - dow);
  const start = shiftDate(dateStr, offset);
  const end = shiftDate(start, 6);
  return { start, end };
}

// 2024-01-07 为周日，用固定锚点搭配 Intl.DateTimeFormat 输出稳定英文星期缩写
const EN_WEEKDAY_SHORT: string[] = Array.from({ length: 7 }, (_, dow) =>
  new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' }).format(
    new Date(Date.UTC(2024, 0, 7 + dow)),
  ),
);

const EN_MONTH_SHORT: string[] = Array.from({ length: 12 }, (_, m) =>
  new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' }).format(
    new Date(Date.UTC(2024, m, 1)),
  ),
);

/** 按 weekStartsOn 返回 7 天星期标题（中文：['一'..'日'] / ['日'..'六']；英文：['Mon'..'Sun'] / ['Sun'..'Sat']） */
export function getCalendarWeekdayLabels(
  weekStartsOn: WeekStartDay = 'monday',
  lang: AppLanguage = getCurrentLanguage(),
): string[] {
  if (lang === 'en') {
    const order = getWeekdayOrder(weekStartsOn);
    return order.map((dow) => EN_WEEKDAY_SHORT[dow]);
  }
  return weekStartsOn === 'sunday'
    ? ['日', '一', '二', '三', '四', '五', '六']
    : ['一', '二', '三', '四', '五', '六', '日'];
}

/** 按 weekStartsOn 返回 7 天对应的 JS getDay() 索引序列 */
export function getWeekdayOrder(weekStartsOn: WeekStartDay = 'monday'): number[] {
  return weekStartsOn === 'sunday'
    ? [0, 1, 2, 3, 4, 5, 6]
    : [1, 2, 3, 4, 5, 6, 0];
}

/** 计算某月 1 号在周历中的前导空格数（0..6），尊重 weekStartsOn */
export function getMonthLeadingBlanks(
  year: number,
  month1Based: number,
  weekStartsOn: WeekStartDay = 'monday',
): number {
  const firstDow = new Date(Date.UTC(year, month1Based - 1, 1)).getUTCDay();
  if (weekStartsOn === 'sunday') return firstDow;
  return firstDow === 0 ? 6 : firstDow - 1;
}

export function getMonthDays(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function daysInMonth(date: string): number {
  const [y, m] = date.split('-').map(Number);
  return getMonthDays(y, m);
}

export function getWeekdayName(dayIndex: number, lang: AppLanguage = getCurrentLanguage()): string {
  const normalized = ((dayIndex % 7) + 7) % 7;
  if (lang === 'en') {
    return EN_WEEKDAY_SHORT[normalized];
  }
  const names = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
  return names[normalized === 0 ? 6 : normalized - 1];
}

export function getMonthName(month: number, lang: AppLanguage = getCurrentLanguage()): string {
  if (lang === 'en') {
    return EN_MONTH_SHORT[month] ?? '';
  }
  const names = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'];
  return names[month];
}

export function daysBetween(from: string, to: string): string[] {
  const result: string[] = [];
  const startMs = parseUtcMidnight(from);
  const endMs = parseUtcMidnight(to);
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || startMs > endMs) return result;
  const cur = new Date(startMs);
  while (cur.getTime() <= endMs) {
    result.push(cur.toISOString().slice(0, 10));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return result;
}
