// 统计页：与小程序同结构（概览 / 本周战报 / 成就 / 四张图表 / 习惯明细）

import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import MiniTrendChart from '../components/MiniTrendChart';
import MiniBars from '../components/MiniBars';
import { formatLocalDate, getWeekStart, shiftDate, today } from '../utils/date';
import { calcStreak, buildSkipPredicate } from '../utils/streak';
import { goalMet } from '../utils/goals';

/** 图表标题 + 左右翻页箭头（与小程序一致：▶ 更新，◀ 更早） */
function ChartHead({
  title,
  offset,
  onOffset,
}: {
  title: string;
  offset: number;
  onOffset: (n: number) => void;
}) {
  return (
    <div className="flex items-center justify-between mb-2 mt-1">
      <h2 className="text-sm font-semibold" style={{ color: 'var(--muted)' }}>{title}</h2>
      <div className="flex items-center gap-2">
        <button
          onClick={() => onOffset(Math.max(0, offset - 1))}
          disabled={offset === 0}
          className="text-xs px-1.5 py-0.5"
          style={{ color: offset === 0 ? 'var(--muted-2)' : 'var(--accent)' }}
          aria-label="更新的时段"
        >
          ▶
        </button>
        <button
          onClick={() => onOffset(offset + 1)}
          className="text-xs px-1.5 py-0.5"
          style={{ color: 'var(--accent)' }}
          aria-label="更早的时段"
        >
          ◀
        </button>
      </div>
    </div>
  );
}

export default function StatsPage() {
  const { state } = useApp();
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
      if (dx > 50) setOffset(Math.max(0, offset - 1));
      else if (dx < -50) setOffset(offset + 1);
    },
  });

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
    (m, h) => Math.max(m, calcStreak(state.checkins, h.id, todayStr, buildSkipPredicate(h), h.dailyGoal ?? 1)),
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

  // ====== 四张图表（与小程序同口径） ======
  const checkinByDate = useMemo(() => {
    const m = new Map<string, number>();
    state.checkins.forEach((c) => m.set(c.date, (m.get(c.date) || 0) + 1));
    return m;
  }, [state.checkins]);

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
      return { label: `${i + 1}月`, value };
    });
  }, [checkinByDate, checkinYearOffset]);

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
      return { label: `${i + 1}月`, value };
    });
  }, [pomoByDate, pomoYearOffset]);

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
    const streak = calcStreak(state.checkins, h.id, todayStr, buildSkipPredicate(h), h.dailyGoal ?? 1);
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
        {/* 标题 + 数据入口（与小程序统计页一致） */}
        <div className="flex items-center justify-between gap-2 flex-wrap mb-3">
          <h1 className="ht-title">数据统计</h1>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => navigate('/backup')}
              className="rounded-xl px-2.5 py-1.5 text-white text-[11px] font-semibold active:scale-95 transition-transform shrink-0"
              style={{ background: 'var(--accent)' }}
            >
              💾 数据备份
            </button>
            <button
              onClick={() => navigate('/feedback')}
              className="rounded-xl px-2.5 py-1.5 text-[11px] font-medium active:scale-95 transition-transform shrink-0"
              style={{ background: 'var(--surface)', color: 'var(--red)', border: '1px solid var(--border)' }}
            >
              📞 联系
            </button>
          </div>
        </div>

        {/* 排行榜：保持醒目入口 */}
        <button
          onClick={() => navigate('/leaderboard')}
          className="w-full flex items-center justify-between rounded-2xl px-4 py-3 mb-3 text-white active:scale-[0.99] transition-transform"
          style={{
            background: 'linear-gradient(135deg,#fbbf24,#f59e0b)',
            boxShadow: '0 4px 14px rgba(245,158,11,.35)',
          }}
        >
          <span className="flex items-center gap-2.5">
            <span className="text-2xl leading-none">🏆</span>
            <span className="text-left leading-tight">
              <span className="block text-[14px] font-bold">排行榜</span>
              <span className="block text-[10px] opacity-90 mt-0.5">看看你排第几，和好友一起坚持</span>
            </span>
          </span>
          <span className="text-lg leading-none opacity-90">›</span>
        </button>

        {/* 数据备份入口卡片（与小程序统计页一致） */}
        <button
          onClick={() => navigate('/backup')}
          className="w-full ht-card flex items-center justify-between gap-3 p-4 mb-3 text-left active:scale-[0.99] transition-transform"
        >
          <span className="min-w-0">
            <span className="block text-[13px] font-semibold" style={{ color: 'var(--text)' }}>🛡️ 数据备份与迁移</span>
            <span className="block text-[11px] mt-0.5" style={{ color: 'var(--muted)' }}>
              导出/导入、云端备份、换机恢复、导出 CSV
            </span>
          </span>
          <span
            className="shrink-0 text-[11px] font-semibold px-2 py-1 rounded-lg"
            style={{ color: 'var(--accent)', background: 'var(--accent-soft)', border: '1px solid var(--accent-border)' }}
          >
            去备份 ›
          </span>
        </button>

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

        {/* 近 30 天打卡趋势 */}
        <ChartHead
          title="近 30 天打卡趋势"
          offset={checkinTrendOffset}
          onOffset={setCheckinTrendOffset}
        />
        <div className="ht-card px-2 py-3 mb-4" {...swipeHandlers(checkinTrendOffset, setCheckinTrendOffset)}>
          <MiniTrendChart data={trend30} color="#6366f1" unit="次" minStep={1} />
        </div>

        {/* 年度打卡柱状图 */}
        <ChartHead
          title={`${new Date().getFullYear() - checkinYearOffset} 年打卡统计`}
          offset={checkinYearOffset}
          onOffset={setCheckinYearOffset}
        />
        <div className="ht-card px-2 py-3 mb-4" {...swipeHandlers(checkinYearOffset, setCheckinYearOffset)}>
          <MiniBars data={yearBars} variant="checkin" />
        </div>

        {/* 近 30 天专注趋势 */}
        <ChartHead
          title="近 30 天专注趋势"
          offset={pomoTrendOffset}
          onOffset={setPomoTrendOffset}
        />
        <div className="ht-card px-2 py-3 mb-4" {...swipeHandlers(pomoTrendOffset, setPomoTrendOffset)}>
          <MiniTrendChart data={pomoTrend30} color="#10b981" unit="分钟" minStep={5} />
        </div>

        {/* 年度专注柱状图 */}
        <ChartHead
          title={`${new Date().getFullYear() - pomoYearOffset} 年专注统计`}
          offset={pomoYearOffset}
          onOffset={setPomoYearOffset}
        />
        <div className="ht-card px-2 py-3 mb-4" {...swipeHandlers(pomoYearOffset, setPomoYearOffset)}>
          <MiniBars data={pomoYearBars} variant="pomo" />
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
      </div>
    </div>
  );
}
