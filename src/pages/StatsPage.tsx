// 统计页：与小程序同结构（概览 / 本周战报 / 成就 / 四张图表 / 习惯明细）

import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { resolveWeekStartsOn } from '../config/app';
import { useI18n } from '../i18n';
import MiniTrendChart from '../components/MiniTrendChart';
import MiniBars from '../components/MiniBars';
import { HabitIcon, UiIcon, type UiIconName } from '../components/AppIcon';
import { getMonthName, getWeekRange, shiftDate, today } from '../utils/date';
import { calcStreak, buildSkipPredicate } from '../utils/streak';
import { goalMet } from '../utils/goals';
import {
  calcAllTimeLongestStreak,
  calcDayScheduledProgress,
  calcPeriodCompletionStats,
  calcWeekReport,
  hasHistoricalPerfectWeek,
} from '../utils/stats';

/** 图表标题 + 左右翻页箭头：左更早，右更新 */
function ChartHead({
  title,
  offset,
  onOffset,
  earlierLabel,
  newerLabel,
}: {
  title: string;
  offset: number;
  onOffset: (n: number) => void;
  earlierLabel: string;
  newerLabel: string;
}) {
  return (
    <div className="flex items-center justify-between mb-2 mt-1">
      <h2 className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>{title}</h2>
      <div className="flex items-center gap-1">
        <button
          onClick={() => onOffset(offset + 1)}
          className="ht-icon-btn !w-7 !h-7"
          style={{ color: 'var(--accent)' }}
          aria-label={earlierLabel}
        >
          <UiIcon name="chevron-left" size={15} />
        </button>
        <button
          onClick={() => onOffset(Math.max(0, offset - 1))}
          disabled={offset === 0}
          className="ht-icon-btn !w-7 !h-7 disabled:opacity-25"
          style={{ color: 'var(--accent)' }}
          aria-label={newerLabel}
        >
          <UiIcon name="chevron-right" size={15} />
        </button>
      </div>
    </div>
  );
}

