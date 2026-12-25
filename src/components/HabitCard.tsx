import { useState, useMemo, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { resolveWeekStartsOn } from '../config/app';
import { useI18n } from '../i18n';
import { useStreak } from '../hooks/useStreak';
import { getWeekRange, shiftDate, today } from '../utils/date';
import { vibrateIfEnabled } from '../utils/feedback';
import { showToast } from '../utils/toast';
import { HabitIcon, UiIcon, getHabitIconTint } from './AppIcon';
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

  const [showActions, setShowActions] = useState(false);
  const [editingNote, setEditingNote] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [justChecked, setJustChecked] = useState(false);
  const checkTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (checkTimerRef.current !== null) {
        window.clearTimeout(checkTimerRef.current);
      }
    };
  }, []);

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

  const { current } = useStreak(
    state.checkins,
    habit.id,
    todayDone || skipped ? date : shiftDate(date, -1),
    habit,
  );

  const miniHeat = useMemo(() => {
    const counts = new Map<string, number>();
    const skippedDays = new Set<string>();
    state.checkins.forEach((c) => {
      if (c.habitId !== habit.id) return;
      if (c.skipped) skippedDays.add(c.date);
      else counts.set(c.date, (counts.get(c.date) || 0) + 1);
    });
    return Array.from({ length: 14 }, (_, idx) => {
      const ds = shiftDate(date, idx - 13);
      const n = counts.get(ds) || 0;
      const isSkip = skippedDays.has(ds);
      const ratio = goal > 0 ? Math.min(1, n / goal) : 0;
      return { ds, ratio, isSkip };
    });
  }, [state.checkins, habit.id, date, goal]);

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
    setJustChecked(true);
    if (checkTimerRef.current !== null) {
      window.clearTimeout(checkTimerRef.current);
    }
    checkTimerRef.current = window.setTimeout(() => {
      setJustChecked(false);
      checkTimerRef.current = null;
    }, 650);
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
    setShowActions(false);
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
  const iconTint = getHabitIconTint(habit.emoji);

  return (
    <div
      data-tap
      onClick={handleCheckin}
      className="ht-card p-3.5 transition-all cursor-pointer"
      style={{
        background: skipped
          ? 'rgba(234, 88, 12, 0.06)'
          : todayDone
            ? 'var(--full-bg)'
            : checked
              ? 'var(--accent-soft)'
              : 'var(--card)',
        borderColor: skipped
          ? 'rgba(234, 88, 12, 0.32)'
          : todayDone
            ? 'var(--full-border)'
            : checked
              ? 'var(--accent-border)'
              : 'var(--border)',
        opacity: isFuture ? 0.55 : 1,
      }}
    >
      <div className="flex items-center gap-3">
        {/* 左侧宝石色双色矢量徽章 */}
        <div
          className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 overflow-hidden transition-colors"
          style={
            skipped
              ? {
                  background: 'rgba(234, 88, 12, 0.14)',
                  color: 'var(--orange)',
                  border: '1px solid rgba(234, 88, 12, 0.28)',
                }
              : habit.iconImage
                ? {
                    background: 'var(--surface)',
                    border: '1px solid var(--border)',
                  }
                : {
                    background: `color-mix(in srgb, ${iconTint} 12%, var(--surface))`,
                    color: iconTint,
                    border: `1px solid color-mix(in srgb, ${iconTint} 26%, transparent)`,
                  }
          }
        >
          {skipped ? (
            <UiIcon name="shield" size={18} />
          ) : (
            <HabitIcon emoji={habit.emoji} iconImage={habit.iconImage} size={20} />
          )}
        </div>

        {/* 中间信息 + 14天迷你热力条 */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <h3
              className={`font-semibold text-[14px] truncate ${todayDone ? 'opacity-75' : ''}`}
              style={{ color: 'var(--text)' }}
            >
              {habit.name}
            </h3>
            {skipped && (
              <span
                className="text-[10px] px-1.5 py-0.5 rounded-md shrink-0 font-medium"
                style={{ background: 'rgba(234, 88, 12, 0.14)', color: 'var(--orange)' }}
              >
                {t('habitCard.skippedBadge')}
              </span>
            )}
          </div>

          <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-[11px] mt-0.5 ht-num" style={{ color: 'var(--muted)' }}>
            <span className="inline-flex items-center gap-1">
              <UiIcon name="flame" size={11} className="opacity-75" />
              {periodProgress
                ? `${periodProgress.current}/${periodProgress.total}${isEn ? ' ' : ''}${periodProgress.label}`
                : t('habitCard.streak', { count: current })}
            </span>
            {habit.usePomodoro ? (
              <span className="inline-flex items-center gap-1">
                <UiIcon name="clock" size={11} className="opacity-75" />
                {todayDone ? qtyLabel : `${habit.pomodoroMinutes || 25}${t('common.minutes')}`}
              </span>
            ) : (
              <span>{qtyLabel}</span>
            )}
            {habit.reminder?.enabled && (
              <span className="inline-flex items-center gap-0.5">
                <UiIcon name="bell" size={10} className="opacity-75" />
                {habit.reminder.time}
              </span>
            )}
          </div>

          {/* 14 天像素微热力条 */}
          <div className="flex items-center gap-[3px] mt-2" aria-hidden="true">
            {miniHeat.map((cell) => (
              <span
                key={cell.ds}
                className="h-[5px] flex-1 max-w-[10px] rounded-[2px] transition-colors"
                style={{
                  background: cell.isSkip
                    ? 'rgba(234, 88, 12, 0.55)'
                    : cell.ratio >= 1
                      ? 'var(--heat-4)'
                      : cell.ratio > 0
                        ? 'var(--heat-2)'
                        : 'var(--heat-0)',
                }}
              />
            ))}
          </div>
        </div>

        {/* 右侧：实体圆形打卡按钮 + 更多菜单 */}
        {!isFuture && (
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (todayDone) {
                  handleUndo(e);
                } else {
                  handleCheckin();
                }
              }}
              className={`relative w-8 h-8 rounded-full flex items-center justify-center transition-all ${
                justChecked ? 'ht-check-animate' : ''
              }`}
              style={
                skipped
                  ? {
                      background: 'rgba(234, 88, 12, 0.14)',
                      color: 'var(--orange)',
                      border: '1.5px solid rgba(234, 88, 12, 0.45)',
                    }
                  : todayDone
                    ? {
                        background: 'var(--accent)',
                        color: 'var(--accent-fg)',
                        border: '1.5px solid var(--accent)',
                      }
                    : checked
                      ? {
                          background: 'var(--accent-soft)',
                          color: 'var(--accent)',
                          border: '1.5px solid var(--accent)',
                        }
                      : {
                          background: 'transparent',
                          color: 'var(--muted-2)',
                          border: '1.5px solid var(--border-2)',
                        }
              }
              aria-label={habit.name}
            >
              {justChecked && <span className="ht-burst-ring" aria-hidden="true" />}
              {skipped ? (
                <UiIcon name="shield" size={14} />
              ) : todayDone ? (
                <UiIcon name="check" size={15} strokeWidth={2.5} />
              ) : checked && goal > 1 ? (
                <span className="text-[10px] font-bold ht-num">{count}</span>
              ) : habit.usePomodoro ? (
                <UiIcon name="focus" size={14} />
              ) : (
                <UiIcon name="check" size={14} strokeWidth={2} className="opacity-35" />
              )}
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowActions((v) => !v);
              }}
              className="ht-icon-btn shrink-0"
              style={
                showActions
                  ? { background: 'var(--surface)', color: 'var(--text)', borderColor: 'var(--border)' }
                  : undefined
              }
              title={t('habitCard.detailTitle')}
              aria-label={t('habitCard.detailAria', { name: habit.name })}
            >
              <UiIcon name="more" size={17} />
            </button>
          </div>
        )}
      </div>

      {/* 折叠式次级快捷操作条 */}
      {!isFuture && showActions && (
        <div
          className="flex flex-wrap items-center justify-end gap-1.5 mt-3 pt-2.5 border-t"
          style={{ borderColor: 'var(--border)' }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={handleOpenDetail}
            className="ht-btn !text-[11px] !px-2.5 !py-1 inline-flex items-center gap-1"
          >
            {t('habitCard.detailBtn')}
          </button>
          {count > 0 && (
            <button
              type="button"
              onClick={handleUndo}
              className="ht-btn !text-[11px] !px-2.5 !py-1 inline-flex items-center gap-1"
            >
              <UiIcon name="undo" size={12} />
              {t('common.undo')}
            </button>
          )}
          {!todayDone && (
            <button
              type="button"
              onClick={handleToggleSkip}
              className="ht-btn !text-[11px] !px-2.5 !py-1 inline-flex items-center gap-1"
              style={
                skipped
                  ? { background: 'rgba(234, 88, 12, 0.14)', color: 'var(--orange)', borderColor: 'rgba(234, 88, 12, 0.3)' }
                  : undefined
              }
              title={skipped ? t('habitCard.unleave') : t('habitCard.leaveTitle')}
            >
              <UiIcon name="shield" size={12} />
              {skipped ? t('habitCard.unleave') : t('habitCard.leave')}
            </button>
          )}
          {(count > 0 || skipped) && (
            <button
              type="button"
              onClick={handleOpenNote}
              className="ht-btn !text-[11px] !px-2.5 !py-1 inline-flex items-center gap-1"
              style={
                note
                  ? { background: 'var(--accent-soft)', color: 'var(--accent)', borderColor: 'var(--accent-border)' }
                  : undefined
              }
              title={t('habitCard.noteTitle')}
            >
              <UiIcon name="note" size={12} />
              {note ? t('habitCard.editNote') : t('habitCard.addNote')}
            </button>
          )}
        </div>
      )}

      {/* 已有笔记预览 */}
      {note && !editingNote && (
        <div
          onClick={handleOpenNote}
          className="mt-2.5 px-2.5 py-1.5 rounded-lg text-[11px] flex items-center gap-1.5 truncate"
          style={{ background: 'var(--surface)', color: 'var(--text-2)' }}
        >
          <UiIcon name="note" size={12} className="shrink-0 opacity-70" />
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
            <span style={{ color: activePomo.pausedAt ? 'var(--orange)' : activePomo.isBreak ? 'var(--green)' : 'var(--accent)' }}>
              {activePomo.pausedAt
                ? t('habitCard.pomoPaused')
                : activePomo.isBreak
                  ? t('habitCard.pomoBreak')
                  : t('habitCard.pomoWork')}
            </span>
            <span className="ht-num" style={{ color: 'var(--muted)' }}>{fmtTime(pomoRemaining)}</span>
          </div>
          <div className="h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--surface-2)' }}>
            <div
              className="h-full rounded-full transition-all duration-1000 ease-linear"
              style={{ width: `${pomoPct}%`, background: activePomo.isBreak ? 'var(--green)' : 'var(--accent)' }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
