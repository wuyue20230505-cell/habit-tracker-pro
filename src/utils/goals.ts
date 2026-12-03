// 目标工具函数（全程采用 UTC 整数天差，免疫夏令时 DST 偏移；GoalCategory 统一使用稳定英文键）

import type {
  AppLanguage,
  CanonicalGoalCategory,
  Goal,
  GoalCategory,
  GoalEvent,
  GoalMode,
  LegacyGoalCategory,
} from '../types';
import { getCurrentLanguage, translate, type TranslationKey } from '../i18n';
import { diffDays, today } from './date';

export const GOAL_CATEGORY_KEYS: readonly CanonicalGoalCategory[] = [
  'study', 'health', 'finance', 'life',
  'smoking', 'diet', 'sleep', 'phone', 'spending',
  'quit', 'other',
];

export const BUILD_CATEGORY_KEYS: readonly CanonicalGoalCategory[] = [
  'study', 'health', 'finance', 'life', 'other',
];

export const QUIT_CATEGORY_KEYS: readonly CanonicalGoalCategory[] = [
  'smoking', 'diet', 'sleep', 'phone', 'spending', 'other',
];

const LEGACY_TO_CANONICAL: Record<LegacyGoalCategory, CanonicalGoalCategory> = {
  '学习': 'study',
  '健康': 'health',
  '财务': 'finance',
  '生活': 'life',
  '烟酒': 'smoking',
  '饮食': 'diet',
  '熬夜': 'sleep',
  '手机': 'phone',
  '消费': 'spending',
  '戒除': 'quit',
  '其他': 'other',
};

const CANONICAL_TO_LEGACY: Record<CanonicalGoalCategory, LegacyGoalCategory> = {
  study: '学习',
  health: '健康',
  finance: '财务',
  life: '生活',
  smoking: '烟酒',
  diet: '饮食',
  sleep: '熬夜',
  phone: '手机',
  spending: '消费',
  quit: '戒除',
  other: '其他',
};

const CANONICAL_SET = new Set<string>(GOAL_CATEGORY_KEYS);

/** 无损规范化目标分类：英文稳定键直接保留，旧版中文自动映射为对应英文键，未知值回退 other */
export function normalizeGoalCategory(raw: unknown): CanonicalGoalCategory {
  if (typeof raw !== 'string') return 'other';
  const trimmed = raw.trim();
  if (CANONICAL_SET.has(trimmed)) return trimmed as CanonicalGoalCategory;
  if (trimmed in LEGACY_TO_CANONICAL) {
    return LEGACY_TO_CANONICAL[trimmed as LegacyGoalCategory];
  }
  return 'other';
}

/** 导出回微信小程序时将英文分类键转回中文，确保双向兼容 */
export function toLegacyGoalCategory(category: GoalCategory): LegacyGoalCategory {
  return CANONICAL_TO_LEGACY[normalizeGoalCategory(category)];
}

export const CATEGORY_COLORS: Record<CanonicalGoalCategory, string> = {
  study: '#6366f1',
  health: '#10b981',
  finance: '#f59e0b',
  life: '#ec4899',
  smoking: '#ef4444',
  diet: '#f97316',
  sleep: '#6366f1',
  phone: '#06b6d4',
  spending: '#ec4899',
  quit: '#ef4444',
  other: '#8b5cf6',
};

export function getCategoryColor(category: GoalCategory): string {
  return CATEGORY_COLORS[normalizeGoalCategory(category)];
}

export function getGoalCategoryLabel(
  category: GoalCategory,
  lang: AppLanguage = getCurrentLanguage(),
): string {
  const key = normalizeGoalCategory(category);
  return translate(`goalCat.${key}` as TranslationKey, undefined, lang);
}

// 励志名人名言 —— 目标完成时随机展示
export const QUOTES = [
  '不积跬步，无以至千里。—— 荀子',
  '千里之行，始于足下。—— 老子',
  '世上无难事，只要肯登攀。—— 毛泽东',
  '坚持就是胜利。',
  '每一个伟大的成就都始于一个决定去尝试。',
  '成功的秘诀在于坚持自己的目标。',
  '自律给我自由。',
  '种一棵树最好的时间是十年前，其次是现在。',
  '每天进步一点点，终将抵达远方。',
  '不是因为看到希望才坚持，而是坚持了才看到希望。',
  '你的日积月累，终会成为别人的望尘莫及。',
  '优秀是一种习惯。—— 亚里士多德',
  '天行健，君子以自强不息。—— 《周易》',
  '宝剑锋从磨砺出，梅花香自苦寒来。',
  '只要功夫深，铁杵磨成针。',
];

