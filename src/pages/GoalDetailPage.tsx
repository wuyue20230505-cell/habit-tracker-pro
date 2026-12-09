// 目标详情页：进度追踪 + 编辑 + 完成/放弃/删除

import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { useI18n } from '../i18n';
import GoalForm from '../components/GoalForm';
import GoalCompleteModal from '../components/GoalCompleteModal';
import DatePicker from '../components/DatePicker';
import ConfirmDialog from '../components/ConfirmDialog';
import { showToast } from '../utils/toast';
import { vibrateIfEnabled } from '../utils/feedback';
import {
  getExactAlarmSetting,
  isNativeApp,
  openExactAlarmSettings,
  requestNotificationPermission,
} from '../utils/notifications';
import { diffDays, formatDate, formatLocalDate, today } from '../utils/date';
import {
  getCategoryColor,
  getGoalCategoryLabel,
  goalProgress,
  goalCurrentValue,
  goalUnit,
  goalMode,
  goalModeLabel,
  goalMet,
  sortedGoalEvents,
  goalEventActionLabel,
  quotaUsed,
  quotaRemaining,
  quotaOver,
  quotaPeriodDays,
  quotaElapsedDays,
  quotaLongestGap,
  formatGoalRange,
  isOverdue,
} from '../utils/goals';
import type { GoalEvent } from '../types';
import type { GoalFormData } from '../components/GoalForm';

