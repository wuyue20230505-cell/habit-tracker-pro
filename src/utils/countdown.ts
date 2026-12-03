// 倒数日工具（全程采用 UTC 午夜日历整数差，彻底免疫欧美夏令时 DST 偏移）

import type { AppLanguage, CalendarType, CountdownRepeat } from '../types';
import { getCurrentLanguage, translate } from '../i18n';
import { diffDays, getDayOfWeek, getWeekdayName as getLocalizedWeekday, shiftDate, today } from './date';
import { countWorkdaysBetween } from './holidays';
import { solarToLunar } from './lunar';

/** 跳过选项：为 true 时倒数只统计工作日 */
export interface CountdownSkip {
  holidays?: boolean;
  weekends?: boolean;
}

function parseYmd(dateStr: string): { y: number; m: number; d: number } {
  const [y, m, d] = dateStr.split('-').map(Number);
  return { y: y || 1970, m: m || 1, d: d || 1 };
}

function fmtUtcDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/**
 * 下一次「每年 month 月 day 日」。
 * 2/29 在平年不存在，要逐年往后找到真正的闰年，
 * 不能只跳一年（否则 2026 年看会得到 2027-03-01）。
 */
export function nextYearlyDate(fromDate: string, month: number, day: number): string {
  const { y: startY } = parseYmd(fromDate);
  let y = startY;
  let next = new Date(Date.UTC(y, month - 1, day));
  if (fmtUtcDate(next) < fromDate || next.getUTCMonth() + 1 !== month || next.getUTCDate() !== day) {
    if (fmtUtcDate(next) < fromDate) {
      y += 1;
      next = new Date(Date.UTC(y, month - 1, day));
    }
  }
  let guard = 0;
  while ((next.getUTCMonth() + 1 !== month || next.getUTCDate() !== day || fmtUtcDate(next) < fromDate) && guard++ < 20) {
    y += 1;
    next = new Date(Date.UTC(y, month - 1, day));
  }
  return fmtUtcDate(next);
}

/**
 * 下一次「每月 day 日」。
 * 没有这一天的月份直接跳过（如「每月31日」2 月没有，就找 3/31）。
 */
export function nextMonthlyDate(fromDate: string, day: number): string {
  const { y: startY, m: startM } = parseYmd(fromDate);
  let y = startY;
  let mi = startM - 1;
  let next = new Date(Date.UTC(y, mi, day));
  let guard = 0;
  while ((next.getUTCDate() !== day || fmtUtcDate(next) < fromDate) && guard++ < 36) {
    mi += 1;
    next = new Date(Date.UTC(y, mi, day));
  }
  return fmtUtcDate(next);
}

/** 下一次「每年农历 lunarMonth 月 lunarDay 日」（从 fromDate 起含当天） */
export function nextLunarYearlyDate(fromDate: string, lunarMonth: number, lunarDay: number): string {
  for (let i = 0; i < 420; i++) {
    const s = shiftDate(fromDate, i);
    try {
      const lunar = solarToLunar(s);
      if (lunar.month === lunarMonth && lunar.day === lunarDay && !lunar.isLeap) return s;
    } catch { /* continue */ }
  }
  return fromDate;
}

/** 下一次「每月农历 lunarDay 日」（从 fromDate 起含当天） */
export function nextLunarMonthlyDate(fromDate: string, lunarDay: number): string {
  // 覆盖连续小月（29天）+ 闰月情况，查 95 天确保能找到下一个大月三十
  for (let i = 0; i < 95; i++) {
    const s = shiftDate(fromDate, i);
    try {
      const lunar = solarToLunar(s);
      if (lunar.day === lunarDay && !lunar.isLeap) return s;
    } catch { /* continue */ }
  }
  return fromDate;
}

/** 下一次「每周 weekday（0=周日..6=周六）」（从 fromDate 起含当天） */
export function nextWeeklyDate(fromDate: string, weekday: number): string {
  const nowDay = getDayOfWeek(fromDate);
  let daysUntil = weekday - nowDay;
  if (daysUntil < 0) daysUntil += 7;
  return shiftDate(fromDate, daysUntil);
}

/** (fromDate, toDate] 区间（不含 fromDate、含 toDate）的工作日数 */
function workdaysAfter(fromDate: string, toDate: string, includeHolidays: boolean): number {
  if (toDate <= fromDate) return 0;
  return countWorkdaysBetween(shiftDate(fromDate, 1), toDate, { includeHolidays });
}

/** [fromDate, toDate) 区间（含 fromDate、不含 toDate）的工作日数 */
function workdaysBefore(fromDate: string, toDate: string, includeHolidays: boolean): number {
  if (toDate <= fromDate) return 0;
  return countWorkdaysBetween(fromDate, shiftDate(toDate, -1), { includeHolidays });
}

/** 12 种卡片预设颜色（与小程序一致） */
export const CARD_COLORS = [
  '#FF8C5A', // 珊瑚橙
  '#5BB5B0', // 青绿
  '#5B8BD0', // 天蓝
  '#96CEB4', // 薄荷绿
  '#DDA0DD', // 淡紫
  '#F59E0B', // 暖金
  '#EF4444', // 正红
  '#06B6D4', // 湖蓝
  '#84CC16', // 亮绿
  '#A855F7', // 紫罗兰
  '#FB923C', // 橘黄
  '#EC4899', // 粉红
];

/** 8 种边框颜色 */
export const BORDER_COLORS = [
  '#FF6B6B', '#4ECDC4', '#45B7D1', '#96CEB4',
  '#DDA0DD', '#F59E0B', '#FF8C5A', '#6366F1',
];

