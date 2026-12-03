import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { AppState, Checkin, Habit } from '../../types';
import { appReducer, initialAppState } from '../appReducer';
import { mergeCloudAndLocalState, pullAll, pushAll } from '../cloudSync';
import {
  getCalendarWeekdayLabels,
  getDayOfWeek,
  getMonthLeadingBlanks,
  getWeekdayOrder,
  getWeekRange,
} from '../date';
import {
  getTapFeedbackSettings,
  isHapticEnabled,
  setTapFeedbackSettings,
} from '../feedback';
import {
  formatFrequencyLabel,
  getHabitWeekdays,
  groupHabitsByTimeOfDay,
  isHabitScheduledOnDate,
  normalizeWeekdays,
} from '../habitSchedule';
import {
  buildYearHeatmapData,
  calcHeatmapLevel,
  calcRecent30DayRate,
  getHabitTimelineNotes,
} from '../heatmap';
import {
  buildExportState,
  importBackup,
  normalizeAppState,
  parseBackup,
  serializeBackup,
} from '../migration';
import {
  calcAllTimeLongestStreak,
  calcDayScheduledProgress,
  calcPeriodCompletionStats,
  calcWeekReport,
  hasHistoricalPerfectWeek,
} from '../stats';
import {
  buildSkipPredicate,
  calcLongestStreak,
  calcStreak,
  countCheckins,
} from '../streak';
import { applyThemeSettings, COLOR_THEMES } from '../theme';

const makeHabit = (overrides: Partial<Habit> = {}): Habit => ({
  id: '11111111-1111-4111-8111-111111111111',
  name: '晨跑',
  emoji: '🏃',
  color: '#6366f1',
  frequency: { type: 'daily' },
  createdAt: '2026-01-01T08:00:00.000Z',
  archived: false,
  dailyGoal: 1,
  ...overrides,
});

function createSimpleMockSupabase(userId: string) {
  const tables: Record<string, Record<string, unknown>[]> = {};
  const getRows = (name: string) => {
    if (!tables[name]) tables[name] = [];
    return tables[name];
  };

  const client = {
    auth: {
      getSession: vi.fn(async () => ({
        data: { session: { user: { id: userId }, access_token: 'tok', expires_at: Math.floor(Date.now() / 1000) + 3600 } },
        error: null,
      })),
      refreshSession: vi.fn(async () => ({ data: { session: null }, error: null })),
    },
    from: vi.fn((table: string) => ({
      select: vi.fn(() => {
        const q = {
          eq: vi.fn(() => q),
          range: vi.fn(async (from: number, to: number) => ({
            data: getRows(table).slice(from, to + 1),
            error: null,
          })),
          maybeSingle: vi.fn(async () => ({
            data: getRows(table)[0] ?? null,
            error: null,
          })),
        };
        return q;
      }),
      upsert: vi.fn(async (payload: Record<string, unknown> | Record<string, unknown>[]) => {
        const arr = Array.isArray(payload) ? payload : [payload];
        const rows = getRows(table);
        const key = table === 'user_settings' ? 'user_id' : 'id';
        for (const row of arr) {
          const idx = rows.findIndex((r) => r[key] === row[key]);
          if (idx >= 0) rows[idx] = { ...rows[idx], ...row };
          else rows.push(row);
        }
        return { data: arr, error: null };
      }),
      delete: vi.fn(() => ({
        eq: vi.fn(() => ({
          in: vi.fn(async (_c: string, ids: string[]) => {
            tables[table] = getRows(table).filter((r) => !ids.includes(String(r.id)));
            return { data: null, error: null };
          }),
        })),
      })),
    })),
  };

  return { client: client as unknown as SupabaseClient, tables };
}