export default function GoalDetailPage() {
  const {
    state,
    updateGoal,
    incrementGoal,
    addGoalEvent,
    removeGoalEvent,
    removeGoalProgressEvent,
    refreshGoals,
    deleteGoal,
    startGoalPomodoro,
  } = useApp();
  const { t, lang } = useI18n();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const goal = state.goals.find((g) => g.id === id);

  const [showEdit, setShowEdit] = useState(false);
  const [showComplete, setShowComplete] = useState(false);
  const [delta, setDelta] = useState(1);
  const [progressNote, setProgressNote] = useState('');
  const [previewing, setPreviewing] = useState(false);
  const [confirmType, setConfirmType] = useState<'complete' | 'abandon' | 'delete' | null>(null);
  const [showEventSheet, setShowEventSheet] = useState(false);
  const [eventDate, setEventDate] = useState(today());
  const [showEventPicker, setShowEventPicker] = useState(false);
  const [eventNote, setEventNote] = useState('');
  const [deletingEvent, setDeletingEvent] = useState<GoalEvent | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const activeGoalPomo =
    goal &&
    state.activePomodoro &&
    (state.activePomodoro.goalId === goal.id || state.activePomodoro.habitId === goal.id)
      ? state.activePomodoro
      : null;

  const isGoalPomoTicking = Boolean(activeGoalPomo && !activeGoalPomo.pausedAt);
  useEffect(() => {
    if (!isGoalPomoTicking) return;
    setNowMs(Date.now());
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [isGoalPomoTicking, activeGoalPomo?.phaseStartedAt]);

  // 跨天/回到详情页时惰性结算（连续达标、限额到期）
  useEffect(() => {
    setPreviewing(false);
    setDelta(1);
    setProgressNote('');
    refreshGoals();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (!goal) {
    return (
      <div className="ht-page">
        <div className="flex flex-col items-center justify-center min-h-dvh gap-4">
          <span className="text-5xl">🔍</span>
          <p className="text-[var(--muted)]">{t('goalDetail.notFound')}</p>
          <button onClick={() => navigate(-1)} className="px-4 py-2 rounded-xl bg-indigo-500 text-white">{t('common.back')}</button>
        </div>
      </div>
    );
  }

  const mode = goalMode(goal);
  const isQuit = mode !== 'build';
  const isQuota = mode === 'quit-quota';
  const currentValue = goalCurrentValue(goal);
  const unit = goalUnit(goal, lang);
  const pct = goalProgress(goal);
  const overdue = isOverdue(goal);
  const remaining = Math.max(0, goal.targetValue - currentValue);
  const catColor = getCategoryColor(goal.category);
  const events = sortedGoalEvents(goal).slice().reverse();

  const previewVal = Math.min(goal.targetValue, currentValue + delta);
  const previewPct = goal.targetValue > 0 ? Math.round((previewVal / goal.targetValue) * 100) : 0;
  const showPreview = !isQuit && previewing && delta > 0 && goal.status === 'active';
  const isQuotaOver = isQuota && quotaOver(goal) > 0;
  const barColor = isQuotaOver ? '#ef4444' : catColor;

  const handleEdit = (data: GoalFormData) => {
    updateGoal(goal.id, data);
    setShowEdit(false);
    showToast(t('common.saved'));
  };

  const handleIncrement = () => {
    if (delta < 1) return;
    const completed = incrementGoal(goal.id, delta, progressNote);
    setPreviewing(false);
    setDelta(1);
    setProgressNote('');
    if (completed) {
      vibrateIfEnabled(50);
      setShowComplete(true);
    } else {
      showToast(t('goalDetail.toastIncrement', { delta }));
    }
  };

  const openEventSheet = () => {
    setEventDate(today());
    setEventNote('');
    setShowEventSheet(true);
  };

  const handleAddEvent = () => {
    const ok = addGoalEvent(goal.id, eventDate, eventNote);
    if (!ok) {
      showToast(t('goalDetail.toastEventDup'));
      return;
    }
    vibrateIfEnabled(30);
    setShowEventSheet(false);
    showToast(t('goalDetail.toastEventAdded'));
  };

  const handleRemoveEvent = () => {
    if (!deletingEvent) return;
    if (!isQuit) {
      removeGoalProgressEvent(goal.id, deletingEvent.id);
    } else {
      removeGoalEvent(goal.id, deletingEvent.id);
    }
    setDeletingEvent(null);
  };

  const handleFocus = () => {
    if (activeGoalPomo) {
      navigate('/pomodoro-timer');
      return;
    }
    if (state.activePomodoro) {
      showToast(t('goalDetail.toastBusyPomo', { name: state.activePomodoro.habitName }));
      return;
    }
    startGoalPomodoro(goal);
    navigate('/pomodoro-timer');
  };

  const handleConfirmAction = () => {
    if (confirmType === 'complete') {
      updateGoal(goal.id, { status: 'completed', currentValue: goal.targetValue, completedAt: new Date().toISOString() });
      vibrateIfEnabled(50);
      setShowComplete(true);
    } else if (confirmType === 'abandon') {
      updateGoal(goal.id, { status: 'abandoned' });
      showToast(t('goalDetail.toastAbandoned'));
    } else if (confirmType === 'delete') {
      deleteGoal(goal.id);
      navigate(-1);
    }
    setConfirmType(null);
  };

  const currentGoal = state.goals.find((g) => g.id === id) || goal;

  const pomoPhaseDuration = activeGoalPomo
    ? (activeGoalPomo.isBreak ? activeGoalPomo.breakMinutes : activeGoalPomo.workMinutes) * 60
    : 0;
  const pomoNow = activeGoalPomo?.pausedAt ?? nowMs;
  const pomoRemaining = activeGoalPomo
    ? Math.max(0, pomoPhaseDuration - Math.floor((pomoNow - activeGoalPomo.phaseStartedAt) / 1000))
    : 0;
  const pomoPct = pomoPhaseDuration > 0 ? (pomoRemaining / pomoPhaseDuration) * 100 : 0;
  const fmtTimer = (s: number) => {
    const m = Math.floor(s / 60), sec = s % 60;
    return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  };

  const formatDurationText = (days: number) =>
    days >= 30
      ? t('common.durationMonthsDays', { months: Math.floor(days / 30), days: days % 30 })
      : t('common.durationDays', { days });

  return (
    <div className="ht-page">
      <div className="ht-wrap">
        {/* 返回 */}
        <button onClick={() => navigate(-1)} className="text-[var(--text-2)] text-sm mb-3 hover:underline">
          ← {t('common.back')}
        </button>

        {/* 目标内联计时返回条（仅当本目标番茄钟在后台运行时展示，无全站遮挡浮层） */}
        {activeGoalPomo && (
          <button
            type="button"
            onClick={() => navigate('/pomodoro-timer')}
            className="w-full ht-card p-3 mb-3 text-left transition-transform active:scale-[0.99]"
            style={{ background: 'var(--accent-soft)', borderColor: 'var(--accent-border)' }}
          >
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span
                className="font-semibold"
                style={{
                  color: activeGoalPomo.pausedAt
                    ? '#f59e0b'
                    : activeGoalPomo.isBreak
                      ? '#10b981'
                      : 'var(--accent)',
                }}
              >
                {activeGoalPomo.pausedAt
                  ? t('goalDetail.pomoPaused')
                  : activeGoalPomo.isBreak
                    ? t('goalDetail.pomoBreak')
                    : t('goalDetail.pomoWork')}
              </span>
              <span className="flex items-center gap-1.5">
                <span className="font-mono font-bold tabular-nums" style={{ color: 'var(--text)' }}>
                  {fmtTimer(pomoRemaining)}
                </span>
                <span className="font-semibold" style={{ color: 'var(--accent)' }}>{t('goalDetail.returnTimer')}</span>
              </span>
            </div>
            <div
              className="h-1.5 rounded-full overflow-hidden"
              style={{ background: activeGoalPomo.isBreak ? 'var(--break-grad-2)' : 'var(--work-grad-2)' }}
            >
              <div
                className="h-full rounded-full transition-all duration-1000 ease-linear"
                style={{
                  width: `${pomoPct}%`,
                  background: activeGoalPomo.isBreak ? '#10b981' : 'var(--accent)',
                }}
              />
            </div>
          </button>
        )}

        {/* 头部信息 */}
        <div className="ht-card p-4 mb-4">
          <div className="flex items-center gap-3 mb-3">
            <div
              className="w-14 h-14 rounded-xl flex items-center justify-center text-2xl shrink-0 overflow-hidden"
              style={{ background: catColor + '22' }}
            >
              {goal.iconImage ? (
                <img src={goal.iconImage} className="w-full h-full object-cover" alt="" />
              ) : (
                <span>{goal.emoji}</span>
              )}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl font-bold text-[var(--text)] truncate">{goal.name}</h1>
                <span className="text-xs px-2 py-0.5 rounded-full text-white shrink-0" style={{ background: catColor }}>
                  {getGoalCategoryLabel(goal.category, lang)}
                </span>
                <span className="text-xs px-2 py-0.5 rounded-full bg-[var(--surface)] text-[var(--text-2)] shrink-0">
                  {goalModeLabel(goal, lang)}
                </span>
              </div>
              <p className="text-xs text-[var(--muted)]">{formatGoalRange(goal, lang)}</p>
            </div>
            {goal.status === 'active' && (
              <button onClick={() => setShowEdit(true)} className="text-sm text-indigo-500 hover:text-indigo-400 shrink-0">
                {t('common.edit')}
              </button>
            )}
          </div>

          {/* 进度区 */}
          <div className="text-center mb-3">
            <div className="flex items-center justify-center gap-1 text-3xl font-bold">
              <span style={{ color: catColor }}>{currentValue}</span>
              {showPreview && (
                <>
                  <span className="text-lg text-green-500">+{delta}</span>
                  <span className="text-lg text-[var(--muted-2)]">→</span>
                  <span style={{ color: catColor }}>{previewVal}</span>
                </>
              )}
              <span className="text-[var(--muted-2)] text-xl mx-1">/</span>
              <span className="text-[var(--text-2)]">{goal.targetValue}</span>
              <span className="text-base text-[var(--muted)] ml-1">{unit}</span>
            </div>
            <p className="text-lg font-semibold mt-1" style={{ color: barColor }}>
              {showPreview ? (
                <span>
                  {pct}% <span className="text-xs font-medium text-green-500">{t('goalDetail.previewPct', { pct: previewPct })}</span>
                </span>
              ) : (
                `${pct}%`
              )}
            </p>

            <div className="h-2.5 rounded-full bg-[var(--border)] overflow-hidden relative mt-2">
              <div className="h-full rounded-full absolute left-0 top-0 transition-all" style={{ width: `${pct}%`, background: barColor }} />
              {showPreview && (
                <div
                  className="h-full rounded-full absolute top-0 transition-all opacity-60"
                  style={{ width: `${Math.max(0, previewPct - pct)}%`, left: `${pct}%`, background: catColor }}
                />
              )}
            </div>
          </div>

          {/* 非限额戒除目标才显示「还差 X / 目标达成」，避免限额 0 次目标在进行中误判已达成 */}
          {goal.status === 'active' && !isQuota && remaining > 0 && (
            <p className="text-center text-sm text-[var(--muted)]">
              {t('goalDetail.remaining', {
                remaining: Math.max(0, goal.targetValue - (showPreview ? previewVal : currentValue)),
                unit,
              }).replace(/\s+/g, ' ').trim()}
            </p>
          )}
          {goal.status === 'active' && !isQuota && remaining <= 0 && (
            <p className="text-center text-sm text-green-500">{t('goalDetail.reached')}</p>
          )}
          {goal.status === 'active' && isQuota && (
            <div className="text-center text-xs text-[var(--muted)] space-y-1 mt-1">
              <p className={isQuotaOver ? 'text-red-500 dark:text-red-400 font-medium' : ''}>
                {isQuotaOver
                  ? t('goalDetail.quotaExceeded', { over: quotaOver(goal) })
                  : goal.targetValue === 0
                    ? t('goalDetail.quotaZeroKeep')
                    : t('goalDetail.quotaRemaining', { remaining: quotaRemaining(goal) })}
                {' · '}
                {t('goalDetail.quotaPeriod', { elapsed: quotaElapsedDays(goal), total: quotaPeriodDays(goal) })}
              </p>
              <p>
                {t('goalDetail.quotaAutoSettle', {
                  endDate: goal.endDate || '',
                  gap: quotaLongestGap(goal),
                })}
              </p>
            </div>
          )}
          {goal.status === 'completed' && (
            <div className="text-center">
              <p className={goalMet(goal) ? 'text-green-500 font-medium' : 'text-red-500 dark:text-red-400 font-medium'}>
                {goalMet(goal)
                  ? t('goalDetail.completedMet')
                  : t('goalDetail.completedExceeded', { used: quotaUsed(goal), target: goal.targetValue })}
              </p>
              <div className="mt-2 space-y-1 text-xs text-[var(--muted)]">
                <p>{t('goalDetail.startTime', { date: formatDate(goal.startDate, lang) })}</p>
                <p>
                  {t('goalDetail.completeTime', {
                    date: goal.completedAt ? formatDate(formatLocalDate(new Date(goal.completedAt)), lang) : '-',
                  })}
                </p>
                <p>
                  {t('goalDetail.duration', {
                    dur: formatDurationText(
                      Math.max(
                        1,
                        diffDays(
                          goal.startDate,
                          goal.completedAt ? formatLocalDate(new Date(goal.completedAt)) : today(),
                        ),
                      ),
                    ),
                  })}
                </p>
              </div>
            </div>
          )}
          {goal.status === 'abandoned' && <p className="text-center text-[var(--muted-2)]">{t('goalDetail.abandoned')}</p>}
          {overdue && <p className="text-center text-red-400 text-sm">{t('goalDetail.overdue')}</p>}
        </div>

        {/* 操作按钮区 */}
        {goal.status === 'active' && (
          <div className="space-y-3">
            {/* 养成型：手动累加 + 选填备注 */}
            {!isQuit && (
              <div className="ht-card p-4 space-y-2.5">
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => { setDelta((d) => Math.max(1, d - 1)); setPreviewing(true); }}
                    className="w-10 h-10 rounded-xl bg-[var(--surface)] hover:bg-[var(--surface-2)] text-lg"
                  >
                    −
                  </button>
                  <span className="text-xl font-bold text-[var(--text)] min-w-[3ch] text-center">{delta}</span>
                  <button
                    onClick={() => { setDelta((d) => d + 1); setPreviewing(true); }}
                    className="w-10 h-10 rounded-xl bg-[var(--surface)] hover:bg-[var(--surface-2)] text-lg"
                  >
                    +
                  </button>
                  <button
                    onClick={handleIncrement}
                    className="flex-1 py-2.5 rounded-xl bg-indigo-500 text-white font-medium hover:bg-indigo-600 transition-colors"
                  >
                    {t('common.confirm')}
                  </button>
                </div>
                <input
                  type="text"
                  value={progressNote}
                  onChange={(e) => setProgressNote(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleIncrement();
                  }}
                  placeholder={t('goalDetail.progressNotePlaceholder')}
                  maxLength={60}
                  className="ht-input !py-2 !text-xs"
                />
              </div>
            )}

            {/* 戒除型：记一次破戒/超限 */}
            {isQuit && (
              <button
                onClick={openEventSheet}
                className="w-full py-3 rounded-xl bg-red-500/15 border border-red-300/40 text-red-500 font-semibold hover:bg-red-500/25 transition-colors"
              >
                {isQuota ? '📌' : '🚨'} {goalEventActionLabel(goal, lang)}
              </button>
            )}

            {/* 专注按钮：与小程序一致，仅养成型目标显示 */}
            {!isQuit && (
              <button
                onClick={handleFocus}
                className="w-full py-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-[var(--text)] font-medium hover:bg-[var(--surface-2)] transition-colors"
              >
                {activeGoalPomo ? t('goalDetail.focusResume') : t('goalDetail.focusStart')}
              </button>
            )}

            {/* 截止提醒 */}
            {goal.endDate && (
              <div className="ht-card p-4 flex items-center gap-3">
                <div className="flex-1">
                  <span className="text-sm font-medium text-[var(--text)]">{t('goalForm.remindTitle')}</span>
                  <p className="text-xs text-[var(--muted-2)] mt-0.5">{t('goalForm.remindDesc')}</p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const next = !goal.remindEnabled;
                    if (next && isNativeApp()) {
                      const ok = await requestNotificationPermission();
                      if (!ok) {
                        showToast(t('habitForm.toastNotifyDenied'));
                        return;
                      }
                      if (!(await getExactAlarmSetting())) {
                        showToast(t('habitForm.toastExactAlarm'));
                        openExactAlarmSettings();
                      }
                    }
                    updateGoal(goal.id, { remindEnabled: next });
                  }}
                  className={`relative w-12 h-7 rounded-full shrink-0 transition-colors ${
                    goal.remindEnabled ? 'bg-indigo-500' : 'bg-[var(--surface-2)]'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 w-6 h-6 rounded-full bg-white shadow transition-all ${
                      goal.remindEnabled ? 'left-5' : 'left-0.5'
                    }`}
                  />
                </button>
              </div>
            )}

            {/* 完成/放弃 */}
            <div className="flex gap-3">
              {!isQuit && (
                <button
                  onClick={() => setConfirmType('complete')}
                  className="flex-1 py-2.5 rounded-xl bg-green-500/20 text-green-600 dark:text-green-400 font-medium hover:bg-green-500/30 transition-colors"
                >
                  {t('goalDetail.completeBtn')}
                </button>
              )}
              <button
                onClick={() => setConfirmType('abandon')}
                className="flex-1 py-2.5 rounded-xl bg-[var(--surface)] text-[var(--muted)] hover:bg-[var(--surface-2)] transition-colors"
              >
                {t('goalDetail.abandonBtn')}
              </button>
            </div>

            <button
              onClick={() => setConfirmType('delete')}
              className="w-full py-2.5 rounded-xl text-red-400 hover:text-red-500 hover:bg-[var(--surface)] transition-colors text-sm"
            >
              {t('goalDetail.deleteBtn')}
            </button>
          </div>
        )}

        {/* 推进记录（养成型，含已完成状态下展示并支持删除撤回） */}
        {!isQuit && events.length > 0 && (
          <div className="mt-4 ht-card p-4">
            <h3 className="text-sm font-semibold text-[var(--text)] mb-3">
              {t('goalDetail.eventsProgressTitle', { count: events.length })}
            </h3>
            <div className="space-y-2">
              {events.map((ev) => (
                <div key={ev.id} className="flex items-center gap-2.5 text-sm">
                  <span className="text-[var(--muted)] tabular-nums shrink-0 text-xs">{ev.date}</span>
                  {ev.delta !== undefined && (
                    <span
                      className="text-xs font-semibold px-1.5 py-0.5 rounded-md shrink-0 tabular-nums"
                      style={{ background: catColor + '1A', color: catColor }}
                    >
                      +{ev.delta}{unit ? ` ${unit}` : ''}
                    </span>
                  )}
                  <span className="flex-1 min-w-0 text-[var(--text-2)] truncate text-xs">
                    {ev.note || '—'}
                  </span>
                  {goal.status !== 'abandoned' && (
                    <button
                      onClick={() => setDeletingEvent(ev)}
                      className="text-xs text-red-400 hover:text-red-300 shrink-0"
                    >
                      {t('common.delete')}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 破戒 / 超限记录 */}
        {isQuit && events.length > 0 && (
          <div className="mt-4 ht-card p-4">
            <h3 className="text-sm font-semibold text-[var(--text)] mb-3">
              {isQuota
                ? t('goalDetail.eventsQuotaTitle', { count: events.length })
                : t('goalDetail.eventsStreakTitle', { count: events.length })}
            </h3>
            <div className="space-y-2">
              {events.map((ev) => (
                <div key={ev.id} className="flex items-center gap-3 text-sm">
                  <span className="text-[var(--muted)] tabular-nums shrink-0">{ev.date}</span>
                  <span className="flex-1 min-w-0 text-[var(--text-2)] truncate">{ev.note || '—'}</span>
                  {goal.status === 'active' && (
                    <button
                      onClick={() => setDeletingEvent(ev)}
                      className="text-xs text-red-400 hover:text-red-300 shrink-0"
                    >
                      {t('common.delete')}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {goal.status !== 'active' && (
          <button
            onClick={() => setConfirmType('delete')}
            className="w-full py-2.5 rounded-xl text-red-400 hover:text-red-500 hover:bg-[var(--surface)] transition-colors text-sm"
          >
            {t('goalDetail.deleteBtn')}
          </button>
        )}

        {/* 编辑表单 */}
        <GoalForm open={showEdit} initial={goal} onClose={() => setShowEdit(false)} onSubmit={handleEdit} />

        {/* 记一次破戒 / 超限 */}
        {showEventSheet && (
          <div className="ht-overlay" onClick={() => setShowEventSheet(false)}>
            <div className="ht-sheet" onClick={(e) => e.stopPropagation()}>
              <h2 className="text-lg font-bold text-[var(--text)] mb-4">{goalEventActionLabel(goal, lang)}</h2>
              <label className="block text-xs font-medium text-[var(--text-2)] mb-1.5">{t('goalDetail.eventDateLabel')}</label>
              <button
                type="button"
                onClick={() => setShowEventPicker(true)}
                className="w-full ht-input flex items-center justify-between text-left"
              >
                <span>{eventDate}</span>
                <span style={{ color: 'var(--muted)' }}>📅</span>
              </button>
              <DatePicker
                open={showEventPicker}
                title={t('goalDetail.eventDatePickerTitle')}
                value={eventDate}
                min={goal.startDate}
                max={today()}
                onClose={() => setShowEventPicker(false)}
                onConfirm={(v) => {
                  setEventDate(v);
                  setShowEventPicker(false);
                }}
              />
              <label className="block text-xs font-medium text-[var(--text-2)] mb-1.5 mt-3">{t('goalDetail.eventNoteLabel')}</label>
              <input
                value={eventNote}
                onChange={(e) => setEventNote(e.target.value)}
                placeholder={t('goalDetail.eventNotePlaceholder')}
                maxLength={40}
                className="ht-input"
              />
              <div className="flex gap-3 mt-5">
                <button onClick={() => setShowEventSheet(false)} className="flex-1 py-2.5 rounded-xl bg-[var(--surface)] text-[var(--text-2)]">
                  {t('common.cancel')}
                </button>
                <button onClick={handleAddEvent} className="flex-1 py-2.5 rounded-xl bg-red-500 text-white font-medium">
                  {t('goalDetail.eventSubmit')}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 完成弹窗 */}
        <GoalCompleteModal open={showComplete} goal={showComplete ? currentGoal : null} onClose={() => setShowComplete(false)} />

        {/* 确认对话框 */}
        <ConfirmDialog
          open={confirmType === 'complete'}
          title={t('goalDetail.confirmCompleteTitle')}
          message={t('goalDetail.confirmCompleteMsg')}
          onConfirm={handleConfirmAction}
          onCancel={() => setConfirmType(null)}
        />
        <ConfirmDialog
          open={confirmType === 'abandon'}
          title={t('goalDetail.confirmAbandonTitle')}
          message={t('goalDetail.confirmAbandonMsg')}
          onConfirm={handleConfirmAction}
          onCancel={() => setConfirmType(null)}
        />
        <ConfirmDialog
          open={confirmType === 'delete'}
          title={t('goalDetail.confirmDeleteTitle')}
          message={t('goalDetail.confirmDeleteMsg', { name: goal.name })}
          onConfirm={handleConfirmAction}
          onCancel={() => setConfirmType(null)}
        />
        <ConfirmDialog
          open={!!deletingEvent}
          title={
            !isQuit
              ? t('goalDetail.confirmDeleteEventProgress')
              : isQuota
                ? t('goalDetail.confirmDeleteEventQuota')
                : t('goalDetail.confirmDeleteEventStreak')
          }
          message={
            !isQuit
              ? t('goalDetail.confirmDeleteProgressMsg', {
                  date: deletingEvent?.date || '',
                  delta: deletingEvent?.delta ?? 0,
                })
              : t('goalDetail.confirmDeleteEventMsg', { date: deletingEvent?.date || '' })
          }
          onConfirm={handleRemoveEvent}
          onCancel={() => setDeletingEvent(null)}
        />
      </div>
    </div>
  );
}
