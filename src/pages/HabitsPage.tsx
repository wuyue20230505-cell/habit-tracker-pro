import { useState } from 'react';
import { useApp } from '../context/AppContext';
import { useProCtx } from '../context/ProContext';
import type { Habit } from '../types';
import HabitForm from '../components/HabitForm';
import EmptyState from '../components/EmptyState';
import ConfirmDialog from '../components/ConfirmDialog';
import { normalizeHabitColor } from '../utils/colors';

export default function HabitsPage() {
  const { state, addHabit, moveHabit, dispatch } = useApp();
  const { isPro, checkHabitLimit } = useProCtx();
  const [formOpen, setFormOpen] = useState(false);
  const [editingHabit, setEditingHabit] = useState<Habit | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const activeHabits = state.habits.filter((h) => !h.archived);
  const archivedHabits = state.habits.filter((h) => h.archived);

  const handleNew = () => {
    if (!checkHabitLimit(activeHabits.length)) return; // Pro 限制
    setEditingHabit(null);
    setFormOpen(true);
  };

  const handleSave = (data: { name: string; emoji: string; color: string; frequency: { type: 'daily' } | { type: 'weekly'; count: number } | { type: 'monthly'; count: number }; usePomodoro: boolean; pomodoroMinutes: number; dailyGoal: number; excludeHolidays: boolean; excludeWeekends: boolean; unit?: string; amountPerCheckin?: number; iconImage?: string; reminder?: { enabled: boolean; time: string } }) => {
    if (editingHabit) {
      dispatch({ type: 'UPDATE_HABIT', payload: { ...editingHabit, ...data } });
    } else {
      addHabit(data);
    }
    setEditingHabit(null);
  };

  const handleDelete = () => {
    if (deletingId) {
      dispatch({ type: 'DELETE_HABIT', payload: deletingId });
      setDeletingId(null);
    }
  };

  const freqText = (h: Habit) =>
    h.frequency.type === 'daily' ? '每天' :
    h.frequency.type === 'weekly' ? `每周 ${(h.frequency as { type: 'weekly'; count: number }).count} 天` :
    `每月 ${(h.frequency as { type: 'monthly'; count: number }).count} 天`;

  return (
    <div className="ht-page">
      <div className="ht-wrap">
        <div className="flex items-center gap-3 mb-4">
          <h1 className="ht-title">习惯管理</h1>
          <p className="ht-sub flex-1">
            {activeHabits.length} 个活跃习惯
            {!isPro && <span className="text-amber-500 ml-1">· 免费版最多3个</span>}
          </p>
          <button onClick={handleNew} className="ht-btn-primary">+ 新建</button>
        </div>

        {activeHabits.length === 0 && archivedHabits.length === 0 ? (
          <EmptyState
            icon="📋"
            title="还没有习惯"
            description="点击右上角新建按钮创建你的第一个习惯"
          />
        ) : (
          <div className={`space-y-2.5 ${formOpen ? 'hidden' : ''}`}>
            {activeHabits.map((h, idx) => (
              <div key={h.id} className="ht-card p-3.5">
                <div className="flex items-center gap-3">
                  <div
                    className="w-11 h-11 rounded-xl flex items-center justify-center text-xl shrink-0 overflow-hidden"
                    style={{ background: normalizeHabitColor(h.color) }}
                  >
                    {h.iconImage ? (
                      <img src={h.iconImage} className="w-full h-full object-cover" alt="" />
                    ) : (
                      <span>{h.emoji}</span>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <h3 className="font-semibold text-sm truncate" style={{ color: 'var(--text)' }}>{h.name}</h3>
                    <p className="text-[11px] mt-0.5 truncate" style={{ color: 'var(--muted)' }}>
                      {freqText(h)}
                      {h.frequency.type === 'daily' && (h.excludeHolidays || h.excludeWeekends) ? ' · 除节假日周末' : ''}
                      {h.usePomodoro ? ` · 🍅${h.pomodoroMinutes ?? 25}分钟` : ''}
                      {h.unit ? ` · 每次 ${h.amountPerCheckin ?? 1}${h.unit}` : ''}
                      {h.reminder?.enabled ? ` · ⏰${h.reminder.time}` : ''}
                    </p>
                  </div>
                </div>

                {/* 操作栏独立成行：窄屏不挤压习惯名称，并补齐上下排序 */}
                <div className="flex items-center justify-between gap-2 mt-3 pt-2.5 border-t border-[var(--border)]">
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => moveHabit(h.id, -1)}
                      disabled={idx === 0}
                      className="ht-btn !px-2.5 !py-1 disabled:opacity-35"
                      aria-label="上移"
                      title="上移"
                    >
                      ↑
                    </button>
                    <button
                      onClick={() => moveHabit(h.id, 1)}
                      disabled={idx === activeHabits.length - 1}
                      className="ht-btn !px-2.5 !py-1 disabled:opacity-35"
                      aria-label="下移"
                      title="下移"
                    >
                      ↓
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => { setEditingHabit(h); setFormOpen(true); }}
                      className="ht-btn !px-2.5 !py-1"
                    >
                      编辑
                    </button>
                    <button
                      onClick={() => dispatch({ type: 'ARCHIVE_HABIT', payload: h.id })}
                      className="ht-btn !px-2.5 !py-1"
                    >
                      归档
                    </button>
                    <button
                      onClick={() => setDeletingId(h.id)}
                      className="text-xs px-2.5 py-1 rounded-lg text-red-500 border border-red-200/60"
                      style={{ background: 'rgba(239,68,68,.08)' }}
                    >
                      删除
                    </button>
                  </div>
                </div>
              </div>
            ))}

            {archivedHabits.length > 0 && (
              <div className="pt-5">
                <h2 className="text-xs font-medium mb-2" style={{ color: 'var(--muted)' }}>已归档</h2>
                <div className="space-y-2">
                  {archivedHabits.map((h) => (
                    <div key={h.id} className="ht-surface p-3.5 flex items-center gap-3 opacity-70">
                      <span className="text-xl">{h.emoji}</span>
                      <div className="flex-1 min-w-0">
                        <h3 className="text-sm line-through truncate" style={{ color: 'var(--muted)' }}>{h.name}</h3>
                      </div>
                      <button
                        onClick={() => dispatch({ type: 'ARCHIVE_HABIT', payload: h.id })}
                        className="ht-btn !px-2.5 !py-1"
                      >
                        恢复
                      </button>
                      <button
                        onClick={() => setDeletingId(h.id)}
                        className="text-xs px-2.5 py-1 rounded-lg text-red-500 border border-red-200/60"
                        style={{ background: 'rgba(239,68,68,.08)' }}
                      >
                        删除
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        <HabitForm
          open={formOpen}
          habit={editingHabit}
          onSave={handleSave}
          onClose={() => { setFormOpen(false); setEditingHabit(null); }}
        />

        <ConfirmDialog
          open={deletingId !== null}
          title="删除习惯"
          message="确定要删除这个习惯吗？相关的打卡记录也会被删除，此操作不可撤销。"
          onConfirm={handleDelete}
          onCancel={() => setDeletingId(null)}
        />
      </div>
    </div>
  );
}
