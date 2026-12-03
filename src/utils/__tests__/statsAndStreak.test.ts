import { describe, expect, it, vi } from 'vitest';
import type { Checkin, Habit } from '../../types';
import { appReducer, initialAppState } from '../appReducer';
import { generateId } from '../date';
import { isUuid } from '../migration';
import { buildSkipPredicate, calcLongestStreak, calcStreak } from '../streak';
import {
  calcAllTimeLongestStreak,
  calcPeriodCompletionStats,
  hasHistoricalPerfectWeek,
} from '../stats';

const makeHabit = (overrides: Partial<Habit> = {}): Habit => ({
  id: 'h-1',
  name: '阅读',
  emoji: '📖',
  color: '#6366f1',
  frequency: { type: 'daily' },
  createdAt: '2026-06-01T08:00:00.000Z',
  archived: false,
  dailyGoal: 1,
  ...overrides,
});

const makeCheckins = (habitId: string, dates: string[]): Checkin[] =>
  dates.map((date, idx) => ({ id: `c-${habitId}-${idx}`, habitId, date }));

describe('streak & non-regressing achievements', () => {
  it('preserves streak across skipped weekends and does not regress longest streak after breaking', () => {
    const habit = makeHabit({ excludeWeekends: true });
    const skip = buildSkipPredicate(habit);
    // 2026-06-05 (Fri), 06-06 (Sat skipped), 06-07 (Sun skipped), 06-08 (Mon)
    const checkins = makeCheckins('h-1', [
      '2026-06-01',
      '2026-06-02',
      '2026-06-03',
      '2026-06-04',
      '2026-06-05',
      '2026-06-08',
      '2026-06-09',
    ]);
    expect(calcStreak(checkins, 'h-1', '2026-06-09', skip, 1)).toBe(7);
    // 断签后当前连击归 0，但历史最长连击仍为 7（成就永不倒扣）
    expect(calcStreak(checkins, 'h-1', '2026-06-15', skip, 1)).toBe(0);
    expect(calcLongestStreak(checkins, 'h-1', skip, 1)).toBe(7);
    expect(calcAllTimeLongestStreak([habit], checkins)).toBe(7);
  });

  it('keeps weekly full-attendance achievement unlocked even on subsequent Monday', () => {
    const habit = makeHabit({ createdAt: '2026-05-01T08:00:00.000Z' });
    // Full Mon-Sun week: 2026-06-01 ~ 2026-06-07
    const checkins = makeCheckins('h-1', [
      '2026-06-01',
      '2026-06-02',
      '2026-06-03',
      '2026-06-04',
      '2026-06-05',
      '2026-06-06',
      '2026-06-07',
    ]);
    // 到了下周三（本周 0 打卡），历史周全勤成就仍然已解锁
    expect(hasHistoricalPerfectWeek([habit], checkins, '2026-06-10')).toBe(true);
  });

  it('does not falsely award weekly full-attendance for an all-holiday week with zero checkins', () => {
    // 2026 春节假期为 2026-02-15 ~ 2026-02-23，覆盖 2026-02-16(周一) ~ 2026-02-22(周日) 整整 7 天
    const holidayHabit = makeHabit({
      createdAt: '2026-01-01T08:00:00.000Z',
      excludeHolidays: true,
      excludeWeekends: true,
    });
    // 仅在 1 月打过 1 次卡，春节整周 0 打卡不应获得「周全勤」
    const checkins = makeCheckins('h-1', ['2026-01-05']);
    expect(hasHistoricalPerfectWeek([holidayHabit], checkins, '2026-03-01')).toBe(false);
  });

  it('appReducer creates consistent single Checkin ID and clears activePomodoro on DELETE_GOAL', () => {
    const s1 = appReducer(initialAppState, {
      type: 'ADD_CHECKIN',
      payload: { habitId: 'h-1', date: '2026-06-01' },
    });
    expect(s1.checkins).toHaveLength(1);
    expect(isUuid(s1.checkins[0].id)).toBe(true);

    const s2 = appReducer(
      {
        ...s1,
        goals: [
          {
            id: 'goal-1',
            name: '读书',
            emoji: '📚',
            category: '学习',
            targetValue: 10,
            currentValue: 1,
            unit: '本',
            startDate: '2026-06-01',
            status: 'active',
            createdAt: '2026-06-01T00:00:00.000Z',
          },
        ],
        activePomodoro: {
          habitId: 'goal-1',
          goalId: 'goal-1',
          habitName: '读书',
          habitEmoji: '📚',
          workMinutes: 25,
          breakMinutes: 5,
          startedAt: 1000,
          totalCycles: 0,
          isBreak: false,
          phaseStartedAt: 1000,
        },
      },
      { type: 'DELETE_GOAL', payload: 'goal-1' },
    );
    expect(s2.goals).toHaveLength(0);
    expect(s2.activePomodoro).toBeNull();
    expect(s2.deletedGoalIds).toContain('goal-1');
  });
});

describe('period completion stats denominator accuracy', () => {
  it('only counts effective days from habit creation up to today (and excludes skipped days)', () => {
    // 6 月 20 日刚创建的每天习惯，今天是 6 月 20 日，打 1 次卡应为 100% 而非 3%
    const newHabit = makeHabit({ createdAt: '2026-06-20T09:00:00.000Z' });
    const checkins = makeCheckins('h-1', ['2026-06-20']);
    const monthRes = calcPeriodCompletionStats([newHabit], checkins, '2026-06-01', '2026-06-20');
    expect(monthRes.target).toBe(1);
    expect(monthRes.done).toBe(1);
    expect(monthRes.rate).toBe(100);

    // 跳过周末的每天习惯：2026-06-01(一) ~ 2026-06-07(日) 仅 5 个工作日
    const weekdayHabit = makeHabit({
      createdAt: '2026-06-01T08:00:00.000Z',
      excludeWeekends: true,
    });
    const fiveWorkdays = makeCheckins('h-1', [
      '2026-06-01',
      '2026-06-02',
      '2026-06-03',
      '2026-06-04',
      '2026-06-05',
    ]);
    const res = calcPeriodCompletionStats([weekdayHabit], fiveWorkdays, '2026-06-01', '2026-06-07');
    expect(res.target).toBe(5);
    expect(res.done).toBe(5);
    expect(res.rate).toBe(100);
  });
});

describe('generateId fallback when crypto.randomUUID is unavailable', () => {
  it('generates valid RFC 4122 v4 UUIDs via crypto.getRandomValues fallback', () => {
    const origCrypto = globalThis.crypto;
    vi.stubGlobal('crypto', {
      getRandomValues: origCrypto.getRandomValues.bind(origCrypto),
    });
    try {
      const a = generateId();
      const b = generateId();
      expect(isUuid(a)).toBe(true);
      expect(isUuid(b)).toBe(true);
      expect(a).not.toBe(b);
      expect(a[14]).toBe('4');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