describe('Phase 2.2: habitSchedule (specific weekdays & time-of-day grouping)', () => {
  it('normalizes weekdays cleanly, sorts Mon..Sun, and falls back to workdays on empty/invalid', () => {
    expect(normalizeWeekdays([0, 5, 1, 5, 9, -1, '3'])).toEqual([1, 3, 5, 0]);
    expect(normalizeWeekdays([])).toEqual([1, 2, 3, 4, 5]);
    expect(normalizeWeekdays(undefined)).toEqual([1, 2, 3, 4, 5]);
  });

  it('evaluates isHabitScheduledOnDate accurately for weekdays, daily+skip, weekly, and monthly', () => {
    // 2026-06-01 Mon, 06-02 Tue, 06-03 Wed, 06-05 Fri, 06-06 Sat, 06-07 Sun
    const mwfHabit = makeHabit({
      frequency: { type: 'weekdays', days: [1, 3, 5] },
      targetWeekdays: [1, 3, 5],
    });
    expect(getHabitWeekdays(mwfHabit)).toEqual([1, 3, 5]);
    expect(isHabitScheduledOnDate(mwfHabit, '2026-06-01')).toBe(true);
    expect(isHabitScheduledOnDate(mwfHabit, '2026-06-02')).toBe(false);
    expect(isHabitScheduledOnDate(mwfHabit, '2026-06-03')).toBe(true);
    expect(isHabitScheduledOnDate(mwfHabit, '2026-06-06')).toBe(false);
    expect(isHabitScheduledOnDate(mwfHabit, '2026-06-07')).toBe(false);

    const workdayDaily = makeHabit({ excludeWeekends: true });
    expect(isHabitScheduledOnDate(workdayDaily, '2026-06-05')).toBe(true);
    expect(isHabitScheduledOnDate(workdayDaily, '2026-06-06')).toBe(false);

    const weeklyHabit = makeHabit({ frequency: { type: 'weekly', count: 3 } });
    expect(isHabitScheduledOnDate(weeklyHabit, '2026-06-07')).toBe(true);
  });

  it('formats human-readable frequency labels for all variants', () => {
    expect(formatFrequencyLabel(makeHabit({ frequency: { type: 'daily' } }))).toBe('每天');
    expect(formatFrequencyLabel(makeHabit({ frequency: { type: 'weekdays', days: [1, 2, 3, 4, 5] } }))).toBe('工作日（周一至五）');
    expect(formatFrequencyLabel(makeHabit({ frequency: { type: 'weekdays', days: [6, 0] } }))).toBe('周末（周六、日）');
    expect(formatFrequencyLabel(makeHabit({ frequency: { type: 'weekdays', days: [1, 3, 5] } }))).toBe('每周一、三、五');
    expect(formatFrequencyLabel(makeHabit({ frequency: { type: 'weekdays', days: [0, 1, 2, 3, 4, 5, 6] } }))).toBe('每天');
    expect(formatFrequencyLabel(makeHabit({ frequency: { type: 'weekly', count: 4 } }))).toBe('每周 4 天');
    expect(formatFrequencyLabel(makeHabit({ frequency: { type: 'monthly', count: 12 } }))).toBe('每月 12 天');
  });

  it('groups habits by timeOfDay in canonical order and omits empty buckets', () => {
    const h1 = makeHabit({ id: 'h1', name: '夜读', timeOfDay: 'evening' });
    const h2 = makeHabit({ id: 'h2', name: '喝水' }); // defaults to anytime
    const h3 = makeHabit({ id: 'h3', name: '晨跑', timeOfDay: 'morning' });
    const h4 = makeHabit({ id: 'h4', name: '冥想', timeOfDay: 'morning' });

    const groups = groupHabitsByTimeOfDay([h1, h2, h3, h4]);
    expect(groups.map((g) => g.key)).toEqual(['morning', 'evening', 'anytime']);
    expect(groups[0].habits.map((h) => h.id)).toEqual(['h3', 'h4']);
    expect(groups[1].habits.map((h) => h.id)).toEqual(['h1']);
    expect(groups[2].habits.map((h) => h.id)).toEqual(['h2']);
  });
});

