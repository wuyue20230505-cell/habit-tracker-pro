// 统计口径与成就计算纯函数（便于单测覆盖，杜绝月/年分母失真与成就倒扣）

import type { Checkin, Habit, WeekStartDay } from '../types';
import {
  daysBetween,
  daysInMonth,
  getWeekRange,
  shiftDate,
  toLocalDateString,
} from './date';
import { isHabitScheduledOnDate } from './habitSchedule';
import { buildSkipPredicate, calcLongestStreak } from './streak';

export interface PeriodCompletionStats {
  target: number;
  done: number;
  rate: number;
}

/** 习惯在指定区间 [periodStart, periodEnd] 内从创建日算起的有效应打卡目标（排除非计划日与请假日） */
export function calcPeriodCompletionStats(
  activeHabits: Habit[],
  checkins: Checkin[],
  periodStart: string,
  periodEnd: string,
): PeriodCompletionStats {
  if (activeHabits.length === 0 || periodEnd < periodStart) {
    return { target: 0, done: 0, rate: 0 };
  }

  let target = 0;
  let done = 0;

  for (const h of activeHabits) {
    const cap = Math.max(1, h.dailyGoal ?? 1);
    const createdLocal = h.createdAt ? toLocalDateString(h.createdAt) : periodStart;
    const effectiveStart = createdLocal > periodStart ? createdLocal : periodStart;

    const byDate = new Map<string, number>();
    const leaveDates = new Set<string>();
    for (const c of checkins) {
      if (c.habitId === h.id && c.date >= periodStart && c.date <= periodEnd) {
        if (c.skipped) {
          leaveDates.add(c.date);
        } else {
          byDate.set(c.date, (byDate.get(c.date) || 0) + 1);
        }
      }
    }
    byDate.forEach((cnt) => {
      done += Math.min(cnt, cap);
    });

    if (effectiveStart > periodEnd) continue;

    const skip = buildSkipPredicate(h);
    const f = h.frequency;

    if (f.type === 'daily' || f.type === 'weekdays') {
      const dates = daysBetween(effectiveStart, periodEnd);
      const requiredDays = dates.filter((d) => !(skip && skip(d)) && !leaveDates.has(d)).length;
      target += requiredDays * cap;
    } else if (f.type === 'weekly') {
      const dates = daysBetween(effectiveStart, periodEnd);
      const spanDays = Math.max(0, dates.filter((d) => !leaveDates.has(d)).length);
      // 按有效天数占周比例折算，但不超过有效天数上限
      const expectedDays = Math.min(spanDays, (f.count * spanDays) / 7);
      target += expectedDays * cap;
    } else {
      // monthly：按所跨自然月分别按有效天数比例折算
      let cursor = effectiveStart;
      let expectedDays = 0;
      while (cursor <= periodEnd) {
        const monthPrefix = cursor.slice(0, 7);
        const totalInMonth = daysInMonth(cursor);
        const monthLast = `${monthPrefix}-${String(totalInMonth).padStart(2, '0')}`;
        const segEnd = monthLast < periodEnd ? monthLast : periodEnd;
        const segDates = daysBetween(cursor, segEnd);
        const segDays = Math.max(0, segDates.filter((d) => !leaveDates.has(d)).length);
        expectedDays += Math.min(segDays, (f.count * segDays) / totalInMonth);
        cursor = shiftDate(segEnd, 1);
      }
      target += expectedDays * cap;
    }
  }

  const roundedTarget = Math.round(target);
  const rate = target > 0 ? Math.min(100, Math.round((done / target) * 100)) : 0;
  return { target: roundedTarget, done, rate };
}

/** 历史所有习惯的最长连续天数（永不因断签或归档倒扣） */
export function calcAllTimeLongestStreak(habits: Habit[], checkins: Checkin[]): number {
  return habits.reduce(
    (max, h) =>
      Math.max(
        max,
        calcLongestStreak(checkins, h.id, buildSkipPredicate(h), h.dailyGoal ?? 1),
      ),
    0,
  );
}

/**
 * 历史是否曾达成过至少一个「周全勤」（任意自然周 7 天均满足当时全部活跃习惯的应打卡要求）
 * 永不因换周清零或后续断签倒扣已解锁成就；尊重每周起始日、指定周几与请假护连击。
 */
