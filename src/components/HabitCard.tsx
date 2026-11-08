import { useState, useMemo, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { useStreak } from '../hooks/useStreak';
import { shiftDate, today } from '../utils/date';
import type { Habit } from '../types';

interface Props {
  habit: Habit;
  selectedDate: string;
}

export default function HabitCard({ habit, selectedDate }: Props) {
  const { addCheckin, removeCheckin, getCheckinCount, isCheckedIn, startPomodoro, state } = useApp();
  const navigate = useNavigate();
  const [conflict, setConflict] = useState(false);
  const date = selectedDate;
  const checked = isCheckedIn(habit.id, date);
  const count = getCheckinCount(habit.id, date);
  const goal = habit.dailyGoal ?? 1;
  const todayDone = count >= goal;
  const isFuture = date > today();
  // 本习惯进行中的番茄钟 → 卡片下显示与专注页一致的进度条
  const activePomo = state.activePomodoro?.habitId === habit.id ? state.activePomodoro : null;
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!activePomo) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [activePomo?.phaseStartedAt, activePomo?.isBreak]);

  const pomoPhaseDuration = activePomo
    ? (activePomo.isBreak ? activePomo.breakMinutes : activePomo.workMinutes) * 60
    : 0;
  const pomoRemaining = activePomo
    ? Math.max(0, pomoPhaseDuration - Math.floor((now - activePomo.phaseStartedAt) / 1000))
    : 0;
  const pomoPct = pomoPhaseDuration > 0 ? (pomoRemaining / pomoPhaseDuration) * 100 : 0;
  const fmtTime = (s: number) => {
    const m = Math.floor(s / 60), sec = s % 60;
    return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  };
  const { current } = useStreak(
    state.checkins,
    habit.id,
    checked ? date : shiftDate(date, -1),
    habit
  );

  // 计算周期进度（每周/每月已完成多少天）
  const periodProgress = useMemo(() => {
    if (habit.frequency.type === 'daily') return null;

    const checkins = state.checkins.filter(c => c.habitId === habit.id);

    if (habit.frequency.type === 'weekly') {
      const dt = new Date(date + 'T00:00:00');
      const day = dt.getDay();
      const monday = new Date(dt);
      monday.setDate(dt.getDate() - (day === 0 ? 6 : day - 1));
      const sunday = new Date(monday);
      sunday.setDate(monday.getDate() + 6);
      const mondayStr = `${monday.getFullYear()}-${String(monday.getMonth() + 1).padStart(2, '0')}-${String(monday.getDate()).padStart(2, '0')}`;
      const sundayStr = `${sunday.getFullYear()}-${String(sunday.getMonth() + 1).padStart(2, '0')}-${String(sunday.getDate()).padStart(2, '0')}`;
      const days = new Set(
        checkins.filter(c => c.date >= mondayStr && c.date <= sundayStr).map(c => c.date)
      );
      return { current: Math.min(days.size, (habit.frequency as { type: 'weekly'; count: number }).count), total: (habit.frequency as { type: 'weekly'; count: number }).count, label: '天/周' };
    }

    if (habit.frequency.type === 'monthly') {
      const monthPrefix = date.slice(0, 7);
      const days = new Set(
        checkins.filter(c => c.date.startsWith(monthPrefix)).map(c => c.date)
      );
      return { current: Math.min(days.size, (habit.frequency as { type: 'monthly'; count: number }).count), total: (habit.frequency as { type: 'monthly'; count: number }).count, label: '天/月' };
    }

    return null;
  }, [state.checkins, habit.id, habit.frequency, date]);

  const handleCheckin = () => {
    if (isFuture) return;
    // 该习惯已有进行中的番茄钟 → 重新进入专注页（不新建、不打卡）
    if (habit.usePomodoro && state.activePomodoro?.habitId === habit.id) {
      navigate('/pomodoro-timer');
      return;
    }

    // 每日打卡次数已达上限（番茄钟和普通打卡都受此限制）
    if (count >= goal) return;

    if (habit.usePomodoro && !checked) {
      if (state.activePomodoro) {
        setConflict(true);
        setTimeout(() => setConflict(false), 2500);
        return;
      }
      startPomodoro(habit, date);
      navigate('/pomodoro-timer');
      return;
    }
    addCheckin(habit.id, date);
    try { navigator.vibrate(15); } catch {}
  };

  const handleUndo = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isFuture || count <= 0) return;
    removeCheckin(habit.id, date);
  };

  const per = habit.amountPerCheckin ?? 1;
  const qtyLabel = habit.unit ? `${count * per}/${goal * per}${habit.unit}` : `${count}/${goal}`;

  return (
    <div
      onClick={handleCheckin}
      className={`p-4 rounded-2xl transition-all active:scale-[0.99] ${
        todayDone ? 'shadow-sm' : ''
      }`}
      style={{
        background: todayDone ? 'var(--full-bg)' : checked ? 'var(--accent-soft)' : 'var(--card)',
        border: `1px solid ${todayDone ? 'var(--full-border)' : checked ? 'var(--accent-border)' : 'var(--border)'}`,
        boxShadow: '0 2px 8px rgba(180,150,90,.06)',
        opacity: isFuture ? 0.55 : 1,
      }}
    >
      <div className="flex items-center gap-3">
        <div
          className="w-12 h-12 rounded-xl flex items-center justify-center text-xl shrink-0 overflow-hidden"
          style={{
            background: todayDone ? '#8b5cf6' : 'var(--surface-2)',
            color: todayDone ? '#fff' : 'inherit',
          }}
        >
          {todayDone ? (
            '✓'
          ) : habit.iconImage ? (
            <img src={habit.iconImage} alt="" className="w-full h-full object-cover" />
          ) : (
            habit.emoji
          )}
        </div>

        <div className="flex-1 min-w-0">
          <h3 className="font-semibold text-sm truncate" style={{ color: 'var(--text)' }}>{habit.name}</h3>
          <p className="text-[11px] mt-0.5 truncate" style={{ color: 'var(--muted)' }}>
            {periodProgress
              ? `${periodProgress.current}/${periodProgress.total}${periodProgress.label}`
              : `连续 ${current} 天`}
            {habit.usePomodoro
              ? ` · 🍅${todayDone ? ` ${qtyLabel}` : ` ${habit.pomodoroMinutes || 25}分钟`}`
              : ` · ${qtyLabel}`}
            {habit.reminder?.enabled ? ` · ⏰${habit.reminder.time}` : ''}
          </p>
        </div>

        <div className="flex flex-col items-end gap-1 shrink-0">
          {!isFuture && count > 0 && (
            <button
              onClick={handleUndo}
              className="text-[10px] px-2 py-0.5 rounded-md"
              style={{ background: 'var(--surface-2)', color: 'var(--muted)' }}
            >
              撤销
            </button>
          )}
          {todayDone && <span className="text-xl leading-none" style={{ color: '#8b5cf6' }}>✓</span>}
        </div>
      </div>

      {/* 进行中的番茄钟进度条：剩余时间与专注页计时一致 */}
      {activePomo && (
        <div className="mt-3">
          <div className="flex items-center justify-between text-[11px] mb-1">
            <span style={{ color: activePomo.isBreak ? '#10b981' : '#6366f1' }}>
              {activePomo.isBreak ? '☕ 休息中' : '🍅 专注中'}
            </span>
            <span className="tabular-nums" style={{ color: 'var(--muted)' }}>{fmtTime(pomoRemaining)}</span>
          </div>
          <div className="h-1.5 rounded-full overflow-hidden" style={{ background: activePomo.isBreak ? 'var(--break-grad-2)' : 'var(--work-grad-2)' }}>
            <div
              className="h-full rounded-full transition-all duration-1000 ease-linear"
              style={{ width: `${pomoPct}%`, background: activePomo.isBreak ? '#10b981' : '#6366f1' }}
            />
          </div>
        </div>
      )}

      {conflict && (
        <div className="mt-3 rounded-xl p-3 text-xs text-center animate-pulse" style={{ background: 'rgba(245,158,11,.12)', color: '#b45309', border: '1px solid rgba(245,158,11,.3)' }}>
          ⚠️ 上一个打卡还未完成，请等番茄钟结束后再开始新的
        </div>
      )}
    </div>
  );
}
