import { useState, useMemo, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { resolveWeekStartsOn } from '../config/app';
import { useI18n } from '../i18n';
import { useStreak } from '../hooks/useStreak';
import { getWeekRange, shiftDate, today } from '../utils/date';
import { vibrateIfEnabled } from '../utils/feedback';
import { showToast } from '../utils/toast';
import type { Habit } from '../types';

interface Props {
  habit: Habit;
  selectedDate: string;
}

export default function HabitCard({ habit, selectedDate }: Props) {
  const {
    addCheckin,
    removeCheckin,
    toggleSkipCheckin,
    isSkippedOnDate,
    updateCheckinNote,
    getCheckinNote,
    getCheckinCount,
    isCheckedIn,
    startPomodoro,
    state,
  } = useApp();
  const { t, lang, isEn } = useI18n();
  const navigate = useNavigate();
  const date = selectedDate;
  const checked = isCheckedIn(habit.id, date);
  const count = getCheckinCount(habit.id, date);
  const skipped = isSkippedOnDate(habit.id, date);
  const note = getCheckinNote(habit.id, date);
  const goal = habit.dailyGoal ?? 1;
  const todayDone = count >= goal;
  const isFuture = date > today();
  const weekStartsOn = resolveWeekStartsOn(state.settings?.weekStartsOn, lang);

  const [editingNote, setEditingNote] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');

  // 本习惯进行中的番茄钟 → 卡片下显示与专注页一致的进度条
  const activePomo = state.activePomodoro?.habitId === habit.id ? state.activePomodoro : null;
  const [now, setNow] = useState(Date.now());
  const isPomoTicking = Boolean(activePomo && !activePomo.pausedAt);
  useEffect(() => {
    if (!isPomoTicking) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [isPomoTicking, activePomo?.phaseStartedAt]);

  const pomoPhaseDuration = activePomo
    ? (activePomo.isBreak ? activePomo.breakMinutes : activePomo.workMinutes) * 60
    : 0;
  const pomoNow = activePomo?.pausedAt ?? now;
  const pomoRemaining = activePomo
    ? Math.max(0, pomoPhaseDuration - Math.floor((pomoNow - activePomo.phaseStartedAt) / 1000))
    : 0;
  const pomoPct = pomoPhaseDuration > 0 ? (pomoRemaining / pomoPhaseDuration) * 100 : 0;
  const fmtTime = (s: number) => {
    const m = Math.floor(s / 60), sec = s % 60;
    return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  };

  // 连续天数按「当天是否打满或请假」判断；不能用周期达成状态（周目标可能前几天就完成了）
  const { current } = useStreak(
    state.checkins,
    habit.id,
    todayDone || skipped ? date : shiftDate(date, -1),
    habit,
  );

  // 计算周期进度（每周/每月已完成多少天）
  const periodProgress = useMemo(() => {
    if (habit.frequency.type === 'daily' || habit.frequency.type === 'weekdays') return null;

    const cap = habit.dailyGoal ?? 1;
    const byDate = new Map<string, number>();
    state.checkins
      .filter((c) => c.habitId === habit.id && !c.skipped)
      .forEach((c) => byDate.set(c.date, (byDate.get(c.date) || 0) + 1));

    if (habit.frequency.type === 'weekly') {
      const { start: weekStartStr, end: weekEndStr } = getWeekRange(date, weekStartsOn);
      const currentDays = [...byDate.entries()]
        .filter(([ds, n]) => ds >= weekStartStr && ds <= weekEndStr && n >= cap)
        .length;
      return { current: currentDays, total: habit.frequency.count, label: t('habitCard.daysPerWeek') };
    }

    if (habit.frequency.type === 'monthly') {
      const monthPrefix = date.slice(0, 7);
      const currentDays = [...byDate.entries()]
        .filter(([ds, n]) => ds.startsWith(monthPrefix) && n >= cap)
        .length;
      return { current: currentDays, total: habit.frequency.count, label: t('habitCard.daysPerMonth') };
    }

    return null;
  }, [state.checkins, habit.id, habit.frequency, habit.dailyGoal, date, weekStartsOn, t]);

  const handleCheckin = () => {
    if (isFuture || editingNote) return;
    if (habit.usePomodoro && state.activePomodoro) {
      if (state.activePomodoro.habitId === habit.id) {
        navigate('/pomodoro-timer');
      } else {
        showToast(t('habitCard.busyPomo', { name: state.activePomodoro.habitName }));
      }
      return;
    }

    if (count >= goal) return;

    if (habit.usePomodoro) {
      startPomodoro(habit, date);
      navigate('/pomodoro-timer');
      return;
    }
    const wasSkipped = skipped;
    addCheckin(habit.id, date);
    vibrateIfEnabled(15);
    if (wasSkipped) {
      showToast(t('habitCard.toastUnleaveChecked'));
    }
  };

  const handleUndo = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isFuture || count <= 0) return;
    removeCheckin(habit.id, date);
  };

  const handleToggleSkip = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isFuture) return;
    const wasSkipped = skipped;
    toggleSkipCheckin(habit.id, date);
    showToast(wasSkipped ? t('habitCard.toastUnleave') : t('habitCard.toastLeave'));
  };

  const handleOpenNote = (e: React.MouseEvent) => {
    e.stopPropagation();
    setNoteDraft(note);
    setEditingNote(true);
  };

  const handleSaveNote = (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    updateCheckinNote(habit.id, date, noteDraft);
    setEditingNote(false);
    showToast(noteDraft.trim() ? t('habitCard.toastNoteSaved') : t('habitCard.toastNoteCleared'));
  };

  const handleOpenDetail = (e: React.MouseEvent) => {
    e.stopPropagation();
    navigate(`/habits/${habit.id}`);
  };

  const per = habit.amountPerCheckin ?? 1;
  const qtyLabel = habit.unit
    ? `${count * per}/${goal * per}${isEn ? ' ' : ''}${habit.unit}`
    : `${count}/${goal}`;

  return (
    <div
      data-tap
      onClick={handleCheckin}
      className={`p-4 rounded-2xl transition-all active:scale-[0.98] cursor-pointer ${
        todayDone ? 'shadow-sm' : ''
      }`}
      style={{
        background: skipped
          ? 'rgba(245, 158, 11, 0.08)'
          : todayDone
            ? 'var(--full-bg)'
            : checked
              ? 'var(--accent-soft)'
              : 'var(--card)',
        border: `1px solid ${
          skipped
            ? 'rgba(245, 158, 11, 0.45)'
            : todayDone
              ? 'var(--full-border)'
              : checked
                ? 'var(--accent-border)'
                : 'var(--border)'
        }`,
        boxShadow: '0 2px 8px rgba(180,150,90,.06)',
        opacity: isFuture ? 0.55 : 1,
      }}
    >
      <div className="flex items-center gap-3">
        <div
          className="w-11 h-11 rounded-xl flex items-center justify-center text-xl shrink-0 overflow-hidden"
          style={{
            background: skipped ? 'rgba(245, 158, 11, 0.2)' : todayDone ? 'var(--accent)' : 'var(--surface-2)',
            color: todayDone ? '#fff' : 'inherit',
          }}
        >
          {skipped ? (
            '🛡️'
          ) : todayDone ? (
            '✓'
          ) : habit.iconImage ? (
            <img src={habit.iconImage} alt="" className="w-full h-full object-cover" />
          ) : (
            habit.emoji
          )}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <h3 className="font-semibold text-sm truncate" style={{ color: 'var(--text)' }}>{habit.name}</h3>
            {skipped && (
              <span
                className="text-[10px] px-1.5 py-0.5 rounded-full shrink-0 font-medium"
                style={{ background: 'rgba(245, 158, 11, 0.16)', color: '#d97706' }}
              >
                {t('habitCard.skippedBadge')}
              </span>
            )}
          </div>
          <p className="text-[11px] mt-0.5 truncate" style={{ color: 'var(--muted)' }}>
            {periodProgress
              ? `${periodProgress.current}/${periodProgress.total}${isEn ? ' ' : ''}${periodProgress.label}`
              : t('habitCard.streak', { count: current })}
            {habit.usePomodoro
              ? ` · 🍅${todayDone ? ` ${qtyLabel}` : ` ${habit.pomodoroMinutes || 25}${t('common.minutes')}`}`
              : ` · ${qtyLabel}`}
            {habit.reminder?.enabled ? ` · ⏰${habit.reminder.time}` : ''}
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenDetail}
          className="text-[11px] px-2 py-1 rounded-lg shrink-0 font-medium"
          style={{ background: 'var(--surface)', color: 'var(--muted)', border: '1px solid var(--border)' }}
          title={t('habitCard.detailTitle')}
          aria-label={t('habitCard.detailAria', { name: habit.name })}
        >
          {t('habitCard.detailBtn')}
        </button>
      </div>

      {/* 次级快捷操作条 */}
      {!isFuture && (
        <div
          className="flex items-center justify-end gap-1.5 mt-2.5 pt-2 border-t"
          style={{ borderColor: 'var(--border)' }}
          onClick={(e) => e.stopPropagation()}
        >
          {count > 0 && (
            <button
              type="button"
              onClick={handleUndo}
              className="text-[11px] px-2.5 py-1 rounded-lg"
              style={{ background: 'var(--surface)', color: 'var(--muted)' }}
            >
              {t('common.undo')}
            </button>
          )}
          {!todayDone && (
            <button
              type="button"
              onClick={handleToggleSkip}
              className="text-[11px] px-2.5 py-1 rounded-lg font-medium"
              style={
                skipped
                  ? { background: 'rgba(245, 158, 11, 0.18)', color: '#d97706' }
                  : { background: 'var(--surface)', color: 'var(--muted)' }
              }
              title={skipped ? t('habitCard.unleave') : t('habitCard.leaveTitle')}
            >
              {skipped ? t('habitCard.unleave') : t('habitCard.leave')}
            </button>
          )}
          {(count > 0 || skipped) && (
            <button
              type="button"
              onClick={handleOpenNote}
              className="text-[11px] px-2.5 py-1 rounded-lg font-medium"
              style={{
                background: note ? 'var(--accent-soft)' : 'var(--surface)',
                color: note ? 'var(--accent)' : 'var(--muted)',
              }}
              title={t('habitCard.noteTitle')}
            >
              📝 {note ? t('habitCard.editNote') : t('habitCard.addNote')}
            </button>
          )}
        </div>
      )}

      {/* 已有笔记预览（点按直接编辑） */}
      {note && !editingNote && (
        <div
          onClick={handleOpenNote}
          className="mt-2.5 px-2.5 py-1.5 rounded-lg text-[11px] flex items-center gap-1.5 truncate"
          style={{ background: 'var(--surface)', color: 'var(--text-2)' }}
        >
          <span className="shrink-0">📝</span>
          <span className="truncate">{note}</span>
        </div>
      )}

      {/* 快捷打卡笔记内联编辑 */}
      {editingNote && (
        <form
          onSubmit={handleSaveNote}
          onClick={(e) => e.stopPropagation()}
          className="mt-2.5 pt-2.5 border-t border-[var(--border)] flex items-center gap-1.5"
        >
          <input
            type="text"
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
            placeholder={skipped ? t('habitCard.leaveNotePlaceholder') : t('habitCard.checkinNotePlaceholder')}
            maxLength={200}
            autoFocus
            className="ht-input !py-1.5 !px-2.5 !text-xs flex-1"
          />
          <button
            type="submit"
            className="ht-btn-primary !px-2.5 !py-1.5 !text-xs shrink-0"
          >
            {t('common.save')}
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setEditingNote(false);
            }}
            className="ht-btn !px-2 !py-1.5 !text-xs shrink-0"
          >
            {t('common.cancel')}
          </button>
        </form>
      )}

      {/* 进行中的番茄钟进度条 */}
      {activePomo && (
        <div className="mt-3">
          <div className="flex items-center justify-between text-[11px] mb-1">
            <span style={{ color: activePomo.pausedAt ? '#f59e0b' : activePomo.isBreak ? '#10b981' : 'var(--accent)' }}>
              {activePomo.pausedAt
                ? t('habitCard.pomoPaused')
                : activePomo.isBreak
                  ? t('habitCard.pomoBreak')
                  : t('habitCard.pomoWork')}
            </span>
            <span className="tabular-nums" style={{ color: 'var(--muted)' }}>{fmtTime(pomoRemaining)}</span>
          </div>
          <div className="h-1.5 rounded-full overflow-hidden" style={{ background: activePomo.isBreak ? 'var(--break-grad-2)' : 'var(--work-grad-2)' }}>
            <div
              className="h-full rounded-full transition-all duration-1000 ease-linear"
              style={{ width: `${pomoPct}%`, background: activePomo.isBreak ? '#10b981' : 'var(--accent)' }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