export function hasHistoricalPerfectWeek(
  habits: Habit[],
  checkins: Checkin[],
  todayStr: string,
  weekStartsOn: WeekStartDay = 'monday',
): boolean {
  if (habits.length === 0 || checkins.length === 0) return false;

  // 按 habitId + date 聚合真实打卡次数与请假集合
  const countMap = new Map<string, number>();
  const leaveSet = new Set<string>();
  let earliestDate = '';
  for (const c of checkins) {
    if (c.date > todayStr) continue;
    const key = `${c.habitId}__${c.date}`;
    if (c.skipped) {
      leaveSet.add(key);
      continue;
    }
    if (!earliestDate || c.date < earliestDate) earliestDate = c.date;
    countMap.set(key, (countMap.get(key) || 0) + 1);
  }
  if (!earliestDate) return false;

  const habitMeta = habits.map((h) => ({
    habit: h,
    cap: Math.max(1, h.dailyGoal ?? 1),
    createdLocal: h.createdAt ? toLocalDateString(h.createdAt) : earliestDate,
    skip: buildSkipPredicate(h),
  }));

  // 对齐到 earliestDate 所在周起始日
  let weekStart = getWeekRange(earliestDate, weekStartsOn).start;

  let guard = 0;
  while (weekStart <= todayStr && guard++ < 600) {
    const weekEnd = shiftDate(weekStart, 6);
    if (weekEnd <= todayStr) {
      let perfectDays = 0;
      let weekHasCheckin = false;
      for (let i = 0; i < 7; i++) {
        const d = shiftDate(weekStart, i);
        // 当天已存在的活跃习惯（若某习惯已被归档则不强制拖累历史；若全归档则回退按全部习惯看）
        const activeAtDay = habitMeta.filter((m) => !m.habit.archived && m.createdLocal <= d);
        const targetList = activeAtDay.length > 0
          ? activeAtDay
          : habitMeta.filter((m) => m.createdLocal <= d);
        if (targetList.length === 0) break;

        const allDone = targetList.every((m) => {
          const key = `${m.habit.id}__${d}`;
          const cnt = countMap.get(key) || 0;
          if (cnt > 0) weekHasCheckin = true;
          if (leaveSet.has(key)) return true;
          if (m.habit.frequency.type === 'weekdays' && !isHabitScheduledOnDate(m.habit, d)) return true;
          if (m.habit.frequency.type === 'daily' && m.skip && m.skip(d)) return true;
          return cnt >= m.cap;
        });
        if (allDone) perfectDays++;
      }
      // 整周全为法定假日/请假且 0 次打卡不误判为周全勤
      if (perfectDays >= 7 && weekHasCheckin) return true;
    }
    weekStart = shiftDate(weekStart, 7);
  }

  return false;
}

/** 计算指定日期的计划内习惯完成数与分母（与打卡页今日进度一致，排除非计划日） */
export function calcDayScheduledProgress(
  activeHabits: Habit[],
  checkins: Checkin[],
  dateStr: string,
): { done: number; scheduled: number } {
  const scheduledHabits = activeHabits.filter((h) => isHabitScheduledOnDate(h, dateStr));
  if (scheduledHabits.length === 0) return { done: 0, scheduled: 0 };

  const counts = new Map<string, number>();
  for (const c of checkins) {
    if (!c.skipped && c.date === dateStr) {
      counts.set(c.habitId, (counts.get(c.habitId) || 0) + 1);
    }
  }

  let done = 0;
  for (const h of scheduledHabits) {
    const cap = Math.max(1, h.dailyGoal ?? 1);
    if ((counts.get(h.id) || 0) >= cap) done++;
  }
  return { done, scheduled: scheduledHabits.length };
}

/** 计算本周战报（排除请假误计次数，全勤天尊重习惯创建日、指定周几与请假护连击） */
export function calcWeekReport(
  activeHabits: Habit[],
  checkins: Checkin[],
  weekStart: string,
  weekEnd: string,
  todayStr: string,
): { total: number; activeDays: number; perfectDays: number } {
  const countMap = new Map<string, number>();
  const skippedSet = new Set<string>();
  const activeDateSet = new Set<string>();
  let total = 0;

  for (const c of checkins) {
    if (c.date < weekStart || c.date > weekEnd) continue;
    const key = `${c.habitId}__${c.date}`;
    if (c.skipped) {
      skippedSet.add(key);
      continue;
    }
    total++;
    activeDateSet.add(c.date);
    countMap.set(key, (countMap.get(key) || 0) + 1);
  }

  let perfectDays = 0;
  if (activeHabits.length > 0) {
    const habitMeta = activeHabits.map((h) => ({
      habit: h,
      cap: Math.max(1, h.dailyGoal ?? 1),
      createdLocal: h.createdAt ? toLocalDateString(h.createdAt) : weekStart,
    }));

    for (let i = 0; i < 7; i++) {
      const d = shiftDate(weekStart, i);
      if (d > todayStr) break;
      const existingOnDay = habitMeta.filter((m) => m.createdLocal <= d);
      if (existingOnDay.length === 0) continue;

      let dayHasCheckin = false;
      const all = existingOnDay.every((m) => {
        const key = `${m.habit.id}__${d}`;
        const cnt = countMap.get(key) || 0;
        if (cnt > 0) dayHasCheckin = true;
        if (skippedSet.has(key)) return true;
        if (!isHabitScheduledOnDate(m.habit, d)) return true;
        return cnt >= m.cap;
      });
      if (all && dayHasCheckin) perfectDays++;
    }
  }

  return { total, activeDays: activeDateSet.size, perfectDays };
}
