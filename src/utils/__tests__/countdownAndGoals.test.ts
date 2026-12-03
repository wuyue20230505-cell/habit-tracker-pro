import { describe, expect, it } from 'vitest';
import { diffDays, shiftDate } from '../date';
import {
  calcDays,
  isTomorrow,
  maxSolarDayForMonth,
  nextMonthlyDate,
  nextWeeklyDate,
  nextYearlyDate,
} from '../countdown';
import {
  evaluateGoal,
  goalCurrentValue,
  goalProgress,
  quotaOver,
  quotaRemaining,
} from '../goals';
import {
  buildCountdownNotifications,
  buildGoalNotifications,
  nextCountdownOccurrences,
} from '../notifications';
import { normalizeAppState } from '../migration';
import type { Countdown, Goal } from '../../types';

describe('UTC-safe date math & DST boundary safety', () => {
  it('computes exact calendar day diffs across US Spring-Forward & Fall-Back DST dates', () => {
    // 2026-03-08 (US spring forward 23h) and 2026-11-01 (US fall back 25h)
    expect(diffDays('2026-03-07', '2026-03-09')).toBe(2);
    expect(diffDays('2026-10-31', '2026-11-02')).toBe(2);
    expect(shiftDate('2026-03-07', 2)).toBe('2026-03-09');
    expect(shiftDate('2026-10-31', 2)).toBe('2026-11-02');
  });
});

describe('countdown calculations (solar / lunar / repeat / leap year / Feb guard)', () => {
  it('handles Feb 29 yearly repeat without falling onto Mar 1', () => {
    expect(nextYearlyDate('2026-03-01', 2, 29)).toBe('2028-02-29');
    expect(nextYearlyDate('2028-02-29', 2, 29)).toBe('2028-02-29');
  });

  it('skips months without day 31 for monthly repeat', () => {
    expect(nextMonthlyDate('2026-02-01', 31)).toBe('2026-03-31');
  });

  it('restricts solar month max days (Feb <= 29, Apr/Jun/Sep/Nov <= 30)', () => {
    expect(maxSolarDayForMonth(2)).toBe(29);
    expect(maxSolarDayForMonth(4)).toBe(30);
    expect(maxSolarDayForMonth(6)).toBe(30);
    expect(maxSolarDayForMonth(1)).toBe(31);
  });

  it('computes lunar yearly repeat across solar years accurately', () => {
    // 2026-02-17 = 农历 2026 年正月初一；次年正月初一为 2027-02-06
    const res = calcDays('2026-02-17', 'yearly', undefined, 'lunar', '2026-03-01');
    expect(res.nextDate).toBe('2027-02-06');
    expect(res.days).toBe(diffDays('2026-03-01', '2027-02-06'));
    expect(res.isPast).toBe(false);
  });

  it('aligns weekly repeat when selected weekday is today (days === 0)', () => {
    // 2026-06-01 is Monday (day 1)
    expect(nextWeeklyDate('2026-06-01', 1)).toBe('2026-06-01');
    const res = calcDays('2026-06-01', 'weekly', undefined, 'solar', '2026-06-01');
    expect(res.nextDate).toBe('2026-06-01');
    expect(res.days).toBe(0);
    expect(res.label).toBe('就是今天！');
  });

  it('checks isTomorrow accurately for solar & lunar events', () => {
    expect(isTomorrow('2026-06-02', 'none', 'solar', '2026-06-01')).toBe(true);
    expect(isTomorrow('2026-06-01', 'none', 'solar', '2026-06-01')).toBe(false);
    // 2027-02-06 是农历正月初一，前一天是 2027-02-05
    expect(isTomorrow('2026-02-17', 'yearly', 'lunar', '2027-02-05')).toBe(true);
  });

  it('computes multiple lunar yearly occurrences for notifications', () => {
    const cd: Countdown = {
      id: 'cd-1',
      name: '春节',
      color: '#FF8C5A',
      targetDate: '2026-02-17',
      calendarType: 'lunar',
      repeat: 'yearly',
      remindEnabled: true,
      createdAt: '2026-01-01T00:00:00.000Z',
    };
    const occ = nextCountdownOccurrences(cd, 3, '2026-03-01');
    expect(occ).toEqual(['2027-02-06', '2028-01-26', '2029-02-13']);
  });
});

