// 习惯排期（指定星期几 / 节假日跳过）与早中晚时段分组纯函数

import type { AppLanguage, Frequency, Habit, TimeOfDay } from '../types';
import { getCurrentLanguage, translate, type TranslationKey } from '../i18n';
import { getDayOfWeek, getWeekdayName } from './date';
import { isStatutoryHoliday, isWeekend, isWeekendRest } from './holidays';

export const DEFAULT_WEEKDAYS = [1, 2, 3, 4, 5];

export const WEEKDAY_SHORT_NAMES: Record<number, string> = {
  0: '周日',
  1: '周一',
  2: '周二',
  3: '周三',
  4: '周四',
  5: '周五',
  6: '周六',
};

export const WEEKDAY_SINGLE_NAMES: Record<number, string> = {
  0: '日',
  1: '一',
  2: '二',
  3: '三',
  4: '四',
  5: '五',
  6: '六',
};

export function getWeekdaySingleLabel(dow: number, lang: AppLanguage = getCurrentLanguage()): string {
  if (lang === 'en') return getWeekdayName(dow, 'en');
  return WEEKDAY_SINGLE_NAMES[dow] ?? '';
}

export const TIME_OF_DAY_OPTIONS: {
  key: TimeOfDay;
  label: string;
  icon: string;
  hint: string;
}[] = [
  { key: 'morning', label: '早晨', icon: '🌅', hint: '晨间开启' },
  { key: 'afternoon', label: '下午', icon: '☀️', hint: '午后专注' },
  { key: 'evening', label: '夜晚', icon: '🌙', hint: '睡前收尾' },
  { key: 'anytime', label: '随时', icon: '✨', hint: '全天任意时段' },
];

export const TIME_OF_DAY_META: Record<TimeOfDay, { label: string; icon: string }> = {
  morning: { label: '早晨', icon: '🌅' },
  afternoon: { label: '下午', icon: '☀️' },
  evening: { label: '夜晚', icon: '🌙' },
  anytime: { label: '随时', icon: '✨' },
};

export function getTimeOfDayOptions(lang: AppLanguage = getCurrentLanguage()): {
  key: TimeOfDay;
  label: string;
  icon: string;
  hint: string;
}[] {
  return TIME_OF_DAY_OPTIONS.map((opt) => ({
    key: opt.key,
    icon: opt.icon,
    label: translate(`tod.${opt.key}` as TranslationKey, undefined, lang),
    hint: translate(`tod.${opt.key}Hint` as TranslationKey, undefined, lang),
  }));
}

export function getTimeOfDayMeta(
  tod: TimeOfDay,
  lang: AppLanguage = getCurrentLanguage(),
): { label: string; icon: string } {
  return {
    icon: TIME_OF_DAY_META[tod].icon,
    label: translate(`tod.${tod}` as TranslationKey, undefined, lang),
  };
}

/** 清洗星期数组（仅保留 0..6 的唯一整数，按周一到周日逻辑升序；空时回退工作日） */
export function normalizeWeekdays(raw?: unknown): number[] {
  if (!Array.isArray(raw)) return [...DEFAULT_WEEKDAYS];
  const set = new Set<number>();
  for (const item of raw) {
    const n = typeof item === 'number' ? item : Number(item);
    if (Number.isInteger(n) && n >= 0 && n <= 6) {
      set.add(n);
    }
  }
  if (set.size === 0) return [...DEFAULT_WEEKDAYS];
  // 按 1..6, 0 (周一到周日) 排序，方便文案阅读
  return [...set].sort((a, b) => (a === 0 ? 7 : a) - (b === 0 ? 7 : b));
}

/** 读取习惯的目标星期几（兼容 habit.targetWeekdays 与 frequency.days） */
export function getHabitWeekdays(
  habit?: Pick<Habit, 'frequency' | 'targetWeekdays'> | null,
): number[] {
  if (!habit || habit.frequency.type !== 'weekdays') return [];
  const raw =
    Array.isArray(habit.targetWeekdays) && habit.targetWeekdays.length > 0
      ? habit.targetWeekdays
      : habit.frequency.days;
  return normalizeWeekdays(raw);
}

/** 判断某习惯在指定日期是否为“计划打卡日” */
export function isHabitScheduledOnDate(
  habit: Pick<Habit, 'frequency' | 'targetWeekdays' | 'excludeHolidays' | 'excludeWeekends'>,
  dateStr: string,
): boolean {
  if (habit.frequency.type === 'weekdays') {
    const days = getHabitWeekdays(habit);
    return days.includes(getDayOfWeek(dateStr));
  }
  if (habit.frequency.type === 'daily') {
    if (habit.excludeHolidays && isStatutoryHoliday(dateStr)) return false;
    // 仅开启 excludeWeekends（例如英文版 Skip Weekends）时直接按纯周六日跳过，不受中国调休补班影响
    if (habit.excludeWeekends && (habit.excludeHolidays ? isWeekendRest(dateStr) : isWeekend(dateStr))) {
      return false;
    }
    return true;
  }
  // weekly / monthly 灵活安排，每天都可显示在今日计划里
  return true;
}

/** 格式化习惯频率文案 */
export function formatFrequencyLabel(
  habit: Pick<Habit, 'frequency' | 'targetWeekdays'>,
  lang: AppLanguage = getCurrentLanguage(),
): string {
  const f: Frequency = habit.frequency;
  if (f.type === 'daily') return translate('freq.labelDaily', undefined, lang);
  if (f.type === 'weekly') {
    return f.count === 1
      ? translate('freq.labelWeeklyOne', undefined, lang)
      : translate('freq.labelWeekly', { count: f.count }, lang);
  }
  if (f.type === 'monthly') {
    return f.count === 1
      ? translate('freq.labelMonthlyOne', undefined, lang)
      : translate('freq.labelMonthly', { count: f.count }, lang);
  }
  const days = getHabitWeekdays(habit);
  if (days.length === 7) return translate('freq.labelDaily', undefined, lang);
  const key = days.join(',');
  if (key === '1,2,3,4,5') return translate('freq.labelWorkdays', undefined, lang);
  if (key === '6,0') return translate('freq.labelWeekends', undefined, lang);
  const sep = lang === 'en' ? ', ' : '、';
  const joined = days.map((d) => getWeekdaySingleLabel(d, lang)).join(sep);
  return translate('freq.labelWeekdays', { days: joined }, lang);
}

export function getHabitTimeOfDay(habit?: Pick<Habit, 'timeOfDay'> | null): TimeOfDay {
  const t = habit?.timeOfDay;
  if (t === 'morning' || t === 'afternoon' || t === 'evening' || t === 'anytime') {
    return t;
  }
  return 'anytime';
}

export function groupHabitsByTimeOfDay(
  habits: Habit[],
  lang: AppLanguage = getCurrentLanguage(),
): {
  key: TimeOfDay;
  label: string;
  icon: string;
  habits: Habit[];
}[] {
  const buckets: Record<TimeOfDay, Habit[]> = {
    morning: [],
    afternoon: [],
    evening: [],
    anytime: [],
  };
  for (const h of habits) {
    buckets[getHabitTimeOfDay(h)].push(h);
  }
  return getTimeOfDayOptions(lang)
    .filter((opt) => buckets[opt.key].length > 0)
    .map((opt) => ({
      key: opt.key,
      label: opt.label,
      icon: opt.icon,
      habits: buckets[opt.key],
    }));
}