describe('Phase 2.2: streak protection for specific weekdays & leave/skip checkins', () => {
  it('keeps streak unbroken across off-days for weekdays habits, and breaks when a scheduled day is missed', () => {
    const mwf = makeHabit({
      frequency: { type: 'weekdays', days: [1, 3, 5] },
      targetWeekdays: [1, 3, 5],
    });
    const skip = buildSkipPredicate(mwf);
    // Mon 2026-06-01, Wed 2026-06-03, Fri 2026-06-05
    const checkins: Checkin[] = [
      { id: 'c1', habitId: mwf.id, date: '2026-06-01' },
      { id: 'c2', habitId: mwf.id, date: '2026-06-03' },
      { id: 'c3', habitId: mwf.id, date: '2026-06-05' },
    ];
    expect(calcStreak(checkins, mwf.id, '2026-06-05', skip, 1)).toBe(3);
    // Saturday 06-06 is unscheduled -> streak stays 3!
    expect(calcStreak(checkins, mwf.id, '2026-06-06', skip, 1)).toBe(3);
    expect(calcLongestStreak(checkins, mwf.id, skip, 1)).toBe(3);

    // Missing Wed 06-03 breaks streak
    const missedWed = checkins.filter((c) => c.date !== '2026-06-03');
    expect(calcStreak(missedWed, mwf.id, '2026-06-05', skip, 1)).toBe(1);
    expect(calcLongestStreak(missedWed, mwf.id, skip, 1)).toBe(1);
  });

  it('protects current and longest streak on user leave/skip days without inflating counts', () => {
    const habit = makeHabit();
    const checkins: Checkin[] = [
      { id: 'c1', habitId: habit.id, date: '2026-06-01' },
      { id: 'c2', habitId: habit.id, date: '2026-06-02' },
      { id: 'c3', habitId: habit.id, date: '2026-06-03', skipped: true, note: '出差' },
      { id: 'c4', habitId: habit.id, date: '2026-06-04' },
    ];
    // Real completions = 3 (06-01, 06-02, 06-04); leave day 06-03 protects bridge without adding +1
    expect(calcStreak(checkins, habit.id, '2026-06-04', undefined, 1)).toBe(3);
    expect(calcLongestStreak(checkins, habit.id, undefined, 1)).toBe(3);
    expect(calcAllTimeLongestStreak([habit], checkins)).toBe(3);
    expect(countCheckins(checkins, habit.id)).toBe(3);

    // Only leave days and 0 real checkins -> 0 streak
    const onlyLeave: Checkin[] = [
      { id: 's1', habitId: habit.id, date: '2026-06-01', skipped: true },
      { id: 's2', habitId: habit.id, date: '2026-06-02', skipped: true },
    ];
    expect(calcStreak(onlyLeave, habit.id, '2026-06-02', undefined, 1)).toBe(0);
    expect(calcLongestStreak(onlyLeave, habit.id, undefined, 1)).toBe(0);
    expect(countCheckins(onlyLeave, habit.id)).toBe(0);
  });

  it('calculates period completion stats accurately for weekdays habits and leave days', () => {
    const mwf = makeHabit({
      createdAt: '2026-06-01T00:00:00.000Z',
      frequency: { type: 'weekdays', days: [1, 3, 5] },
      targetWeekdays: [1, 3, 5],
    });
    // Week 2026-06-01(Mon) .. 2026-06-07(Sun): 3 scheduled days (Mon, Wed, Fri)
    // Mon checked, Wed leave, Fri checked -> target = 2, done = 2, rate = 100%
    const checkins: Checkin[] = [
      { id: 'c1', habitId: mwf.id, date: '2026-06-01' },
      { id: 'c2', habitId: mwf.id, date: '2026-06-03', skipped: true },
      { id: 'c3', habitId: mwf.id, date: '2026-06-05' },
    ];
    const res = calcPeriodCompletionStats([mwf], checkins, '2026-06-01', '2026-06-07');
    expect(res).toEqual({ target: 2, done: 2, rate: 100 });
  });

  it('evaluates hasHistoricalPerfectWeek respecting weekStartsOn, weekdays, and leave days', () => {
    const daily = makeHabit({ createdAt: '2026-05-01T00:00:00.000Z' });
    // Full Sunday-to-Saturday week: 2026-06-07(Sun) .. 2026-06-13(Sat), with 1 leave day on 06-10
    const sunSatCheckins: Checkin[] = [
      { id: '1', habitId: daily.id, date: '2026-06-07' },
      { id: '2', habitId: daily.id, date: '2026-06-08' },
      { id: '3', habitId: daily.id, date: '2026-06-09' },
      { id: '4', habitId: daily.id, date: '2026-06-10', skipped: true },
      { id: '5', habitId: daily.id, date: '2026-06-11' },
      { id: '6', habitId: daily.id, date: '2026-06-12' },
      { id: '7', habitId: daily.id, date: '2026-06-13' },
    ];
    expect(hasHistoricalPerfectWeek([daily], sunSatCheckins, '2026-06-20', 'sunday')).toBe(true);
    expect(hasHistoricalPerfectWeek([daily], sunSatCheckins, '2026-06-20', 'monday')).toBe(false);

    // An all-leave week with 0 real checkins MUST NOT award perfect week
    const allLeave: Checkin[] = [
      '2026-06-01', '2026-06-02', '2026-06-03', '2026-06-04', '2026-06-05', '2026-06-06', '2026-06-07',
    ].map((date, i) => ({ id: `l${i}`, habitId: daily.id, date, skipped: true }));
    expect(hasHistoricalPerfectWeek([daily], allLeave, '2026-06-20', 'monday')).toBe(false);
  });
});

