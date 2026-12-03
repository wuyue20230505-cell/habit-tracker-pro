// 习惯详情页：核心连击/完成率指标 + 全年 365 天 GitHub 热力图 + 当日补卡/请假/打卡笔记 + 心得时间轴

import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { resolveWeekStartsOn } from '../config/app';
import { useI18n } from '../i18n';
import { useStreak } from '../hooks/useStreak';
import HabitHeatmap from '../components/HabitHeatmap';
import HabitForm, { type HabitFormSaveData } from '../components/HabitForm';
import ConfirmDialog from '../components/ConfirmDialog';
import { normalizeHabitColor } from '../utils/colors';
import { formatDate, today } from '../utils/date';
import { vibrateIfEnabled } from '../utils/feedback';
import {
  formatFrequencyLabel,
  getHabitTimeOfDay,
  getTimeOfDayMeta,
  isHabitScheduledOnDate,
} from '../utils/habitSchedule';
import { calcRecent30DayRate, getHabitTimelineNotes } from '../utils/heatmap';
import { countCheckins } from '../utils/streak';
import { showToast } from '../utils/toast';

export default function HabitDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { t, lang, isEn } = useI18n();
  const {
    state,
    dispatch,
    addCheckin,
    removeCheckin,
    toggleSkipCheckin,
    isSkippedOnDate,
    updateCheckinNote,
    getCheckinNote,
    getCheckinCount,
  } = useApp();

  const habit = state.habits.find((h) => h.id === id);
  const [todayStr, setTodayStr] = useState(() => today());
  const weekStartsOn = resolveWeekStartsOn(state.settings?.weekStartsOn, lang);

  const [selectedDate, setSelectedDate] = useState(() => today());
  const [noteDraft, setNoteDraft] = useState('');
  const [showEdit, setShowEdit] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    const syncToday = () => {
      const latest = today();
      setTodayStr((prev) => {
        if (latest !== prev) {
          setSelectedDate((sel) => (sel === prev ? latest : sel));
          return latest;
        }
        return prev;
      });
    };
    const onVis = () => {
      if (document.visibilityState === 'visible') syncToday();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  const { current: currentStreak, longest: longestStreak } = useStreak(
    state.checkins,
    habit?.id || '',
    todayStr,
    habit,
  );

  const totalCheckins = useMemo(
    () => (habit ? countCheckins(state.checkins, habit.id) : 0),
    [state.checkins, habit],
  );

  const recent30 = useMemo(
    () => (habit ? calcRecent30DayRate(habit, state.checkins, todayStr) : { target: 0, done: 0, rate: 0 }),
    [habit, state.checkins, todayStr],
  );

  const timelineNotes = useMemo(
    () => (habit ? getHabitTimelineNotes(habit.id, state.checkins) : []),
    [habit, state.checkins],
  );

  const selectedNote = habit ? getCheckinNote(habit.id, selectedDate) : '';
  useEffect(() => {
    setNoteDraft(selectedNote);
  }, [selectedDate, selectedNote, habit?.id]);

  if (!habit) {
    return (
      <div className="ht-page">
        <div className="ht-wrap flex flex-col items-center justify-center min-h-[60vh] gap-4">
          <span className="text-5xl">🔍</span>
          <p className="text-sm" style={{ color: 'var(--muted)' }}>{t('habitDetail.notFound')}</p>
          <button onClick={() => navigate('/habits')} className="ht-btn-primary">
            {t('habitDetail.backToList')}
          </button>
        </div>
      </div>
    );
  }

  const habitColor = normalizeHabitColor(habit.color);
  const goal = Math.max(1, habit.dailyGoal ?? 1);
  const per = habit.amountPerCheckin ?? 1;
  const selectedCount = getCheckinCount(habit.id, selectedDate);
  const selectedSkipped = isSkippedOnDate(habit.id, selectedDate);
  const selectedScheduled = isHabitScheduledOnDate(habit, selectedDate);
  const selectedDone = selectedCount >= goal;
  const isFuture = selectedDate > todayStr;
  const timeMeta = getTimeOfDayMeta(getHabitTimeOfDay(habit), lang);

  const progressText = habit.unit
    ? `${selectedCount * per}/${goal * per}${isEn ? ' ' : ''}${habit.unit}`
    : `${selectedCount}/${goal}`;

  const handleSaveNote = () => {
    if (isFuture) return;
    const trimmed = noteDraft.trim();
    if (selectedCount === 0 && !selectedSkipped) {
      if (!trimmed) {
        showToast(t('habitDetail.toastEnterNote'));
        return;
      }
      addCheckin(habit.id, selectedDate, trimmed);
      vibrateIfEnabled(15);
      showToast(t('habitDetail.toastAutoCheckedNote'));
      return;
    }
    updateCheckinNote(habit.id, selectedDate, trimmed);
    showToast(trimmed ? t('habitDetail.toastNoteSaved') : t('habitCard.toastNoteCleared'));
  };

  const handleEditSave = (data: HabitFormSaveData) => {
    dispatch({
      type: 'UPDATE_HABIT',
      payload: {
        ...habit,
        ...data,
      },
    });
    showToast(t('habitDetail.toastUpdated'));
  };

  const handleDelete = () => {
    dispatch({ type: 'DELETE_HABIT', payload: habit.id });
    setConfirmDelete(false);
    showToast(t('habitDetail.toastDeleted'));
    navigate('/habits', { replace: true });
  };

  return (
    <div className="ht-page">
      <div className="ht-wrap">
        <div className="flex items-center justify-between mb-3">
          <button
            onClick={() => {
              if ((window.history.state as { idx?: number } | null)?.idx) navigate(-1);
              else navigate('/habits');
            }}
            className="text-sm font-medium hover:underline"
            style={{ color: 'var(--text-2)' }}
          >
            ← {t('common.back')}
          </button>
          <button
            onClick={() => setShowEdit(true)}
            className="ht-btn !px-3 !py-1.5"
          >
            {t('habitDetail.editHabit')}
          </button>
        </div>

        {/* 习惯头部信息卡 */}
        <div className="ht-card p-4 mb-3">
          <div className="flex items-center gap-3">
            <div
              className="w-13 h-13 rounded-2xl flex items-center justify-center text-2xl shrink-0 overflow-hidden"
              style={{ background: habitColor }}
            >
              {habit.iconImage ? (
                <img src={habit.iconImage} alt="" className="w-full h-full object-cover" />
              ) : (
                <span>{habit.emoji}</span>
              )}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-bold truncate" style={{ color: 'var(--text)' }}>
                  {habit.name}
                </h1>
                {habit.archived && (
                  <span
                    className="text-[10px] px-1.5 py-0.5 rounded-full shrink-0"
                    style={{ background: 'var(--surface-2)', color: 'var(--muted)' }}
                  >
                    {t('habitDetail.archivedBadge')}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                <span
                  className="text-[11px] px-2 py-0.5 rounded-full"
                  style={{ background: 'var(--surface)', color: 'var(--text-2)' }}
                >
                  {formatFrequencyLabel(habit, lang)}
                </span>
                <span
                  className="text-[11px] px-2 py-0.5 rounded-full"
                  style={{ background: 'var(--surface)', color: 'var(--text-2)' }}
                >
                  {timeMeta.icon} {timeMeta.label}
                </span>
                {goal > 1 || habit.unit ? (
                  <span
                    className="text-[11px] px-2 py-0.5 rounded-full"
                    style={{ background: 'var(--surface)', color: 'var(--text-2)' }}
                  >
                    {t('habitDetail.dailyTarget', {
                      target: habit.unit
                        ? `${goal * per}${isEn ? ' ' : ''}${habit.unit}`
                        : `${goal} ${t('common.times')}`,
                    })}
                  </span>
                ) : null}
                {habit.usePomodoro && (
                  <span
                    className="text-[11px] px-2 py-0.5 rounded-full"
                    style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                  >
                    🍅 {habit.pomodoroMinutes ?? 25}{t('common.minutes')}
                  </span>
                )}
                {habit.reminder?.enabled && (
                  <span
                    className="text-[11px] px-2 py-0.5 rounded-full"
                    style={{ background: 'var(--surface)', color: 'var(--muted)' }}
                  >
                    ⏰ {habit.reminder.time}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* 4 项核心指标 */}
        <div className="grid grid-cols-4 gap-2 mb-3">
          <div className="ht-card py-3 px-1 text-center">
            <div className="text-lg font-bold tabular-nums" style={{ color: 'var(--accent)' }}>
              {currentStreak}
            </div>
            <div className="text-[10px] mt-0.5" style={{ color: 'var(--muted)' }}>{t('habitDetail.statCurrent')}</div>
          </div>
          <div className="ht-card py-3 px-1 text-center">
            <div className="text-lg font-bold tabular-nums" style={{ color: 'var(--text)' }}>
              {longestStreak}
            </div>
            <div className="text-[10px] mt-0.5" style={{ color: 'var(--muted)' }}>{t('habitDetail.statLongest')}</div>
          </div>
          <div className="ht-card py-3 px-1 text-center">
            <div className="text-lg font-bold tabular-nums" style={{ color: 'var(--text)' }}>
              {totalCheckins}
            </div>
            <div className="text-[10px] mt-0.5" style={{ color: 'var(--muted)' }}>{t('habitDetail.statTotal')}</div>
          </div>
          <div className="ht-card py-3 px-1 text-center">
            <div className="text-lg font-bold tabular-nums" style={{ color: '#10b981' }}>
              {recent30.rate}%
            </div>
            <div className="text-[10px] mt-0.5" style={{ color: 'var(--muted)' }}>{t('habitDetail.statRate30')}</div>
          </div>
        </div>

        {/* 全年 365 天 GitHub 热力图 */}
        <div className="ht-card p-4 mb-3">
          <HabitHeatmap
            habit={habit}
            checkins={state.checkins}
            todayStr={todayStr}
            selectedDate={selectedDate}
            onSelectDate={setSelectedDate}
            weekStartsOn={weekStartsOn}
          />
        </div>

        {/* 选中日期详情 + 补卡/请假 + 打卡笔记 */}
        <div className="ht-card p-4 mb-3">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <div className="text-sm font-bold" style={{ color: 'var(--text)' }}>
                {formatDate(selectedDate, lang)}
                {selectedDate === todayStr && (
                  <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded-full" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
                    {t('common.today')}
                  </span>
                )}
              </div>
              <div className="text-[11px] mt-0.5" style={{ color: 'var(--muted)' }}>
                {selectedSkipped
                  ? t('habitDetail.statusSkipped')
                  : selectedDone
                    ? t('habitDetail.statusDone', { progress: progressText })
                    : selectedCount > 0
                      ? t('habitDetail.statusPartial', { progress: progressText })
                      : !selectedScheduled
                        ? t('habitDetail.statusUnscheduled')
                        : t('habitDetail.statusMissed')}
              </div>
            </div>

            {!isFuture && (
              <div className="flex items-center gap-1.5 shrink-0">
                {!selectedSkipped && selectedCount < goal && (
                  <button
                    type="button"
                    onClick={() => {
                      addCheckin(habit.id, selectedDate);
                      vibrateIfEnabled(15);
                    }}
                    className="ht-btn-primary !px-2.5 !py-1.5 !text-xs"
                  >
                    {t('habitDetail.addCheckinBtn')}
                  </button>
                )}
                {selectedCount > 0 && (
                  <button
                    type="button"
                    onClick={() => removeCheckin(habit.id, selectedDate)}
                    className="ht-btn !px-2.5 !py-1.5 !text-xs"
                  >
                    {t('common.undo')}
                  </button>
                )}
                {!selectedDone && (
                  <button
                    type="button"
                    onClick={() => {
                      const wasSkipped = selectedSkipped;
                      toggleSkipCheckin(habit.id, selectedDate);
                      showToast(wasSkipped ? t('habitCard.toastUnleave') : t('habitDetail.toastLeave'));
                    }}
                    className="text-xs px-2.5 py-1.5 rounded-xl font-medium border transition-colors"
                    style={
                      selectedSkipped
                        ? {
                            background: 'rgba(245, 158, 11, 0.16)',
                            borderColor: 'rgba(245, 158, 11, 0.45)',
                            color: '#d97706',
                          }
                        : {
                            background: 'var(--surface)',
                            borderColor: 'var(--border)',
                            color: 'var(--text-2)',
                          }
                    }
                  >
                    {selectedSkipped ? t('habitCard.unleave') : t('habitCard.leave')}
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-[var(--border)]">
            <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-2)' }}>
              {t('habitDetail.noteSection')}
            </label>
            <textarea
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              placeholder={
                selectedSkipped
                  ? t('habitDetail.leaveNotePlaceholder')
                  : t('habitDetail.notePlaceholder')
              }
              rows={2}
              maxLength={200}
              className="ht-input !py-2 !px-3 resize-none text-xs"
            />
            <div className="flex items-center justify-between gap-2 mt-2">
              <span className="text-[10px]" style={{ color: 'var(--muted)' }}>
                {selectedCount === 0 && !selectedSkipped
                  ? t('habitDetail.autoCheckinHint')
                  : `${noteDraft.trim().length}/200`}
              </span>
              <div className="flex items-center gap-2">
                {selectedNote && (
                  <button
                    type="button"
                    onClick={() => {
                      setNoteDraft('');
                      updateCheckinNote(habit.id, selectedDate, '');
                      showToast(t('habitCard.toastNoteCleared'));
                    }}
                    className="text-xs px-2.5 py-1 rounded-lg"
                    style={{ color: 'var(--muted)', background: 'var(--surface)' }}
                  >
                    {t('common.clear')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleSaveNote}
                  disabled={noteDraft.trim() === selectedNote && (selectedCount > 0 || selectedSkipped)}
                  className="ht-btn-primary !px-3 !py-1.5 !text-xs disabled:opacity-40"
                >
                  {t('habitDetail.saveNoteBtn')}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* 打卡心得时间轴 */}
        <div className="ht-card p-4 mb-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
              {t('habitDetail.timelineTitle')}
            </h2>
            <span className="text-[11px]" style={{ color: 'var(--muted)' }}>
              {timelineNotes.length === 1
                ? t('habitDetail.timelineCountOne')
                : t('habitDetail.timelineCount', { count: timelineNotes.length })}
            </span>
          </div>

          {timelineNotes.length === 0 ? (
            <div className="py-6 text-center rounded-xl" style={{ background: 'var(--surface)' }}>
              <div className="text-2xl mb-1">✍️</div>
              <p className="text-xs" style={{ color: 'var(--muted)' }}>
                {t('habitDetail.timelineEmpty')}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {timelineNotes.map((item) => {
                const isSelected = item.date === selectedDate;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedDate(item.date)}
                    className="w-full text-left p-3 rounded-xl border transition-colors"
                    style={{
                      background: isSelected ? 'var(--accent-soft)' : 'var(--surface)',
                      borderColor: isSelected ? 'var(--accent-border)' : 'var(--border)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-[11px] font-semibold tabular-nums" style={{ color: 'var(--text-2)' }}>
                        {formatDate(item.date, lang)}
                      </span>
                      <span
                        className="text-[10px] px-1.5 py-0.5 rounded-full"
                        style={
                          item.skipped
                            ? { background: 'rgba(245, 158, 11, 0.16)', color: '#d97706' }
                            : { background: 'var(--card)', color: 'var(--muted)' }
                        }
                      >
                        {item.skipped ? t('habitCard.leave') : `✓ ${item.countOnDate}/${goal}`}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed whitespace-pre-wrap break-words" style={{ color: 'var(--text)' }}>
                      {item.note}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* 底部管理动作 */}
        <div className="flex gap-2.5">
          <button
            type="button"
            onClick={() => {
              dispatch({ type: 'ARCHIVE_HABIT', payload: habit.id });
              showToast(habit.archived ? t('habitDetail.toastRestored') : t('habitDetail.toastArchived'));
            }}
            className="flex-1 py-2.5 rounded-xl text-sm font-medium"
            style={{ background: 'var(--surface)', color: 'var(--text-2)', border: '1px solid var(--border)' }}
          >
            {habit.archived ? t('habitDetail.unarchiveBtn') : t('habitDetail.archiveBtn')}
          </button>
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="flex-1 py-2.5 rounded-xl text-sm font-medium text-red-500 border border-red-300/40"
            style={{ background: 'rgba(239, 68, 68, 0.08)' }}
          >
            {t('habitDetail.deleteBtn')}
          </button>
        </div>

        <HabitForm
          open={showEdit}
          habit={habit}
          onSave={handleEditSave}
          onClose={() => setShowEdit(false)}
        />

        <ConfirmDialog
          open={confirmDelete}
          title={t('habits.deleteTitle')}
          message={t('habitDetail.deleteConfirmMsg', { name: habit.name })}
          onConfirm={handleDelete}
          onCancel={() => setConfirmDelete(false)}
        />
      </div>
    </div>
  );
}