describe('quit-quota 0-limit goals & notification copy', () => {
  const zeroQuotaGoal: Goal = {
    id: 'g-zero',
    name: '零熬夜挑战',
    emoji: '🌙',
    category: '熬夜',
    mode: 'quit-quota',
    targetValue: 0,
    currentValue: 0,
    unit: '次',
    startDate: '2026-06-01',
    endDate: '2026-06-30',
    status: 'active',
    remindEnabled: true,
    createdAt: '2026-06-01T00:00:00.000Z',
    events: [],
  };

  it('does not falsely complete or show 100% while active with 0 events, and evaluates accurately after endDate', () => {
    expect(goalProgress(zeroQuotaGoal, '2026-06-10')).toBe(0);
    expect(quotaRemaining(zeroQuotaGoal, '2026-06-10')).toBe(0);
    expect(quotaOver(zeroQuotaGoal, '2026-06-10')).toBe(0);

    // 周期内未结束不结算
    expect(evaluateGoal(zeroQuotaGoal, '2026-06-30').status).toBe('active');

    // 到期后 0 次 -> met
    const settledMet = evaluateGoal(zeroQuotaGoal, '2026-07-01');
    expect(settledMet.status).toBe('completed');
    expect(settledMet.outcome).toBe('met');

    // 若周期内超限 1 次 -> 进度条显示 100%（超支），到期后结算为 exceeded
    const broken: Goal = {
      ...zeroQuotaGoal,
      events: [{ id: 'ev-1', date: '2026-06-15' }],
    };
    expect(goalProgress(broken, '2026-06-20')).toBe(100);
    expect(quotaOver(broken, '2026-06-20')).toBe(1);
    const settledExceeded = evaluateGoal(broken, '2026-07-01');
    expect(settledExceeded.status).toBe('completed');
    expect(settledExceeded.outcome).toBe('exceeded');
  });

  it('uses goalCurrentValue in goal notifications (never stuck at 0 for quit goals)', () => {
    const quotaWithEvents: Goal = {
      ...zeroQuotaGoal,
      id: 'g-quota',
      targetValue: 3,
      events: [
        { id: 'e1', date: '2026-06-05' },
        { id: 'e2', date: '2026-06-12' },
      ],
    };
    expect(goalCurrentValue(quotaWithEvents, '2026-06-29')).toBe(2);

    const state = normalizeAppState({ goals: [quotaWithEvents] });
    let id = 1;
    const notes = buildGoalNotifications(
      state,
      () => id++,
      '2026-06-29',
      new Date('2026-06-29T10:00:00').getTime(),
    );
    expect(notes).toHaveLength(1);
    expect(notes[0].body).toContain('进度 2/3 次');
  });

  it('says 今天就是 instead of 明天就是 when one-shot countdown is today', () => {
    const cd: Countdown = {
      id: 'cd-today',
      name: '纪念日',
      color: '#FF8C5A',
      targetDate: '2026-06-15',
      calendarType: 'solar',
      repeat: 'none',
      remindEnabled: true,
      createdAt: '2026-06-01T00:00:00.000Z',
    };
    const state = normalizeAppState({ countdowns: [cd] });
    let id = 1;
    const notes = buildCountdownNotifications(
      state,
      () => id++,
      '2026-06-15',
      new Date('2026-06-15T10:00:00').getTime(),
    );
    expect(notes).toHaveLength(1);
    expect(notes[0].body).toBe('今天就是纪念日！');
  });

  it('computes repeating countdown notification copy relative to the notification fire date (明天, not 还有 19 天)', () => {
    const cd: Countdown = {
      id: 'cd-repeat',
      name: '发薪日',
      color: '#5BB5B0',
      targetDate: '2026-06-20',
      calendarType: 'solar',
      repeat: 'monthly',
      remindEnabled: true,
      createdAt: '2026-01-01T00:00:00.000Z',
    };
    const state = normalizeAppState({ countdowns: [cd] });
    let id = 1;
    const notes = buildCountdownNotifications(
      state,
      () => id++,
      '2026-06-01',
      new Date('2026-06-01T10:00:00').getTime(),
    );
    expect(notes).toHaveLength(4);
    // 每条通知均在发生日前一天 20:00 触发，因此触发当天的文案应为「明天」而非排期当天的「还有 19 天」
    expect(notes[0].body).toBe('下一次：2026-06-20（明天）');
    expect(notes[1].body).toBe('下一次：2026-07-20（明天）');
  });
});
