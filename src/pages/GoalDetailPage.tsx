// 目标详情页：进度追踪 + 编辑 + 完成/放弃/删除

import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import GoalForm from '../components/GoalForm';
import GoalCompleteModal from '../components/GoalCompleteModal';
import DatePicker from '../components/DatePicker';
import ConfirmDialog from '../components/ConfirmDialog';
import { showToast } from '../utils/toast';
import {
  getExactAlarmSetting,
  isNativeApp,
  openExactAlarmSettings,
  requestNotificationPermission,
} from '../utils/notifications';
import { formatDate, formatLocalDate } from '../utils/date';
import {
  CATEGORY_COLORS,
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

const todayLocal = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export default function GoalDetailPage() {
  const {
    state,
    updateGoal,
    incrementGoal,
    addGoalEvent,
    removeGoalEvent,
    refreshGoals,
    deleteGoal,
    startGoalPomodoro,
  } = useApp();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const goal = state.goals.find((g) => g.id === id);

  const [showEdit, setShowEdit] = useState(false);
  const [showComplete, setShowComplete] = useState(false);
  const [delta, setDelta] = useState(1);
  const [confirmType, setConfirmType] = useState<'complete' | 'abandon' | 'delete' | null>(null);
  const [showEventSheet, setShowEventSheet] = useState(false);
  const [eventDate, setEventDate] = useState(todayLocal());
  const [showEventPicker, setShowEventPicker] = useState(false);
  const [eventNote, setEventNote] = useState('');
  const [deletingEvent, setDeletingEvent] = useState<GoalEvent | null>(null);

  // 跨天/回到详情页时惰性结算（连续达标、限额到期）
  useEffect(() => {
    refreshGoals();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (!goal) {
    return (
      <div className="ht-page">
        <div className="flex flex-col items-center justify-center min-h-dvh gap-4">
          <span className="text-5xl">🔍</span>
          <p className="text-[var(--muted)]">目标不存在</p>
          <button onClick={() => navigate(-1)} className="px-4 py-2 rounded-xl bg-indigo-500 text-white">返回</button>
        </div>
      </div>
    );
  }

  const mode = goalMode(goal);
  const isQuit = mode !== 'build';
  const isQuota = mode === 'quit-quota';
  const currentValue = goalCurrentValue(goal);
  const unit = goalUnit(goal);
  const pct = goalProgress(goal);
  const overdue = isOverdue(goal);
  const remaining = Math.max(0, goal.targetValue - currentValue);
  const catColor = CATEGORY_COLORS[goal.category];
  const events = sortedGoalEvents(goal).slice().reverse();

  const previewVal = Math.min(goal.targetValue, currentValue + delta);
  const previewPct = goal.targetValue > 0 ? Math.round((previewVal / goal.targetValue) * 100) : 0;
  const showPreview = !isQuit && delta > 0 && goal.status === 'active';

  const handleEdit = (data: GoalFormData) => {
    updateGoal(goal.id, data);
    setShowEdit(false);
    showToast('已保存');
  };

  const handleIncrement = () => {
    if (delta < 1) return;
    const completed = incrementGoal(goal.id, delta);
    if (completed) {
      try { navigator.vibrate(50); } catch {}
      setShowComplete(true);
    } else {
      showToast(`+${delta}！继续加油`);
    }
  };

  const openEventSheet = () => {
    setEventDate(todayLocal());
    setEventNote('');
    setShowEventSheet(true);
  };

  const handleAddEvent = () => {
    const ok = addGoalEvent(goal.id, eventDate, eventNote);
    if (!ok) {
      showToast('这一天已经记过，或日期无效');
      return;
    }
    try { navigator.vibrate(30); } catch {}
    setShowEventSheet(false);
    showToast('已记录');
  };

  const handleRemoveEvent = () => {
    if (!deletingEvent) return;
    removeGoalEvent(goal.id, deletingEvent.id);
    setDeletingEvent(null);
  };

  const handleFocus = () => {
    if (state.activePomodoro) {
      showToast('已有进行中的番茄钟');
      return;
    }
    startGoalPomodoro(goal);
    navigate('/pomodoro-timer');
  };

  const handleConfirmAction = () => {
    if (confirmType === 'complete') {
      updateGoal(goal.id, { status: 'completed', currentValue: goal.targetValue, completedAt: new Date().toISOString() });
      try { navigator.vibrate(50); } catch {}
      setShowComplete(true);
    } else if (confirmType === 'abandon') {
      updateGoal(goal.id, { status: 'abandoned' });
      showToast('已放弃');
    } else if (confirmType === 'delete') {
      deleteGoal(goal.id);
      navigate(-1);
    }
    setConfirmType(null);
  };

  const currentGoal = state.goals.find((g) => g.id === id) || goal;

  return (
    <div className="ht-page">
      <div className="ht-wrap">
        {/* 返回 */}
        <button onClick={() => navigate(-1)} className="text-[var(--text-2)] text-sm mb-4 hover:underline">← 返回</button>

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
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold text-[var(--text)] truncate">{goal.name}</h1>
                <span className="text-xs px-2 py-0.5 rounded-full text-white shrink-0" style={{ background: catColor }}>
                  {goal.category}
                </span>
                <span className="text-xs px-2 py-0.5 rounded-full bg-[var(--surface)] text-[var(--text-2)] shrink-0">
                  {goalModeLabel(goal)}
                </span>
              </div>
              <p className="text-xs text-[var(--muted)]">{formatGoalRange(goal)}</p>
            </div>
            {goal.status === 'active' && (
              <button onClick={() => setShowEdit(true)} className="text-sm text-indigo-500 hover:text-indigo-400 shrink-0">编辑</button>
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
            <p className="text-lg font-semibold mt-1" style={{ color: catColor }}>{previewPct}%</p>

            <div className="h-2.5 rounded-full bg-[var(--border)] overflow-hidden relative mt-2">
              <div className="h-full rounded-full absolute left-0 top-0 transition-all" style={{ width: `${pct}%`, background: catColor }} />
              {showPreview && (
                <div
                  className="h-full rounded-full absolute top-0 transition-all opacity-60"
                  style={{ width: `${previewPct - pct}%`, left: `${pct}%`, background: catColor }}
                />
              )}
            </div>
          </div>

          {goal.status === 'active' && remaining > 0 && (
            <p className="text-center text-sm text-[var(--muted)]">
              还差 {Math.max(0, goal.targetValue - (isQuit ? currentValue : previewVal))} {unit}
            </p>
          )}
          {goal.status === 'active' && remaining <= 0 && (
            <p className="text-center text-sm text-green-500">🎉 目标达成！</p>
          )}
          {goal.status === 'active' && isQuota && (
            <div className="text-center text-xs text-[var(--muted)] space-y-1 mt-1">
              <p className={quotaOver(goal) > 0 ? 'text-red-400' : ''}>
                {quotaOver(goal) > 0 ? `已超出 ${quotaOver(goal)} 次` : `还能记录 ${quotaRemaining(goal)} 次`}
                {' · '}周期已过 {quotaElapsedDays(goal)}/{quotaPeriodDays(goal)} 天
              </p>
              <p>{goal.endDate} 结束后自动结算，最长间隔 {quotaLongestGap(goal)} 天</p>
            </div>
          )}
          {goal.status === 'completed' && (
            <div className="text-center">
              <p className={goalMet(goal) ? 'text-green-500 font-medium' : 'text-red-400 font-medium'}>
                {goalMet(goal) ? '🎉 目标已完成' : `❌ 未达标：用了 ${quotaUsed(goal)} 次，上限 ${goal.targetValue} 次`}
              </p>
              <div className="mt-2 space-y-1 text-xs text-[var(--muted)]">
                <p>开始时间：{formatDate(goal.startDate)}</p>
                <p>完成时间：{goal.completedAt ? formatDate(formatLocalDate(new Date(goal.completedAt))) : '-'}</p>
                <p>完成用时：{(() => {
                  const start = new Date(goal.startDate + 'T00:00:00');
                  const endStr = goal.completedAt ? formatLocalDate(new Date(goal.completedAt)) : todayLocal();
                  const end = new Date(endStr + 'T00:00:00');
                  const d = Math.max(1, Math.floor((end.getTime() - start.getTime()) / 86400000));
                  return d >= 30 ? `${Math.floor(d / 30)} 个月 ${d % 30} 天` : `${d} 天`;
                })()}</p>
              </div>
            </div>
          )}
          {goal.status === 'abandoned' && <p className="text-center text-[var(--muted-2)]">已放弃</p>}
          {overdue && <p className="text-center text-red-400 text-sm">已超过截止日期</p>}
        </div>

        {/* 操作按钮区 */}
        {goal.status === 'active' && (
          <div className="space-y-3">
            {/* 养成型：手动累加 */}
            {!isQuit && (
              <div className="ht-card p-4">
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => setDelta(Math.max(1, delta - 1))}
                    className="w-10 h-10 rounded-xl bg-[var(--surface)] hover:bg-[var(--surface-2)] text-lg"
                  >
                    −
                  </button>
                  <span className="text-xl font-bold text-[var(--text)] min-w-[3ch] text-center">{delta}</span>
                  <button
                    onClick={() => setDelta(delta + 1)}
                    className="w-10 h-10 rounded-xl bg-[var(--surface)] hover:bg-[var(--surface-2)] text-lg"
                  >
                    +
                  </button>
                  <button
                    onClick={handleIncrement}
                    className="flex-1 py-2.5 rounded-xl bg-indigo-500 text-white font-medium hover:bg-indigo-600 transition-colors"
                  >
                    确认
                  </button>
                </div>
              </div>
            )}

            {/* 戒除型：记一次破戒/超限 */}
            {isQuit && (
              <button
                onClick={openEventSheet}
                className="w-full py-3 rounded-xl bg-red-500/15 border border-red-300/40 text-red-500 font-semibold hover:bg-red-500/25 transition-colors"
              >
                {isQuota ? '📌' : '🚨'} {goalEventActionLabel(goal)}
              </button>
            )}

            {/* 专注按钮：与小程序一致，仅养成型目标显示 */}
            {!isQuit && (
              <button
                onClick={handleFocus}
                className="w-full py-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-[var(--text)] font-medium hover:bg-[var(--surface-2)] transition-colors"
              >
                🧘 专注
              </button>
            )}

            {/* 截止提醒 */}
            {goal.endDate && (
              <div className="ht-card p-4 flex items-center gap-3">
                <div className="flex-1">
                  <span className="text-sm font-medium text-[var(--text)]">⏰ 截止前一天提醒</span>
                  <p className="text-xs text-[var(--muted-2)] mt-0.5">前一天 20:00 系统通知</p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const next = !goal.remindEnabled;
                    if (next && isNativeApp()) {
                      const ok = await requestNotificationPermission();
                      if (!ok) {
                        showToast('通知权限没开，到点不会响；请到系统设置里允许通知');
                        return;
                      }
                      if (!(await getExactAlarmSetting())) {
                        showToast('还要允许「闹钟和提醒」，通知才能准点');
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
                  ✅ 完成目标
                </button>
              )}
              <button
                onClick={() => setConfirmType('abandon')}
                className="flex-1 py-2.5 rounded-xl bg-[var(--surface)] text-[var(--muted)] hover:bg-[var(--surface-2)] transition-colors"
              >
                放弃
              </button>
            </div>

            <button
              onClick={() => setConfirmType('delete')}
              className="w-full py-2.5 rounded-xl text-red-400 hover:text-red-500 hover:bg-[var(--surface)] transition-colors text-sm"
            >
              删除目标
            </button>
          </div>
        )}

        {/* 破戒 / 超限记录 */}
        {isQuit && events.length > 0 && (
          <div className="mt-4 ht-card p-4">
            <h3 className="text-sm font-semibold text-[var(--text)] mb-3">
              {isQuota ? '次数记录' : '破戒记录'}（{events.length}）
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
                      删除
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
            删除目标
          </button>
        )}

        {/* 编辑表单 */}
        <GoalForm open={showEdit} initial={goal} onClose={() => setShowEdit(false)} onSubmit={handleEdit} />

        {/* 记一次破戒 / 超限 */}
        {showEventSheet && (
          <div className="ht-overlay" onClick={() => setShowEventSheet(false)}>
            <div className="ht-sheet" onClick={(e) => e.stopPropagation()}>
              <h2 className="text-lg font-bold text-[var(--text)] mb-4">{goalEventActionLabel(goal)}</h2>
              <label className="block text-xs font-medium text-[var(--text-2)] mb-1.5">日期</label>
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
                title="记录日期"
                value={eventDate}
                min={goal.startDate}
                max={todayLocal()}
                onClose={() => setShowEventPicker(false)}
                onConfirm={(v) => {
                  setEventDate(v);
                  setShowEventPicker(false);
                }}
              />
              <label className="block text-xs font-medium text-[var(--text-2)] mb-1.5 mt-3">备注（可选）</label>
              <input
                value={eventNote}
                onChange={(e) => setEventNote(e.target.value)}
                placeholder="诱因 / 场景"
                maxLength={40}
                className="ht-input"
              />
              <div className="flex gap-3 mt-5">
                <button onClick={() => setShowEventSheet(false)} className="flex-1 py-2.5 rounded-xl bg-[var(--surface)] text-[var(--text-2)]">取消</button>
                <button onClick={handleAddEvent} className="flex-1 py-2.5 rounded-xl bg-red-500 text-white font-medium">确认记录</button>
              </div>
            </div>
          </div>
        )}

        {/* 完成弹窗 */}
        <GoalCompleteModal open={showComplete} goal={showComplete ? currentGoal : null} onClose={() => setShowComplete(false)} />

        {/* 确认对话框 */}
        <ConfirmDialog
          open={confirmType === 'complete'}
          title="完成目标"
          message="确定完成此目标吗？进度将设为 100%。"
          onConfirm={handleConfirmAction}
          onCancel={() => setConfirmType(null)}
        />
        <ConfirmDialog
          open={confirmType === 'abandon'}
          title="放弃目标"
          message="确定放弃此目标吗？"
          onConfirm={handleConfirmAction}
          onCancel={() => setConfirmType(null)}
        />
        <ConfirmDialog
          open={confirmType === 'delete'}
          title="删除目标"
          message={`确定删除「${goal.name}」吗？不可恢复。`}
          onConfirm={handleConfirmAction}
          onCancel={() => setConfirmType(null)}
        />
        <ConfirmDialog
          open={!!deletingEvent}
          title={isQuota ? '删除次数记录' : '删除破戒记录'}
          message={`确定删除 ${deletingEvent?.date || ''} 这条记录吗？`}
          onConfirm={handleRemoveEvent}
          onCancel={() => setDeletingEvent(null)}
        />
      </div>
    </div>
  );
}