export default function StatsPage() {
  const { state } = useApp();
  const { t, lang } = useI18n();
  const navigate = useNavigate();
  const [checkinTrendOffset, setCheckinTrendOffset] = useState(0);
  const [checkinYearOffset, setCheckinYearOffset] = useState(0);
  const [pomoTrendOffset, setPomoTrendOffset] = useState(0);
  const [pomoYearOffset, setPomoYearOffset] = useState(0);
  const touchStartX = useRef(0);

  const swipeHandlers = (offset: number, setOffset: (v: number) => void) => ({
    onTouchStart: (e: React.TouchEvent) => { touchStartX.current = e.touches[0].clientX; },
    onTouchEnd: (e: React.TouchEvent) => {
      const dx = e.changedTouches[0].clientX - touchStartX.current;
      if (dx > 50) setOffset(offset + 1);
      else if (dx < -50) setOffset(Math.max(0, offset - 1));
    },
  });

  const activeHabits = state.habits.filter((h) => !h.archived);
  const realCheckins = useMemo(
    () => state.checkins.filter((c) => !c.skipped),
    [state.checkins],
  );

  const todayStr = today();
  const weekStartsOn = resolveWeekStartsOn(state.settings?.weekStartsOn, lang);
  const { start: weekStart, end: weekEnd } = getWeekRange(todayStr, weekStartsOn);
  const monthPrefix = todayStr.slice(0, 7);
  const yearPrefix = String(new Date().getFullYear());

  const monthStats = useMemo(
    () => calcPeriodCompletionStats(activeHabits, state.checkins, `${monthPrefix}-01`, todayStr),
    [activeHabits, state.checkins, monthPrefix, todayStr],
  );

  const yearStats = useMemo(
    () => calcPeriodCompletionStats(activeHabits, state.checkins, `${yearPrefix}-01-01`, todayStr),
    [activeHabits, state.checkins, yearPrefix, todayStr],
  );

  const weekStats = useMemo(
    () => calcPeriodCompletionStats(activeHabits, state.checkins, weekStart, weekEnd),
    [activeHabits, state.checkins, weekStart, weekEnd],
  );
  const weekRate = weekStats.rate;

  const todayProgress = useMemo(
    () => calcDayScheduledProgress(activeHabits, state.checkins, todayStr),
    [activeHabits, state.checkins, todayStr],
  );

  const totalPomodoroMinutes = (state.pomodoroRecords || []).reduce((s, r) => s + r.minutes, 0);
  const goalsMetCount = state.goals.filter((g) => g.status === 'completed' && goalMet(g)).length;
  const goalsExceeded = state.goals.filter((g) => g.status === 'completed' && !goalMet(g)).length;
  const goalsActive = state.goals.filter((g) => g.status === 'active').length;

  const weekReport = useMemo(
    () => calcWeekReport(activeHabits, state.checkins, weekStart, weekEnd, todayStr),
    [activeHabits, state.checkins, weekStart, weekEnd, todayStr],
  );

  const maxStreak = useMemo(
    () => calcAllTimeLongestStreak(state.habits, state.checkins),
    [state.habits, state.checkins],
  );

  const everPerfectWeek = useMemo(
    () => weekReport.perfectDays >= 7 || hasHistoricalPerfectWeek(state.habits, state.checkins, todayStr, weekStartsOn),
    [weekReport.perfectDays, state.habits, state.checkins, todayStr, weekStartsOn],
  );

  const achievements: { id: string; icon: UiIconName; name: string; desc: string; earned: boolean }[] = [
    { id: 'week', icon: 'award', name: t('stats.ach.weekName'), desc: t('stats.ach.weekDesc'), earned: everPerfectWeek },
    { id: 'streak7', icon: 'flame', name: t('stats.ach.streak7Name'), desc: t('stats.ach.streak7Desc'), earned: maxStreak >= 7 },
    { id: 'streak30', icon: 'gem', name: t('stats.ach.streak30Name'), desc: t('stats.ach.streak30Desc'), earned: maxStreak >= 30 },
    { id: 'check100', icon: 'checkin', name: t('stats.ach.check100Name'), desc: t('stats.ach.check100Desc'), earned: realCheckins.length >= 100 },
    { id: 'pomo10', icon: 'stopwatch', name: t('stats.ach.pomo10Name'), desc: t('stats.ach.pomo10Desc'), earned: totalPomodoroMinutes >= 600 },
    { id: 'goal1', icon: 'goals', name: t('stats.ach.goal1Name'), desc: t('stats.ach.goal1Desc'), earned: goalsMetCount >= 1 },
  ];

  const checkinByDate = useMemo(() => {
    const m = new Map<string, number>();
    realCheckins.forEach((c) => m.set(c.date, (m.get(c.date) || 0) + 1));
    return m;
  }, [realCheckins]);

  const pomoByDate = useMemo(() => {
    const m = new Map<string, number>();
    (state.pomodoroRecords || []).forEach((r) => m.set(r.date, (m.get(r.date) || 0) + r.minutes));
    return m;
  }, [state.pomodoroRecords]);

  const trend30 = useMemo(() => {
    return Array.from({ length: 30 }, (_, i) => {
      const ds = shiftDate(todayStr, -(29 - i) - checkinTrendOffset * 30);
      return {
        label: `${Number(ds.slice(5, 7))}/${Number(ds.slice(8, 10))}`,
        value: checkinByDate.get(ds) || 0,
      };
    });
  }, [checkinByDate, checkinTrendOffset, todayStr]);

  const yearBars = useMemo(() => {
    const yr = new Date().getFullYear() - checkinYearOffset;
    return Array.from({ length: 12 }, (_, i) => {
      const prefix = `${yr}-${String(i + 1).padStart(2, '0')}`;
      let value = 0;
      checkinByDate.forEach((n, d) => { if (d.startsWith(prefix)) value += n; });
      return { label: getMonthName(i, lang), value };
    });
  }, [checkinByDate, checkinYearOffset, lang]);

  const pomoTrend30 = useMemo(() => {
    return Array.from({ length: 30 }, (_, i) => {
      const ds = shiftDate(todayStr, -(29 - i) - pomoTrendOffset * 30);
      return {
        label: `${Number(ds.slice(5, 7))}/${Number(ds.slice(8, 10))}`,
        value: pomoByDate.get(ds) || 0,
      };
    });
  }, [pomoByDate, pomoTrendOffset, todayStr]);

  const pomoYearBars = useMemo(() => {
    const yr = new Date().getFullYear() - pomoYearOffset;
    return Array.from({ length: 12 }, (_, i) => {
      const prefix = `${yr}-${String(i + 1).padStart(2, '0')}`;
      let value = 0;
      pomoByDate.forEach((n, d) => { if (d.startsWith(prefix)) value += n; });
      return { label: getMonthName(i, lang), value };
    });
  }, [pomoByDate, pomoYearOffset, lang]);

  const habitStats = activeHabits.map((h) => {
    const checkins = realCheckins.filter((c) => c.habitId === h.id);
    const byDate = new Map<string, number>();
    checkins.forEach((c) => byDate.set(c.date, (byDate.get(c.date) || 0) + 1));
    const cap = h.dailyGoal ?? 1;
    const monthCount = [...byDate.entries()].filter(([d]) => d.startsWith(monthPrefix))
      .reduce((sum, [, cnt]) => sum + Math.min(cnt, cap), 0);
    const total = [...byDate.values()].reduce((s, cnt) => s + Math.min(cnt, cap), 0);
    const weekCount = [...byDate.entries()].filter(([d]) => d >= weekStart && d <= weekEnd)
      .reduce((sum, [, cnt]) => sum + Math.min(cnt, cap), 0);
    const streak = calcStreak(state.checkins, h.id, todayStr, buildSkipPredicate(h), h.dailyGoal ?? 1);
    return { habit: h, weekCount, monthCount, total, streak };
  });

  const weekRingC = 2 * Math.PI * 26;
  const earlierLabel = t('stats.earlierPeriod');
  const newerLabel = t('stats.newerPeriod');

  return (
    <div className="ht-page">
      <div className="ht-wrap">
        <div className="flex items-center justify-between mb-3.5">
          <h1 className="ht-title">{t('stats.title')}</h1>
        </div>

        {/* 排行榜：克制精致的瑞士/Linear 卡片 */}
        <button
          onClick={() => navigate('/leaderboard')}
          className="w-full ht-card flex items-center justify-between px-4 py-3.5 mb-2.5 text-left"
          style={{ background: 'var(--accent-soft)', borderColor: 'var(--accent-border)' }}
        >
          <span className="flex items-center gap-3 min-w-0">
            <span
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
              style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
            >
              <UiIcon name="trophy" size={18} />
            </span>
            <span className="text-left leading-tight min-w-0">
              <span className="block text-[13.5px] font-bold truncate" style={{ color: 'var(--text)' }}>{t('stats.leaderboardTitle')}</span>
              <span className="block text-[11px] mt-0.5 truncate" style={{ color: 'var(--muted)' }}>{t('stats.leaderboardDesc')}</span>
            </span>
          </span>
          <UiIcon name="chevron-right" size={16} className="shrink-0 opacity-60" />
        </button>

        {/* 数据备份入口卡片 */}
        <button
          onClick={() => navigate('/backup')}
          className="w-full ht-card flex items-center justify-between gap-3 px-4 py-3.5 mb-3.5 text-left"
        >
          <span className="flex items-center gap-3 min-w-0">
            <span
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
              style={{ background: 'var(--surface)', color: 'var(--text-2)', border: '1px solid var(--border)' }}
            >
              <UiIcon name="cloud" size={18} />
            </span>
            <span className="min-w-0">
              <span className="block text-[13px] font-semibold truncate" style={{ color: 'var(--text)' }}>{t('stats.backupTitle')}</span>
              <span className="block text-[11px] mt-0.5 truncate" style={{ color: 'var(--muted)' }}>
                {t('stats.backupDesc')}
              </span>
            </span>
          </span>
          <span
            className="shrink-0 text-[11px] font-semibold px-2.5 py-1 rounded-lg"
            style={{ color: 'var(--accent)', background: 'var(--accent-soft)', border: '1px solid var(--accent-border)' }}
          >
            {t('stats.backupBtn')}
          </span>
        </button>

        {/* 非对称 Bento 概览仪表盘 */}
        <div className="grid grid-cols-5 gap-2.5 mb-2.5">
          <div className="ht-card col-span-3 p-3.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] font-medium" style={{ color: 'var(--muted)' }}>{t('stats.thisWeek')}</div>
              <div className="ht-display ht-num text-3xl font-bold leading-tight mt-0.5" style={{ color: 'var(--text)' }}>
                {weekRate}%
              </div>
              <div className="inline-flex items-center gap-1 mt-1.5 text-[10.5px] font-medium px-2 py-0.5 rounded-full ht-num" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
                <UiIcon name="flame" size={11} />
                <span>{t('stats.longestStreak')} {maxStreak}</span>
              </div>
            </div>
            <div className="relative w-16 h-16 shrink-0 flex items-center justify-center">
              <svg width="64" height="64" viewBox="0 0 64 64" className="-rotate-90">
                <circle cx="32" cy="32" r="26" fill="none" stroke="var(--surface-2)" strokeWidth="5.5" />
                <circle
                  cx="32"
                  cy="32"
                  r="26"
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth="5.5"
                  strokeLinecap="round"
                  strokeDasharray={weekRingC}
                  strokeDashoffset={weekRingC * (1 - Math.min(100, Math.max(0, weekRate)) / 100)}
                  className="transition-all duration-500 ease-out"
                />
              </svg>
              <UiIcon name="checkin" size={17} className="absolute text-[var(--accent)]" />
            </div>
          </div>

          <div className="col-span-2 flex flex-col gap-2.5">
            <div className="ht-card flex-1 px-3 py-2.5 flex flex-col justify-center">
              <div className="text-[10px]" style={{ color: 'var(--muted)' }}>{t('stats.thisMonth')}</div>
              <div className="ht-display ht-num text-xl font-bold leading-tight mt-0.5" style={{ color: 'var(--text)' }}>
                {monthStats.rate}%
              </div>
            </div>
            <div className="ht-card flex-1 px-3 py-2.5 flex flex-col justify-center">
              <div className="text-[10px]" style={{ color: 'var(--muted)' }}>{t('stats.totalFocus')}</div>
              <div className="flex items-baseline gap-1 mt-0.5">
                <span className="ht-display ht-num text-xl font-bold leading-tight" style={{ color: 'var(--green)' }}>
                  {Math.round(totalPomodoroMinutes / 60)}h
                </span>
                <span className="text-[9.5px] ht-num truncate" style={{ color: 'var(--muted-2)' }}>
                  {totalPomodoroMinutes}m
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 mb-4">
          <div className="ht-card py-2.5 px-2 text-center">
            <div className="ht-num text-base font-bold" style={{ color: 'var(--text)' }}>{yearStats.rate}%</div>
            <div className="text-[10px] mt-0.5" style={{ color: 'var(--muted)' }}>{t('stats.thisYear')}</div>
          </div>
          <div className="ht-card py-2.5 px-2 text-center">
            <div className="ht-num text-base font-bold" style={{ color: 'var(--text)' }}>{todayProgress.done}/{todayProgress.scheduled}</div>
            <div className="text-[10px] mt-0.5" style={{ color: 'var(--muted)' }}>{t('stats.today')}</div>
          </div>
          <div className="ht-card py-2.5 px-2 text-center">
            <div className="ht-num text-base font-bold" style={{ color: 'var(--text)' }}>{goalsMetCount}</div>
            <div className="text-[10px] mt-0.5" style={{ color: 'var(--muted)' }}>{t('stats.goalsMet')}</div>
            <div className="text-[9px] mt-0.5 ht-num truncate" style={{ color: 'var(--muted-2)' }}>
              {t('stats.goalsSub', { exceeded: goalsExceeded, active: goalsActive })}
            </div>
          </div>
        </div>

        {/* 本周战报 */}
        <h2 className="text-xs font-semibold uppercase tracking-wider mb-2" style={{ color: 'var(--muted)' }}>{t('stats.weekReport')}</h2>
        <div className="ht-card grid grid-cols-4 py-3 mb-4">
          {[
            { num: weekReport.perfectDays, label: t('stats.perfectDays') },
            { num: weekReport.activeDays, label: t('stats.activeDays') },
            { num: weekReport.total, label: t('stats.totalTimes') },
            { num: maxStreak, label: t('stats.longestStreak') },
          ].map((s) => (
            <div key={s.label} className="text-center">
              <div className="text-lg font-bold ht-num" style={{ color: 'var(--text)' }}>{s.num}</div>
              <div className="text-[10px]" style={{ color: 'var(--muted)' }}>{s.label}</div>
            </div>
          ))}
        </div>

        {/* 成就 */}
        <h2 className="text-xs font-semibold uppercase tracking-wider mb-2" style={{ color: 'var(--muted)' }}>{t('stats.achievements')}</h2>
        <div className="grid grid-cols-3 gap-2 mb-4">
          {achievements.map((a) => (
            <div
              key={a.id}
              className="rounded-xl p-3 text-center flex flex-col items-center"
              style={{
                background: a.earned ? 'var(--accent-soft)' : 'var(--surface)',
                border: `1px solid ${a.earned ? 'var(--accent-border)' : 'var(--border)'}`,
                opacity: a.earned ? 1 : 0.55,
              }}
            >
              <div
                className="w-8 h-8 rounded-lg flex items-center justify-center mb-1.5"
                style={{
                  background: a.earned ? 'var(--accent)' : 'var(--surface-2)',
                  color: a.earned ? 'var(--accent-fg)' : 'var(--muted)',
                }}
              >
                <UiIcon name={a.icon} size={16} />
              </div>
              <div className="text-[11px] font-semibold" style={{ color: 'var(--text)' }}>{a.name}</div>
              <div className="text-[9px] mt-0.5 leading-tight" style={{ color: 'var(--muted)' }}>
                {a.earned ? a.desc : t('stats.locked')}
              </div>
            </div>
          ))}
        </div>

        {/* 近 30 天打卡趋势 */}
        <ChartHead
          title={t('stats.chartCheckin30')}
          offset={checkinTrendOffset}
          onOffset={setCheckinTrendOffset}
          earlierLabel={earlierLabel}
          newerLabel={newerLabel}
        />
        <div className="ht-card px-2 py-3 mb-4" {...swipeHandlers(checkinTrendOffset, setCheckinTrendOffset)}>
          <MiniTrendChart data={trend30} color="var(--accent)" unit={t('stats.unitTimes')} minStep={1} />
        </div>

        {/* 年度打卡柱状图 */}
        <ChartHead
          title={t('stats.chartCheckinYear', { year: new Date().getFullYear() - checkinYearOffset })}
          offset={checkinYearOffset}
          onOffset={setCheckinYearOffset}
          earlierLabel={earlierLabel}
          newerLabel={newerLabel}
        />
        <div className="ht-card px-2 py-3 mb-4" {...swipeHandlers(checkinYearOffset, setCheckinYearOffset)}>
          <MiniBars data={yearBars} variant="checkin" />
        </div>

        {/* 近 30 天专注趋势 */}
        <ChartHead
          title={t('stats.chartPomo30')}
          offset={pomoTrendOffset}
          onOffset={setPomoTrendOffset}
          earlierLabel={earlierLabel}
          newerLabel={newerLabel}
        />
        <div className="ht-card px-2 py-3 mb-4" {...swipeHandlers(pomoTrendOffset, setPomoTrendOffset)}>
          <MiniTrendChart data={pomoTrend30} color="var(--green)" unit={t('stats.unitMinutes')} minStep={5} />
        </div>

        {/* 年度专注柱状图 */}
        <ChartHead
          title={t('stats.chartPomoYear', { year: new Date().getFullYear() - pomoYearOffset })}
          offset={pomoYearOffset}
          onOffset={setPomoYearOffset}
          earlierLabel={earlierLabel}
          newerLabel={newerLabel}
        />
        <div className="ht-card px-2 py-3 mb-4" {...swipeHandlers(pomoYearOffset, setPomoYearOffset)}>
          <MiniBars data={pomoYearBars} variant="pomo" />
        </div>

        {/* 习惯明细 */}
        <h2 className="text-xs font-semibold uppercase tracking-wider mb-2" style={{ color: 'var(--muted)' }}>{t('stats.habitBreakdown')}</h2>
        {habitStats.length === 0 ? (
          <div className="ht-surface py-8 text-center mb-4">
            <div className="text-sm" style={{ color: 'var(--text-2)' }}>{t('stats.noData')}</div>
            <div className="text-xs mt-1" style={{ color: 'var(--muted)' }}>{t('stats.noDataHint')}</div>
          </div>
        ) : (
          <div className="space-y-2 mb-4">
            {habitStats.map(({ habit, weekCount, monthCount, total, streak }) => (
              <button
                key={habit.id}
                type="button"
                onClick={() => navigate(`/habits/${habit.id}`)}
                className="w-full ht-card flex items-center gap-3 p-3 text-left"
              >
                <div
                  className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 overflow-hidden"
                  style={{ background: 'var(--surface)', color: 'var(--text)', border: '1px solid var(--border)' }}
                >
                  <HabitIcon emoji={habit.emoji} iconImage={habit.iconImage} size={18} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-semibold truncate" style={{ color: 'var(--text)' }}>{habit.name}</div>
                  <div className="text-[10px] mt-0.5 ht-num" style={{ color: 'var(--muted)' }}>
                    {t('stats.habitRowSub', { week: weekCount, month: monthCount, total })}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-base font-bold ht-num" style={{ color: 'var(--accent)' }}>{streak}</div>
                  <div className="text-[9px]" style={{ color: 'var(--muted)' }}>{t('stats.streakDays')}</div>
                </div>
                <UiIcon name="chevron-right" size={15} className="shrink-0 opacity-45" />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