export const QUOTES_EN = [
  'A journey of a thousand miles begins with a single step. — Lao Tzu',
  'We are what we repeatedly do. Excellence, then, is not an act, but a habit. — Aristotle',
  'Small daily improvements over time lead to stunning results.',
  'Discipline equals freedom.',
  'The best time to plant a tree was 20 years ago. The second best time is now.',
  'Success is the sum of small efforts, repeated day in and day out.',
  'Consistency beats intensity every single time.',
  'You do not rise to the level of your goals. You fall to the level of your systems.',
  'Every great accomplishment starts with the decision to try.',
  'Stay patient and trust the compounding power of daily action.',
];

export function getRandomQuote(lang: AppLanguage = getCurrentLanguage()): string {
  const pool = lang === 'en' ? QUOTES_EN : QUOTES;
  return pool[Math.floor(Math.random() * pool.length)];
}

export function goalMode(g: Goal): GoalMode {
  return g.mode ?? 'build';
}

export function isQuitGoal(g: Goal): boolean {
  return goalMode(g) !== 'build';
}

export function sortedGoalEvents(g: Goal): GoalEvent[] {
  return [...(g.events ?? [])].sort((a, b) => a.date.localeCompare(b.date));
}

/** 去重后的破戒/超限日期（升序） */
export function goalEventDates(g: Goal): string[] {
  return [...new Set(sortedGoalEvents(g).map((e) => e.date))].sort();
}

/** 连续戒除的当前连续天数：开始当天算第 1 天，破戒当天算 0 */
export function quitStreakDays(g: Goal, refToday?: string): number {
  const t = refToday || today();
  if (t < g.startDate) return 0;
  const dates = goalEventDates(g);
  if (dates.length === 0) return diffDays(g.startDate, t) + 1;
  const last = dates[dates.length - 1];
  if (t <= last) return 0;
  return diffDays(last, t);
}

export function quitLongestStreak(g: Goal, refToday?: string): number {
  const t = refToday || today();
  if (t < g.startDate) return 0;
  const dates = goalEventDates(g).filter((d) => d >= g.startDate && d <= t);
  let longest = 0;
  let anchor = g.startDate;
  for (const d of dates) {
    longest = Math.max(longest, diffDays(anchor, d));
    anchor = d;
  }
  if (dates.length === 0) {
    longest = Math.max(longest, diffDays(anchor, t) + 1);
  } else {
    longest = Math.max(longest, diffDays(anchor, t));
  }
  return longest;
}

export function relapseCount(g: Goal): number {
  return goalEventDates(g).length;
}

/** 限额型：周期内已用次数（同一天只算 1 次） */
export function quotaUsed(g: Goal, refToday?: string): number {
  const t = refToday || today();
  const dates = new Set(
    (g.events ?? [])
      .filter((e) => e.date >= g.startDate && e.date <= t && (!g.endDate || e.date <= g.endDate))
      .map((e) => e.date),
  );
  return dates.size;
}

export function quotaRemaining(g: Goal, refToday?: string): number {
  return Math.max(0, g.targetValue - quotaUsed(g, refToday));
}

export function quotaOver(g: Goal, refToday?: string): number {
  return Math.max(0, quotaUsed(g, refToday) - g.targetValue);
}

export function quotaPeriodDays(g: Goal): number {
  if (!g.endDate) return 0;
  return Math.max(0, diffDays(g.startDate, g.endDate) + 1);
}

export function quotaElapsedDays(g: Goal, refToday?: string): number {
  const t = refToday || today();
  if (!g.endDate) return Math.max(0, diffDays(g.startDate, t) + 1);
  const end = t > g.endDate ? g.endDate : t;
  if (end < g.startDate) return 0;
  return Math.max(0, diffDays(g.startDate, end) + 1);
}

