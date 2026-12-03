// 习惯全年 365 天 GitHub 热力图与打卡心得时间轴纯函数

import type { AppLanguage, Checkin, Habit, WeekStartDay } from '../types';
import { getCurrentLanguage } from '../i18n';
import { getMonthName, getWeekRange, shiftDate } from './date';
import { isHabitScheduledOnDate } from './habitSchedule';
import { calcPeriodCompletionStats } from './stats';

export interface HeatmapCell {
  date: string;
  count: number;
  goal: number;
  ratio: number;
  level: 0 | 1 | 2 | 3 | 4;
  skipped: boolean;
  unscheduled: boolean;
  notes: string[];
  isFuture: boolean;
  isToday: boolean;
}

export interface HeatmapMonthLabel {
  weekIndex: number;
  label: string;
}

export interface YearHeatmapData {
  weeks: HeatmapCell[][];
  monthLabels: HeatmapMonthLabel[];
  activeDaysCount: number;
  skippedDaysCount: number;
  startDate: string;
  endDate: string;
}

export interface NoteTimelineItem {
  id: string;
  date: string;
  note: string;
  skipped: boolean;
  countOnDate: number;
}

/** 计算当日热力等级（0..4），按当日完成次数/dailyGoal 比例分级 */
export function calcHeatmapLevel(count: number, goal: number): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0) return 0;
  const ratio = count / Math.max(1, goal);
  if (ratio >= 1) return 4;
  if (ratio >= 0.67) return 3;
  if (ratio >= 0.34) return 2;
  return 1;
}

/**
 * 构建以 endDateStr 为终点的全年（覆盖至少 365 天，约 53 周）热力图网格：
 * - 每列 7 天，行序严格对齐 weekStartsOn（周一或周日起始）；
 * - 未来日期标记 isFuture=true；
 * - 请假日标记 skipped=true，便于在热力图用特殊琥珀色区分。
 */
export function buildYearHeatmapData(
  habit: Habit,
  checkins: Checkin[],
  endDateStr: string,
  weekStartsOn: WeekStartDay = 'monday',
  lang: AppLanguage = getCurrentLanguage(),
): YearHeatmapData {
  const goal = Math.max(1, habit.dailyGoal ?? 1);
  const { start: currentWeekStart, end: currentWeekEnd } = getWeekRange(endDateStr, weekStartsOn);
  // 含本周共 53 列 = 371 天，保证覆盖完整 365 天且首尾按周对齐
  const gridStart = shiftDate(currentWeekStart, -52 * 7);

  const countMap = new Map<string, number>();
  const skippedSet = new Set<string>();
  const noteMap = new Map<string, string[]>();

  for (const c of checkins) {
    if (c.habitId !== habit.id) continue;
    if (c.date < gridStart || c.date > currentWeekEnd) continue;
    if (c.skipped) {
      skippedSet.add(c.date);
    } else {
      countMap.set(c.date, (countMap.get(c.date) || 0) + 1);
    }
    const trimmed = c.note?.trim();
    if (trimmed) {
      const arr = noteMap.get(c.date) || [];
      arr.push(trimmed);
      noteMap.set(c.date, arr);
    }
  }

  const weeks: HeatmapCell[][] = [];
  const monthLabels: HeatmapMonthLabel[] = [];
  let lastMonth = '';
  let lastLabelWeek = -4;
  let activeDaysCount = 0;
  let skippedDaysCount = 0;

  for (let w = 0; w < 53; w++) {
    const col: HeatmapCell[] = [];
    for (let row = 0; row < 7; row++) {
      const date = shiftDate(gridStart, w * 7 + row);
      const isFuture = date > endDateStr;
      const count = isFuture ? 0 : (countMap.get(date) || 0);
      const skipped = !isFuture && skippedSet.has(date);
      const unscheduled = !isHabitScheduledOnDate(habit, date);
      const ratio = Math.min(1, count / goal);
      const level = calcHeatmapLevel(count, goal);
      const notes = isFuture ? [] : (noteMap.get(date) || []);

      if (count > 0) activeDaysCount++;
      if (skipped) skippedDaysCount++;

      col.push({
        date,
        count,
        goal,
        ratio,
        level,
        skipped,
        unscheduled,
        notes,
        isFuture,
        isToday: date === endDateStr,
      });
    }
    weeks.push(col);

    // 月份标签：优先取该列第 1 天或包含 1 号的那一天所在月份，并防重叠
    const firstOfMonth = col.find((c) => !c.isFuture && c.date.endsWith('-01'));
    const anchor = firstOfMonth || col[0];
    const ym = anchor.date.slice(0, 7);
    if (ym !== lastMonth && !anchor.isFuture && w - lastLabelWeek >= 3) {
      monthLabels.push({ weekIndex: w, label: getMonthName(Number(ym.slice(5, 7)) - 1, lang) });
      lastMonth = ym;
      lastLabelWeek = w;
    } else if (ym !== lastMonth) {
      lastMonth = ym;
    }
  }

  return {
    weeks,
    monthLabels,
    activeDaysCount,
    skippedDaysCount,
    startDate: gridStart,
    endDate: endDateStr,
  };
}

/** 单个习惯近 30 天完成率（准确扣除创建前天数、非计划日与请假日） */
export function calcRecent30DayRate(
  habit: Habit,
  checkins: Checkin[],
  todayStr: string,
): { target: number; done: number; rate: number } {
  return calcPeriodCompletionStats([habit], checkins, shiftDate(todayStr, -29), todayStr);
}

/** 提取某习惯全部打卡心得/请假备注，按日期倒序排列 */
export function getHabitTimelineNotes(habitId: string, checkins: Checkin[]): NoteTimelineItem[] {
  const realCountByDate = new Map<string, number>();
  for (const c of checkins) {
    if (c.habitId === habitId && !c.skipped) {
      realCountByDate.set(c.date, (realCountByDate.get(c.date) || 0) + 1);
    }
  }

  return checkins
    .filter((c) => c.habitId === habitId && Boolean(c.note?.trim()))
    .map((c) => ({
      id: c.id,
      date: c.date,
      note: c.note!.trim(),
      skipped: Boolean(c.skipped),
      countOnDate: realCountByDate.get(c.date) || 0,
    }))
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
}