/** 星期文本 */
const WEEKDAY_NAMES = ['日', '一', '二', '三', '四', '五', '六'];

/** 计算距离下一次发生的天数（考虑重复规则、农历重复；skip 开启时只统计工作日） */
export function calcDays(
  targetDate: string,
  repeat?: CountdownRepeat,
  skip?: CountdownSkip,
  calendarType: CalendarType = 'solar',
  referenceToday?: string,
  lang: AppLanguage = getCurrentLanguage(),
): { days: number; isPast: boolean; label: string; nextDate: string } {
  const todayStr = referenceToday || today();
  const skipActive = !!(skip?.holidays || skip?.weekends);
  const includeHolidays = !!skip?.holidays;
  const { m: tMonth, d: tDay } = parseYmd(targetDate);

  let nextDate = targetDate;

  // 对于重复事件，始终计算从 todayStr 起的下一次发生日期（含当天）
  if (repeat === 'yearly') {
    if (calendarType === 'lunar') {
      try {
        const lunar = solarToLunar(targetDate);
        nextDate = nextLunarYearlyDate(todayStr, lunar.month, lunar.day);
      } catch {
        nextDate = nextYearlyDate(todayStr, tMonth, tDay);
      }
    } else {
      nextDate = nextYearlyDate(todayStr, tMonth, tDay);
    }
  } else if (repeat === 'monthly') {
    if (calendarType === 'lunar') {
      try {
        const lunar = solarToLunar(targetDate);
        nextDate = nextLunarMonthlyDate(todayStr, lunar.day);
      } catch {
        nextDate = nextMonthlyDate(todayStr, tDay);
      }
    } else {
      nextDate = nextMonthlyDate(todayStr, tDay);
    }
  } else if (repeat === 'weekly') {
    nextDate = nextWeeklyDate(todayStr, getDayOfWeek(targetDate));
  }

  const diff = diffDays(todayStr, nextDate);
  const unitFor = (n: number) =>
    skipActive
      ? translate(n === 1 ? 'countdown.unitWorkday' : 'countdown.unitWorkdays', undefined, lang)
      : translate(n === 1 ? 'countdown.unitDay' : 'countdown.unitDays', undefined, lang);

  if (diff === 0) {
    return { days: 0, isPast: false, label: translate('countdown.todayLabel', undefined, lang), nextDate };
  }
  if (diff > 0) {
    // 未来：跳过模式只统计 (今天, 目标日] 区间的工作日
    const days = skipActive ? workdaysAfter(todayStr, nextDate, includeHolidays) : diff;
    return {
      days,
      isPast: false,
      label: translate('countdown.futureLabel', { days, unit: unitFor(days) }, lang),
      nextDate,
    };
  }
  // 已过（仅不重复）：跳过模式只统计 [目标日, 今天) 区间的工作日
  const days = skipActive ? workdaysBefore(nextDate, todayStr, includeHolidays) : Math.abs(diff);
  return {
    days,
    isPast: true,
    label: translate('countdown.pastLabel', { days, unit: unitFor(days) }, lang),
    nextDate,
  };
}

/** 获取下一次发生日期（用于表单保存时构造 targetDate） */
export function getNextOccurrence(
  dateStr: string,
  repeat: CountdownRepeat,
  calendarType: CalendarType = 'solar',
  referenceToday?: string,
): string {
  if (!repeat || repeat === 'none') return dateStr;
  const result = calcDays(dateStr, repeat, undefined, calendarType, referenceToday);
  return result.nextDate;
}

/** 判断下一次发生是否是明天 */
export function isTomorrow(
  targetDate: string,
  repeat?: CountdownRepeat,
  calendarType: CalendarType = 'solar',
  referenceToday?: string,
): boolean {
  if (!targetDate) return false;
  const todayStr = referenceToday || today();
  if (repeat && repeat !== 'none') {
    const { days, isPast } = calcDays(targetDate, repeat, undefined, calendarType, todayStr);
    return !isPast && days === 1;
  }
  return diffDays(todayStr, targetDate) === 1;
}

/** 重复类型文本 */
export function formatRepeat(
  r: CountdownRepeat,
  lang: AppLanguage = getCurrentLanguage(),
): string {
  const map: Record<CountdownRepeat, string> = {
    none: translate('countdown.repeatNone', undefined, lang),
    weekly: translate('countdown.repeatWeekly', undefined, lang),
    monthly: translate('countdown.repeatMonthly', undefined, lang),
    yearly: translate('countdown.repeatYearly', undefined, lang),
  };
  return map[r];
}

/** 格式化日期 YYYY-MM-DD → YYYY.MM.DD */
export function formatCountdownDate(dateStr: string): string {
  return dateStr.replace(/-/g, '.');
}

/** 获取星期名称 */
export function getWeekdayName(
  dateStr: string,
  lang: AppLanguage = getCurrentLanguage(),
): string {
  if (lang === 'en') {
    return getLocalizedWeekday(getDayOfWeek(dateStr), 'en');
  }
  return '星期' + WEEKDAY_NAMES[getDayOfWeek(dateStr)];
}

/** 公历某月最大合法天数（2 月含闰年 29 日，绝不允许选 30/31 日） */
export function maxSolarDayForMonth(month: number): number {
  if (month === 2) return 29;
  if (month === 4 || month === 6 || month === 9 || month === 11) return 30;
  return 31;
}