describe('Phase 2.1: 365-day heatmap, recent 30d rate & note timeline', () => {
  it('builds a 53-week grid aligned to weekStartsOn with levels, skipped flags, and notes', () => {
    const habit = makeHabit({ dailyGoal: 4 });
    const checkins: Checkin[] = [
      { id: 'c1', habitId: habit.id, date: '2026-06-01', note: '早起第一杯' },
      { id: 'c2', habitId: habit.id, date: '2026-06-02' },
      { id: 'c3', habitId: habit.id, date: '2026-06-02' },
      { id: 'c4', habitId: habit.id, date: '2026-06-03' },
      { id: 'c5', habitId: habit.id, date: '2026-06-03' },
      { id: 'c6', habitId: habit.id, date: '2026-06-03' },
      { id: 'c7', habitId: habit.id, date: '2026-06-04' },
      { id: 'c8', habitId: habit.id, date: '2026-06-04' },
      { id: 'c9', habitId: habit.id, date: '2026-06-04' },
      { id: 'c10', habitId: habit.id, date: '2026-06-04', note: '全部达标！' },
      { id: 'c11', habitId: habit.id, date: '2026-06-05', skipped: true, note: '体检空腹' },
    ];

    const monGrid = buildYearHeatmapData(habit, checkins, '2026-06-05', 'monday');
    expect(monGrid.weeks).toHaveLength(53);
    expect(monGrid.weeks.every((col) => col.length === 7)).toBe(true);
    // Row 0 is always Monday when weekStartsOn='monday'
    expect(getDayOfWeek(monGrid.weeks[0][0].date)).toBe(1);
    const flat = monGrid.weeks.flat();
    const nonFutureCount = flat.filter((c) => !c.isFuture).length;
    expect(nonFutureCount).toBeGreaterThanOrEqual(365);

    const byDate = new Map(flat.map((c) => [c.date, c]));
    expect(byDate.get('2026-06-01')?.level).toBe(1);
    expect(byDate.get('2026-06-01')?.notes).toEqual(['早起第一杯']);
    expect(byDate.get('2026-06-02')?.level).toBe(2);
    expect(byDate.get('2026-06-03')?.level).toBe(3);
    expect(byDate.get('2026-06-04')?.level).toBe(4);
    expect(byDate.get('2026-06-05')?.skipped).toBe(true);
    expect(byDate.get('2026-06-05')?.level).toBe(0);
    expect(byDate.get('2026-06-06')?.isFuture).toBe(true);
    expect(monGrid.activeDaysCount).toBe(4);
    expect(monGrid.skippedDaysCount).toBe(1);

    // Sunday start aligns Row 0 to Sunday (0)
    const sunGrid = buildYearHeatmapData(habit, checkins, '2026-06-05', 'sunday');
    expect(getDayOfWeek(sunGrid.weeks[0][0].date)).toBe(0);

    expect(calcHeatmapLevel(0, 3)).toBe(0);
    expect(calcHeatmapLevel(1, 3)).toBe(1);
    expect(calcHeatmapLevel(2, 3)).toBe(2);
    expect(calcHeatmapLevel(3, 3)).toBe(4);
  });

  it('computes accurate recent 30-day rate and reverse-chronological note timeline', () => {
    const freshHabit = makeHabit({ createdAt: '2026-06-18T08:00:00.000Z' });
    const checkins: Checkin[] = [
      { id: 'c1', habitId: freshHabit.id, date: '2026-06-18', note: '第一天' },
      { id: 'c2', habitId: freshHabit.id, date: '2026-06-19', note: '   ' }, // blank ignored
      { id: 'c3', habitId: freshHabit.id, date: '2026-06-20', skipped: true, note: '下雨请假' },
    ];
    // Effective window: 06-18, 06-19, 06-20 (leave) -> target=2, done=2 -> 100%
    const rateRes = calcRecent30DayRate(freshHabit, checkins, '2026-06-20');
    expect(rateRes).toEqual({ target: 2, done: 2, rate: 100 });

    const timeline = getHabitTimelineNotes(freshHabit.id, checkins);
    expect(timeline).toHaveLength(2);
    expect(timeline[0]).toMatchObject({ date: '2026-06-20', note: '下雨请假', skipped: true });
    expect(timeline[1]).toMatchObject({ date: '2026-06-18', note: '第一天', skipped: false, countOnDate: 1 });
  });
});