export function quotaLongestGap(g: Goal, refToday?: string): number {
  const t = refToday || today();
  const end = g.endDate && t > g.endDate ? g.endDate : t;
  if (end < g.startDate) return 0;
  const dates = goalEventDates(g).filter(
    (d) => d >= g.startDate && d <= end && (!g.endDate || d <= g.endDate),
  );
  let longest = 0;
  let anchor = g.startDate;
  for (const d of dates) {
    longest = Math.max(longest, diffDays(anchor, d));
    anchor = d;
  }
  return Math.max(longest, diffDays(anchor, end));
}

/** 统一取「当前值」：养成=手填，连续=连续天数，限额=已用次数 */
export function goalCurrentValue(g: Goal, refToday?: string): number {
  const mode = goalMode(g);
  if (mode === 'quit-streak') return quitStreakDays(g, refToday);
  if (mode === 'quit-quota') return quotaUsed(g, refToday);
  return g.currentValue;
}

export function goalProgress(g: Goal, refToday?: string): number {
  const mode = goalMode(g);
  if (mode === 'quit-quota' && g.targetValue === 0) {
    if (quotaUsed(g, refToday) > 0) return 100;
    return g.status === 'completed' && goalMet(g) ? 100 : 0;
  }
  if (g.targetValue <= 0) return 0;
  return Math.min(100, Math.round((goalCurrentValue(g, refToday) / g.targetValue) * 100));
}

/** 量词：连续型固定「天 / days」，限额型固定「次 / times」 */
export function goalUnit(g: Goal, lang: AppLanguage = getCurrentLanguage()): string {
  const mode = goalMode(g);
  if (mode === 'quit-streak') return translate('common.days', undefined, lang);
  if (mode === 'quit-quota') return translate('common.times', undefined, lang);
  return g.unit;
}

export function goalModeLabel(g: Goal, lang: AppLanguage = getCurrentLanguage()): string {
  const mode = goalMode(g);
  if (mode === 'quit-streak') return translate('goal.modeQuitStreak', undefined, lang);
  if (mode === 'quit-quota') return translate('goal.modeQuitQuota', undefined, lang);
  return translate('goal.modeBuild', undefined, lang);
}

export function goalEventActionLabel(g: Goal, lang: AppLanguage = getCurrentLanguage()): string {
  return goalMode(g) === 'quit-streak'
    ? translate('goal.actionRelapse', undefined, lang)
    : translate('goal.actionLogOnce', undefined, lang);
}

/** 目标是否真正达成（限额型超支结束不算达成） */
export function goalMet(g: Goal): boolean {
  return g.status === 'completed' && g.outcome !== 'exceeded';
}

/** 惰性结算：连续型达标即完成；限额型到期后按已用次数判定 */
export function evaluateGoal(g: Goal, refToday?: string): Goal {
  if (g.status !== 'active') return g;
  const t = refToday || today();
  const mode = goalMode(g);
  if (mode === 'quit-streak') {
    if (g.targetValue > 0 && quitStreakDays(g, t) >= g.targetValue) {
      const nowIso = new Date().toISOString();
      return { ...g, status: 'completed', completedAt: nowIso, updatedAt: nowIso, outcome: 'met' };
    }
    return g;
  }
  if (mode === 'quit-quota') {
    if (!g.endDate || t <= g.endDate) return g;
    const met = quotaUsed(g, t) <= g.targetValue;
    const nowIso = new Date().toISOString();
    return {
      ...g,
      status: 'completed',
      completedAt: nowIso,
      updatedAt: nowIso,
      outcome: met ? 'met' : 'exceeded',
    };
  }
  return g;
}

export function isOverdue(g: Goal, refToday?: string): boolean {
  return g.status === 'active' && !!g.endDate && g.endDate < (refToday || today());
}

export function formatGoalRange(g: Goal, lang: AppLanguage = getCurrentLanguage()): string {
  // 跨年时保留年份，与小程序一致
  const sameYear = !g.endDate || g.startDate.slice(0, 4) === g.endDate.slice(0, 4);
  const fmt = (s: string) => (sameYear ? s.slice(5) : s);
  const start = fmt(g.startDate);
  return g.endDate ? `${start} ~ ${fmt(g.endDate)}` : translate('goal.rangeOpen', { start }, lang);
}
