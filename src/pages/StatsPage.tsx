// 统计页：与小程序同结构（概览 / 本周战报 / 成就 / 习惯明细），
// App 独有图表收进「更多数据」折叠区。

import { useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import OverviewCards from '../components/OverviewCards';
import TrendChart from '../components/TrendChart';
import WeeklyChart from '../components/WeeklyChart';
import MonthlyHeatmap from '../components/MonthlyHeatmap';
import YearlyChart from '../components/YearlyChart';
import HabitBreakdown from '../components/HabitBreakdown';
import BackupPanel from '../components/BackupPanel';
import { formatLocalDate, getWeekStart, shiftDate, today } from '../utils/date';
import { calcStreak, buildSkipPredicate } from '../utils/streak';
import { goalMet } from '../utils/goals';

export default function StatsPage() {
  const { state } = useApp();
  const [habitId, setHabitId] = useState<string>('');
  const [year, setYear] = useState(new Date().getFullYear());

  const activeHabits = state.habits.filter((h) => !h.archived);
  const todayStr = today();
  const weekStart = formatLocalDate(getWeekStart(new Date()));
  const weekEnd = shiftDate(weekStart, 6);
  const monthPrefix = todayStr.slice(0, 7);
  const yearPrefix = String(new Date().getFullYear());

  // 本月完成率
  const monthStats = useMemo(() => {
    let target = 0; let done = 0;
    activeHabits.forEach((h) => {
      const cap = h.dailyGoal ?? 1;
      const f = h.frequency;
      if (f.type === 'daily') {
        const daysInMonth = new Date(Number(monthPrefix.slice(0, 4)), Number(monthPrefix.slice(5, 7)), 0).getDate();
        target += cap * daysInMonth;
      } else if (f.type === 'weekly') {
        target += f.count * cap * 4.3;
      } else {
        target += f.count * cap;
      }
      const byDate = new Map<string, number>();
      state.checkins.forEach((c) => {
        if (c.habitId === h.id && c.date.startsWith(monthPrefix)) byDate.set(c.date, (byDate.get(c.date) || 0) + 1);
      });
      byDate.forEach((cnt) => { done += Math.min(cnt, cap); });
    });
    return { target: Math.round(target), done, rate: target > 0 ? Math.round((done / target) * 100) : 0 };
  }, [activeHabits, state.checkins, monthPrefix]);

  // 本年完成率
  const yearStats = useMemo(() => {
    let target = 0; let done = 0;
    activeHabits.forEach((h) => {
      const cap = h.dailyGoal ?? 1;
      const f = h.frequency;
      if (f.type === 'daily') {
        const now = new Date();
        const startOfYear = new Date(now.getFullYear(), 0, 1);
        const days = Math.floor((now.getTime() - startOfYear.getTime()) / 86400000) + 1;
        target += cap * days;
      } else if (f.type === 'weekly') {
        const now = new Date();
        const startOfYear = new Date(now.getFullYear(), 0, 1);
        const weeks = Math.ceil((now.getTime() - startOfYear.getTime()) / (7 * 86400000));
        target += f.count * cap * Math.max(1, weeks);
      } else {
        target += f.count * cap * (new Date().getMonth() + 1);
      }
      const byDate = new Map<string, number>();
      state.checkins.forEach((c) => {
        if (c.habitId === h.id && c.date.startsWith(yearPrefix)) byDate.set(c.date, (byDate.get(c.date) || 0) + 1);
      });
      byDate.forEach((cnt) => { done += Math.min(cnt, cap); });
    });
    return { target: Math.round(target), done, rate: target > 0 ? Math.round((done / target) * 100) : 0 };
  }, [activeHabits, state.checkins, yearPrefix]);

  // 本周完成率
  const weekTarget = useMemo(() => activeHabits.reduce((sum, h) => {
    const cap = h.dailyGoal ?? 1;
    return sum + (h.frequency.type === 'daily' ? cap * 7 : h.frequency.count * cap);
  }, 0), [activeHabits]);

  const weekDone = useMemo(() => activeHabits.reduce((sum, h) => {
    const cap = h.dailyGoal ?? 1;
    const byDate = new Map<string, number>();
    state.checkins.filter((c) => c.habitId === h.id && c.date >= weekStart && c.date <= weekEnd)
      .forEach((c) => byDate.set(c.date, (byDate.get(c.date) || 0) + 1));
    return sum + [...byDate.values()].reduce((s, cnt) => s + Math.min(cnt, cap), 0);
  }, 0), [activeHabits, state.checkins, weekStart, weekEnd]);
  const weekRate = weekTarget > 0 ? Math.round((weekDone / weekTarget) * 100) : 0;

  const todayDone = activeHabits.filter((h) => {
    const cap = h.dailyGoal ?? 1;
    const cnt = state.checkins.filter((c) => c.habitId === h.id && c.date === todayStr).length;
    return Math.min(cnt, cap) >= cap;
  }).length;

  const totalPomodoroMinutes = (state.pomodoroRecords || []).reduce((s, r) => s + r.minutes, 0);
  const goalsMetCount = state.goals.filter((g) => g.status === 'completed' && goalMet(g)).length;
  const goalsExceeded = state.goals.filter((g) => g.status === 'completed' && !goalMet(g)).length;
  const goalsActive = state.goals.filter((g) => g.status === 'active').length;

  // 本周战报
  const weekReport = useMemo(() => {
    const inWeek = state.checkins.filter((c) => c.date >= weekStart && c.date <= weekEnd);
    const activeDays = new Set(inWeek.map((c) => c.date)).size;
    let perfectDays = 0;
    if (activeHabits.length > 0) {
      for (let i = 0; i < 7; i++) {
        const d = shiftDate(weekStart, i);
        if (d > todayStr) break;
        const all = activeHabits.every((h) => {
          const cnt = state.checkins.filter((c) => c.habitId === h.id && c.date === d).length;
          return cnt >= (h.dailyGoal ?? 1);
        });
        if (all) perfectDays++;
      }
    }
    return { total: inWeek.length, activeDays, perfectDays };
  }, [state.checkins, activeHabits, weekStart, weekEnd, todayStr]);

  const maxStreak = activeHabits.reduce(
    (m, h) => Math.max(m, calcStreak(state.checkins, h.id, todayStr, buildSkipPredicate(h))),
    0
  );

  const achievements = [
    { id: 'week', icon: '🏅', name: '周全勤', desc: '一周 7 天全部完成', earned: weekReport.perfectDays >= 7 },
    { id: 'streak7', icon: '🔥', name: '坚持一周', desc: '任一习惯连续 7 天', earned: maxStreak >= 7 },
    { id: 'streak30', icon: '💎', name: '月度铁人', desc: '任一习惯连续 30 天', earned: maxStreak >= 30 },
    { id: 'check100', icon: '💯', name: '百次打卡', desc: '累计打卡 100 次', earned: state.checkins.length >= 100 },
    { id: 'pomo10', icon: '⏱️', name: '专注 10 小时', desc: '累计专注 600 分钟', earned: totalPomodoroMinutes >= 600 },
    { id: 'goal1', icon: '🎯', name: '目标达成', desc: '完成 1 个目标', earned: goalsMetCount >= 1 },
  ];

  const habitStats = activeHabits.map((h) => {
    const checkins = state.checkins.filter((c) => c.habitId === h.id);
    const byDate = new Map<string, number>();
    checkins.forEach((c) => byDate.set(c.date, (byDate.get(c.date) || 0) + 1));
    const cap = h.dailyGoal ?? 1;
    const monthCount = [...byDate.entries()].filter(([d]) => d.startsWith(monthPrefix))
      .reduce((sum, [, cnt]) => sum + Math.min(cnt, cap), 0);
    const total = [...byDate.values()].reduce((s, cnt) => s + Math.min(cnt, cap), 0);
    const weekCount = [...byDate.entries()].filter(([d]) => d >= weekStart && d <= weekEnd)
      .reduce((sum, [, cnt]) => sum + Math.min(cnt, cap), 0);
    const streak = calcStreak(state.checkins, h.id, todayStr, buildSkipPredicate(h));
    return { habit: h, weekCount, monthCount, total, streak };
  });

  const statCards = [
    { num: `${weekRate}%`, label: '本周' },
    { num: `${monthStats.rate}%`, label: '本月' },
    { num: `${yearStats.rate}%`, label: '本年' },
    { num: `${todayDone}/${activeHabits.length}`, label: '今日' },
  ];

  return (
    <div className="ht-page">
      <div className="ht-wrap">
        <div className="flex items-center gap-3 mb-4">
          <h1 className="ht-title flex-1">数据统计</h1>
          <span className="ht-sub">你的打卡数据总览</span>
        </div>

        <div className="mb-3">
          <BackupPanel />
        </div>

        {/* 概览 */}
        <div className="grid grid-cols-4 gap-2 mb-2">
          {statCards.map((c) => (
            <div key={c.label} className="ht-card py-3 text-center">
              <div className="text-lg font-bold" style={{ color: 'var(--text)' }}>{c.num}</div>
              <div className="text-[10px] mt-0.5" style={{ color: 'var(--muted)' }}>{c.label}</div>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2 mb-4">
          <div className="ht-card py-3 text-center">
            <div className="text-lg font-bold" style={{ color: 'var(--text)' }}>{goalsMetCount}</div>
            <div className="text-[10px]" style={{ color: 'var(--muted)' }}>目标达成</div>
            <div className="text-[9px] mt-0.5" style={{ color: 'var(--muted-2)' }}>未达标 {goalsExceeded} · 进行中 {goalsActive}</div>
          </div>
          <div className="ht-card py-3 text-center">
            <div className="text-lg font-bold" style={{ color: 'var(--text)' }}>{Math.round(totalPomodoroMinutes / 60)}h</div>
            <div className="text-[10px]" style={{ color: 'var(--muted)' }}>累计专注</div>
            <div className="text-[9px] mt-0.5" style={{ color: 'var(--muted-2)' }}>{totalPomodoroMinutes} 分钟</div>
          </div>
        </div>

        {/* 本周战报 */}
        <h2 className="text-sm font-semibold mb-2" style={{ color: 'var(--text)' }}>本周战报</h2>
        <div className="ht-card grid grid-cols-4 py-3 mb-4">
          {[
            { num: weekReport.perfectDays, label: '全勤天' },
            { num: weekReport.activeDays, label: '有打卡' },
            { num: weekReport.total, label: '总次数' },
            { num: maxStreak, label: '最长连续' },
          ].map((s) => (
            <div key={s.label} className="text-center">
              <div className="text-lg font-bold" style={{ color: 'var(--text)' }}>{s.num}</div>
              <div className="text-[10px]" style={{ color: 'var(--muted)' }}>{s.label}</div>
            </div>
          ))}
        </div>

        {/* 成就 */}
        <h2 className="text-sm font-semibold mb-2" style={{ color: 'var(--text)' }}>成就</h2>
        <div className="grid grid-cols-3 gap-2 mb-4">
          {achievements.map((a) => (
            <div
              key={a.id}
              className="rounded-xl p-2.5 text-center"
              style={{
                background: a.earned ? 'var(--accent-soft)' : 'var(--surface)',
                border: `1px solid ${a.earned ? 'var(--accent-border)' : 'var(--border)'}`,
                opacity: a.earned ? 1 : 0.6,
              }}
            >
              <div className="text-xl">{a.icon}</div>
              <div className="text-[11px] font-medium mt-0.5" style={{ color: 'var(--text)' }}>{a.name}</div>
              <div className="text-[9px] mt-0.5 leading-tight" style={{ color: 'var(--muted)' }}>{a.earned ? a.desc : '未解锁'}</div>
            </div>
          ))}
        </div>

        {/* 习惯明细 */}
        <h2 className="text-sm font-semibold mb-2" style={{ color: 'var(--text)' }}>习惯明细</h2>
        {habitStats.length === 0 ? (
          <div className="ht-surface py-8 text-center mb-4">
            <div className="text-sm" style={{ color: 'var(--text-2)' }}>还没有数据</div>
            <div className="text-xs mt-1" style={{ color: 'var(--muted)' }}>创建习惯并开始打卡吧</div>
          </div>
        ) : (
          <div className="space-y-2 mb-4">
            {habitStats.map(({ habit, weekCount, monthCount, total, streak }) => (
              <div key={habit.id} className="ht-card flex items-center gap-3 p-3">
                <div
                  className="w-9 h-9 rounded-lg flex items-center justify-center text-lg shrink-0 overflow-hidden"
                  style={{ background: 'var(--surface-2)' }}
                >
                  {habit.iconImage ? <img src={habit.iconImage} className="w-full h-full object-cover" alt="" /> : habit.emoji}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium truncate" style={{ color: 'var(--text)' }}>{habit.name}</div>
                  <div className="text-[10px] mt-0.5" style={{ color: 'var(--muted)' }}>
                    本周 {weekCount} · 本月 {monthCount} · 累计 {total}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-base font-bold" style={{ color: 'var(--accent)' }}>{streak}</div>
                  <div className="text-[9px]" style={{ color: 'var(--muted)' }}>连续天</div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* App 独有图表：默认折叠 */}
        <details className="ht-card p-4">
          <summary className="text-sm font-semibold cursor-pointer select-none" style={{ color: 'var(--text)' }}>
            更多数据（图表）
          </summary>
          <div className="mt-4 space-y-4">
            <select
              value={habitId}
              onChange={(e) => setHabitId(e.target.value)}
              className="ht-input"
            >
              <option value="">全部习惯</option>
              {activeHabits.map((h) => (
                <option key={h.id} value={h.id}>{h.emoji} {h.name}</option>
              ))}
            </select>

            <OverviewCards
              habits={state.habits}
              checkins={state.checkins}
              pomodoroRecords={state.pomodoroRecords}
              habitId={habitId || undefined}
            />

            {!habitId && <HabitBreakdown habits={state.habits} checkins={state.checkins} />}

            <TrendChart checkins={state.checkins} habitId={habitId || undefined} days={30} />
            <WeeklyChart checkins={state.checkins} habitId={habitId || undefined} />
            <MonthlyHeatmap
              checkins={state.checkins}
              habitId={habitId || undefined}
              year={new Date().getFullYear()}
              month={new Date().getMonth()}
            />
            <YearlyChart
              checkins={state.checkins}
              habitId={habitId || undefined}
              year={year}
              onYearChange={setYear}
            />
          </div>
        </details>
      </div>
    </div>
  );
}