describe('Phase 2: appReducer leave/skip, notes, settings & stopwatch', () => {
  it('handles TOGGLE_SKIP_CHECKIN, ADD_CHECKIN replacing leave, REMOVE_CHECKIN ignoring leave, and UPDATE_CHECKIN_NOTE', () => {
    const habitId = '11111111-1111-4111-8111-111111111111';
    const date = '2026-06-10';

    // 1. Add real checkin with note
    let s = appReducer(initialAppState, {
      type: 'ADD_CHECKIN',
      payload: { habitId, date, note: '跑了 3 公里' },
    });
    expect(s.checkins).toHaveLength(1);
    expect(s.checkins[0].note).toBe('跑了 3 公里');
    const firstId = s.checkins[0].id;

    // 2. Toggle skip ON: replaces real checkin on same day & tombstones old checkin ID
    s = appReducer(s, {
      type: 'TOGGLE_SKIP_CHECKIN',
      payload: { habitId, date, note: '膝盖不适' },
    });
    expect(s.checkins).toHaveLength(1);
    expect(s.checkins[0].skipped).toBe(true);
    expect(s.checkins[0].note).toBe('膝盖不适');
    expect(s.deletedCheckinIds).toContain(firstId);
    const skipId = s.checkins[0].id;

    // 3. REMOVE_CHECKIN must NOT delete a skipped leave record
    s = appReducer(s, { type: 'REMOVE_CHECKIN', payload: { habitId, date } });
    expect(s.checkins).toHaveLength(1);
    expect(s.checkins[0].id).toBe(skipId);

    // 4. UPDATE_CHECKIN_NOTE updates and clears note cleanly
    s = appReducer(s, {
      type: 'UPDATE_CHECKIN_NOTE',
      payload: { habitId, date, note: '  改为休息一天  ' },
    });
    expect(s.checkins[0].note).toBe('改为休息一天');
    s = appReducer(s, {
      type: 'UPDATE_CHECKIN_NOTE',
      payload: { habitId, date, note: '   ' },
    });
    expect(s.checkins[0].note).toBeUndefined();

    // 5. ADD_CHECKIN clears leave record with tombstone and inserts real checkin
    s = appReducer(s, { type: 'ADD_CHECKIN', payload: { habitId, date } });
    expect(s.checkins).toHaveLength(1);
    expect(s.checkins[0].skipped).toBeUndefined();
    expect(s.deletedCheckinIds).toContain(skipId);

    // 6. Toggle skip ON then OFF removes skipped record and tombstones it
    s = appReducer(s, { type: 'TOGGLE_SKIP_CHECKIN', payload: { habitId, date } });
    const skipId2 = s.checkins[0].id;
    s = appReducer(s, { type: 'TOGGLE_SKIP_CHECKIN', payload: { habitId, date } });
    expect(s.checkins).toHaveLength(0);
    expect(s.deletedCheckinIds).toContain(skipId2);
  });

  it('tracks stopwatch pause/resume cleanly without drift and stores stopwatch PomodoroRecord', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-06-10T10:00:00.000Z'));
      const startMs = Date.now();
      let s = appReducer(initialAppState, {
        type: 'START_POMODORO',
        payload: {
          habitId: 'free-focus',
          habitName: '英语精读',
          habitEmoji: '⏱️',
          workMinutes: 0,
          breakMinutes: 0,
          startedAt: startMs,
          totalCycles: 0,
          isBreak: false,
          phaseStartedAt: startMs,
          mode: 'stopwatch',
          date: '2026-06-10',
        },
      });

      // Run 30s, pause for 20s, resume -> phaseStartedAt shifts forward by 20s
      vi.advanceTimersByTime(30_000);
      s = appReducer(s, { type: 'PAUSE_POMODORO' });
      expect(s.activePomodoro?.pausedAt).toBe(startMs + 30_000);

      vi.advanceTimersByTime(20_000);
      s = appReducer(s, { type: 'RESUME_POMODORO' });
      expect(s.activePomodoro?.pausedAt).toBeUndefined();
      expect(s.activePomodoro?.phaseStartedAt).toBe(startMs + 20_000);

      // After 10 more seconds, elapsed = (start+60s) - (start+20s) = 40s (30+10)!
      vi.advanceTimersByTime(10_000);
      const elapsedSec = Math.floor((Date.now() - s.activePomodoro!.phaseStartedAt) / 1000);
      expect(elapsedSec).toBe(40);

      s = appReducer(s, {
        type: 'ADD_POMODORO_RECORD',
        payload: {
          id: '22222222-2222-4222-8222-222222222222',
          date: '2026-06-10',
          minutes: 15,
          mode: 'stopwatch',
          note: '英语精读',
        },
      });
      expect(s.pomodoroRecords[0]).toMatchObject({
        minutes: 15,
        mode: 'stopwatch',
        note: '英语精读',
      });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('Phase 2.3 & Cloud Sync: settings, migration & 6-table round-trip', () => {
  it('preserves all Phase 2 fields across normalize, backup serialize/parse/import, and cloud push/pull', async () => {
    const richState: AppState = normalizeAppState({
      settings: {
        keepScreenOn: true,
        theme: 'dark',
        colorTheme: 'sage',
        soundEnabled: false,
        hapticEnabled: false,
        weekStartsOn: 'sunday',
        language: 'en',
        todayGroupByTime: true,
        updatedAt: '2026-06-10T12:00:00.000Z',
      },
      habits: [
        makeHabit({
          frequency: { type: 'weekdays', days: [1, 3, 5] },
          targetWeekdays: [1, 3, 5],
          timeOfDay: 'morning',
        }),
      ],
      checkins: [
        {
          id: '33333333-3333-4333-8333-333333333333',
          habitId: '11111111-1111-4111-8111-111111111111',
          date: '2026-06-08',
          note: '状态超棒',
          updatedAt: '2026-06-08T09:00:00.000Z',
        },
        {
          id: '44444444-4444-4444-8444-444444444444',
          habitId: '11111111-1111-4111-8111-111111111111',
          date: '2026-06-10',
          skipped: true,
          note: '发烧休息',
          updatedAt: '2026-06-10T09:00:00.000Z',
        },
      ],
      pomodoroRecords: [
        {
          id: '55555555-5555-4555-8555-555555555555',
          date: '2026-06-10',
          minutes: 42,
          mode: 'stopwatch',
          note: '深度阅读',
          updatedAt: '2026-06-10T11:00:00.000Z',
        },
      ],
    });

    // 1. Backup export -> parse -> import round-trip
    const json = serializeBackup(richState);
    const parsed = parseBackup(json);
    const imported = importBackup(parsed, initialAppState, 'replace').state;

    expect(imported.settings).toMatchObject({
      keepScreenOn: true,
      theme: 'dark',
      colorTheme: 'sage',
      soundEnabled: false,
      hapticEnabled: false,
      weekStartsOn: 'sunday',
      language: 'en',
      todayGroupByTime: true,
    });
    expect(imported.habits[0].frequency).toEqual({ type: 'weekdays', days: [1, 3, 5] });
    expect(imported.habits[0].targetWeekdays).toEqual([1, 3, 5]);
    expect(imported.habits[0].timeOfDay).toBe('morning');
    expect(imported.checkins.find((c) => c.date === '2026-06-08')?.note).toBe('状态超棒');
    expect(imported.checkins.find((c) => c.date === '2026-06-10')).toMatchObject({
      skipped: true,
      note: '发烧休息',
    });
    expect(imported.pomodoroRecords[0]).toMatchObject({
      minutes: 42,
      mode: 'stopwatch',
      note: '深度阅读',
    });

    // 2. Cloud pushAll -> pullAll -> mergeCloudAndLocalState on fresh device
    const { client } = createSimpleMockSupabase('user-phase2');
    await pushAll(richState, { client });
    const pulled = await pullAll({ client });
    const merged = mergeCloudAndLocalState(initialAppState, pulled).state;

    expect(merged.settings).toMatchObject({
      keepScreenOn: true,
      theme: 'dark',
      colorTheme: 'sage',
      soundEnabled: false,
      hapticEnabled: false,
      weekStartsOn: 'sunday',
      language: 'en',
      todayGroupByTime: true,
    });
    expect(merged.habits[0].frequency).toEqual({ type: 'weekdays', days: [1, 3, 5] });
    expect(merged.habits[0].timeOfDay).toBe('morning');
    expect(merged.checkins.find((c) => c.date === '2026-06-10')?.skipped).toBe(true);
    expect(merged.pomodoroRecords[0].mode).toBe('stopwatch');
    expect(merged.pomodoroRecords[0].note).toBe('深度阅读');
  });

  it('supports weekStartsOn helpers, feedback toggles, and 4 paper color themes', () => {
    // 2026-06-07 is Sunday
    expect(getWeekRange('2026-06-07', 'monday')).toEqual({ start: '2026-06-01', end: '2026-06-07' });
    expect(getWeekRange('2026-06-07', 'sunday')).toEqual({ start: '2026-06-07', end: '2026-06-13' });

    // 2026-06-01 is Monday
    expect(getMonthLeadingBlanks(2026, 6, 'monday')).toBe(0);
    expect(getMonthLeadingBlanks(2026, 6, 'sunday')).toBe(1);
    // 2026-03-01 is Sunday
    expect(getMonthLeadingBlanks(2026, 3, 'monday')).toBe(6);
    expect(getMonthLeadingBlanks(2026, 3, 'sunday')).toBe(0);

    expect(getCalendarWeekdayLabels('monday')).toEqual(['一', '二', '三', '四', '五', '六', '日']);
    expect(getCalendarWeekdayLabels('sunday')).toEqual(['日', '一', '二', '三', '四', '五', '六']);
    expect(getWeekdayOrder('sunday')).toEqual([0, 1, 2, 3, 4, 5, 6]);

    setTapFeedbackSettings({ soundEnabled: false, hapticEnabled: false });
    expect(getTapFeedbackSettings()).toEqual({ soundEnabled: false, hapticEnabled: false });
    expect(isHapticEnabled()).toBe(false);
    setTapFeedbackSettings({ soundEnabled: true, hapticEnabled: true });
    expect(isHapticEnabled()).toBe(true);

    expect(COLOR_THEMES.map((t) => t.id)).toEqual(['cream', 'sage', 'apricot', 'mist']);
  });
});

describe('Phase 2 Regression Tests (Audit Fixes)', () => {
  it('handles multi-checkin UPDATE_CHECKIN_NOTE edit, deduplication, and clear without leaving stale notes', () => {
    const habitId = '11111111-1111-4111-8111-111111111111';
    const date = '2026-06-10';

    // 1st checkin has note, 2nd checkin on same day has NO note
    let s = appReducer(initialAppState, {
      type: 'ADD_CHECKIN',
      payload: { habitId, date, note: '早上第一杯' },
    });
    s = appReducer(s, {
      type: 'ADD_CHECKIN',
      payload: { habitId, date },
    });
    expect(s.checkins).toHaveLength(2);
    expect(s.checkins[0].note).toBe('早上第一杯');
    expect(s.checkins[1].note).toBeUndefined();

    // Editing day-level note updates the existing noted checkin in-place (no duplicate timeline items)
    s = appReducer(s, {
      type: 'UPDATE_CHECKIN_NOTE',
      payload: { habitId, date, note: '更新后的喝水心得' },
    });
    expect(getHabitTimelineNotes(habitId, s.checkins)).toHaveLength(1);
    expect(s.checkins[0].note).toBe('更新后的喝水心得');
    expect(s.checkins[1].note).toBeUndefined();

    // Clearing day-level note clears c1.note even though c2 is the last checkin on that date
    s = appReducer(s, {
      type: 'UPDATE_CHECKIN_NOTE',
      payload: { habitId, date, note: '' },
    });
    expect(getHabitTimelineNotes(habitId, s.checkins)).toHaveLength(0);
    expect(s.checkins[0].note).toBeUndefined();
    expect(s.checkins[1].note).toBeUndefined();

    // If two checkins on the same day both carry notes (e.g. after cloud merge), editing deduplicates them
    const mergedDup: AppState = {
      ...s,
      checkins: [
        { ...s.checkins[0], note: '旧笔记A' },
        { ...s.checkins[1], note: '旧笔记B' },
      ],
    };
    const edited = appReducer(mergedDup, {
      type: 'UPDATE_CHECKIN_NOTE',
      payload: { habitId, date, note: '合并后最终笔记' },
    });
    const notes = getHabitTimelineNotes(habitId, edited.checkins);
    expect(notes).toHaveLength(1);
    expect(notes[0].note).toBe('合并后最终笔记');
  });

  it('resolves skipped vs real checkins cleanly and preserves notes during merge-mode backup import', () => {
    const habit = makeHabit({ id: '11111111-1111-4111-8111-111111111111', dailyGoal: 2 });
    const skipId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const localState = normalizeAppState({
      habits: [habit],
      checkins: [
        // Day 1: local has a leave record, incoming will have 2 real checkins
        { id: skipId, habitId: habit.id, date: '2026-06-10', skipped: true, note: '请假' },
        // Day 2: local has 1 real checkin with NO note, incoming has 1 real checkin WITH note
        { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', habitId: habit.id, date: '2026-06-11' },
        // Day 3: local has 1 real checkin, incoming has skipped: true -> real must win
        { id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', habitId: habit.id, date: '2026-06-12', note: '本机已打卡' },
      ],
    });

    const incomingState = normalizeAppState({
      habits: [habit],
      checkins: [
        { id: 'inc-1', habitId: habit.id, date: '2026-06-10' },
        { id: 'inc-2', habitId: habit.id, date: '2026-06-10', note: '跑了5公里' },
        { id: 'inc-3', habitId: habit.id, date: '2026-06-11', note: '补充笔记' },
        { id: 'inc-4', habitId: habit.id, date: '2026-06-12', skipped: true },
      ],
    });

    const merged = importBackup({ state: incomingState, source: 'app' }, localState, 'merge').state;

    // Day 1: 2 real checkins, 0 skipped, old skipId tombstoned, note kept
    const day1 = merged.checkins.filter((c) => c.date === '2026-06-10');
    expect(day1).toHaveLength(2);
    expect(day1.every((c) => !c.skipped)).toBe(true);
    expect(day1.some((c) => c.note === '跑了5公里')).toBe(true);
    expect(merged.deletedCheckinIds).toContain(skipId);

    // Day 2: count stays 1 and incoming note is merged
    const day2 = merged.checkins.filter((c) => c.date === '2026-06-11');
    expect(day2).toHaveLength(1);
    expect(day2[0].note).toBe('补充笔记');

    // Day 3: real checkin wins over incoming skipped record
    const day3 = merged.checkins.filter((c) => c.date === '2026-06-12');
    expect(day3).toHaveLength(1);
    expect(day3[0].skipped).toBeUndefined();
    expect(day3[0].note).toBe('本机已打卡');

    // buildExportState restores goal legacyId on goal-linked pomodoroRecords
    const goalState = normalizeAppState({
      goals: [
        {
          id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
          legacyId: 'wx_goal_1',
          name: '备考',
          emoji: '🎯',
          category: '学习',
          targetValue: 10,
          currentValue: 2,
          unit: '小时',
          startDate: '2026-06-01',
          status: 'active',
          createdAt: '2026-06-01T00:00:00.000Z',
        },
      ],
      pomodoroRecords: [
        {
          id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
          habitId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
          date: '2026-06-10',
          minutes: 25,
          mode: 'pomodoro',
        },
      ],
    });
    const exported = buildExportState(goalState);
    expect(exported.pomodoroRecords[0].habitId).toBe('wx_goal_1');
  });

  it('computes calcDayScheduledProgress and calcWeekReport respecting weekdays and habit createdAt', () => {
    const dailyHabit = makeHabit({
      id: 'h-daily',
      createdAt: '2026-06-01T08:00:00.000Z',
      frequency: { type: 'daily' },
    });
    const weekdayOnly = makeHabit({
      id: 'h-mwf',
      createdAt: '2026-06-01T08:00:00.000Z',
      frequency: { type: 'weekdays', days: [1, 3, 5] },
      targetWeekdays: [1, 3, 5],
    });
    const midWeekHabit = makeHabit({
      id: 'h-midweek',
      createdAt: '2026-06-03T08:00:00.000Z', // created Wednesday
      frequency: { type: 'daily' },
    });

    // Saturday 2026-06-06: only dailyHabit and midWeekHabit are scheduled (weekdayOnly is OFF)
    const satCheckins: Checkin[] = [
      { id: 'c1', habitId: dailyHabit.id, date: '2026-06-06' },
      { id: 'c2', habitId: midWeekHabit.id, date: '2026-06-06' },
    ];
    expect(calcDayScheduledProgress([dailyHabit, weekdayOnly, midWeekHabit], satCheckins, '2026-06-06')).toEqual({
      done: 2,
      scheduled: 2,
    });

    // Week 2026-06-01(Mon) .. 2026-06-07(Sun), today = Wed 2026-06-03:
    // Mon (daily + mwf done), Tue (daily done, mwf unscheduled), Wed (daily + mwf + midWeek done)
    // Mid-week habit created on Wed MUST NOT ruin Mon & Tue perfect days!
    const weekCheckins: Checkin[] = [
      { id: 'w1', habitId: dailyHabit.id, date: '2026-06-01' },
      { id: 'w2', habitId: weekdayOnly.id, date: '2026-06-01' },
      { id: 'w3', habitId: dailyHabit.id, date: '2026-06-02' },
      { id: 'w4', habitId: dailyHabit.id, date: '2026-06-03' },
      { id: 'w5', habitId: weekdayOnly.id, date: '2026-06-03', skipped: true },
      { id: 'w6', habitId: midWeekHabit.id, date: '2026-06-03' },
    ];
    const report = calcWeekReport(
      [dailyHabit, weekdayOnly, midWeekHabit],
      weekCheckins,
      '2026-06-01',
      '2026-06-07',
      '2026-06-03',
    );
    expect(report).toEqual({ total: 5, activeDays: 3, perfectDays: 3 });
  });

  it('syncs html.dark, data-color-theme, and meta[name="theme-color"] via applyThemeSettings', () => {
    const classSet = new Set<string>();
    const dataset: Record<string, string> = {};
    const createdMeta: { name: string; content: string } = { name: '', content: '' };
    let appended = false;

    vi.stubGlobal('document', {
      documentElement: {
        classList: {
          toggle: (cls: string, force?: boolean) => {
            if (force) classSet.add(cls);
            else classSet.delete(cls);
          },
        },
        dataset,
      },
      head: {
        appendChild: (el: { name: string; content: string }) => {
          appended = true;
          createdMeta.name = el.name;
          createdMeta.content = el.content;
        },
      },
      querySelector: () => (appended ? createdMeta : null),
      createElement: () => createdMeta,
    });

    try {
      applyThemeSettings('dark', 'sage');
      expect(classSet.has('dark')).toBe(true);
      expect(dataset.themeMode).toBe('dark');
      expect(dataset.colorTheme).toBe('sage');
      expect(appended).toBe(true);
      expect(createdMeta.name).toBe('theme-color');
      expect(createdMeta.content).toBe('#0f1611');

      applyThemeSettings('light', 'apricot');
      expect(classSet.has('dark')).toBe(false);
      expect(dataset.colorTheme).toBe('apricot');
      expect(createdMeta.content).toBe('#fff4ec');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
