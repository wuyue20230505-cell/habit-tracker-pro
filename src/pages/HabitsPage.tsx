import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { useI18n } from '../i18n';
import type { Habit } from '../types';
import HabitForm, { type HabitFormSaveData } from '../components/HabitForm';
import EmptyState from '../components/EmptyState';
import ConfirmDialog from '../components/ConfirmDialog';
import { normalizeHabitColor } from '../utils/colors';
import {
  formatFrequencyLabel,
  getHabitTimeOfDay,
  getTimeOfDayMeta,
} from '../utils/habitSchedule';

export default function HabitsPage() {
  const { state, addHabit, moveHabit, dispatch } = useApp();
  const { t, lang, isEn } = useI18n();
  const navigate = useNavigate();
  const [formOpen, setFormOpen] = useState(false);
  const [editingHabit, setEditingHabit] = useState<Habit | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const activeHabits = state.habits.filter((h) => !h.archived);
  const archivedHabits = state.habits.filter((h) => h.archived);

  const handleNew = () => {
    setEditingHabit(null);
    setFormOpen(true);
  };

  const handleSave = (data: HabitFormSaveData) => {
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

  return (
    <div className="ht-page">
      <div className="ht-wrap">
        <div className="flex items-center gap-3 mb-4">
          <h1 className="ht-title">{t('habits.title')}</h1>
          <p className="ht-sub flex-1">{t('habits.activeCount', { count: activeHabits.length })}</p>
          <button onClick={handleNew} className="ht-btn-primary">{t('common.new')}</button>
        </div>

        {activeHabits.length === 0 && archivedHabits.length === 0 ? (
          <EmptyState
            icon="📋"
            title={t('habits.emptyTitle')}
            description={t('habits.emptyDesc')}
          />
        ) : (
          <div className={`space-y-2.5 ${formOpen ? 'hidden' : ''}`}>
            {activeHabits.map((h, idx) => {
              const timeMeta = getTimeOfDayMeta(getHabitTimeOfDay(h), lang);
              const skipTag = h.frequency.type === 'daily'
                ? (h.excludeHolidays && !isEn
                    ? t('habits.skipRestTag')
                    : h.excludeWeekends
                      ? t('habits.skipWeekendsTag')
                      : '')
                : '';
              return (
              <div key={h.id} className="ht-card p-3.5">
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => navigate(`/habits/${h.id}`)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      navigate(`/habits/${h.id}`);
                    }
                  }}
                  className="flex items-center gap-3 cursor-pointer"
                >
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
                    <div className="flex items-center gap-1.5">
                      <h3 className="font-semibold text-sm truncate" style={{ color: 'var(--text)' }}>{h.name}</h3>
                      {h.timeOfDay && h.timeOfDay !== 'anytime' && (
                        <span
                          className="text-[10px] px-1.5 py-0.5 rounded-full shrink-0"
                          style={{ background: 'var(--surface)', color: 'var(--muted)' }}
                        >
                          {timeMeta.icon} {timeMeta.label}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] mt-0.5 truncate" style={{ color: 'var(--muted)' }}>
                      {formatFrequencyLabel(h, lang)}
                      {skipTag}
                      {h.usePomodoro ? ` · 🍅${h.pomodoroMinutes ?? 25}${t('common.minutes')}` : ''}
                      {h.unit ? t('habits.perCheckin', { amount: h.amountPerCheckin ?? 1, unit: h.unit }) : ''}
                      {h.reminder?.enabled ? ` · ⏰${h.reminder.time}` : ''}
                    </p>
                  </div>
                  <span className="text-base shrink-0" style={{ color: 'var(--muted-2)' }}>›</span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-1.5 mt-3 pt-2.5 border-t border-[var(--border)]">
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => moveHabit(h.id, -1)}
                      disabled={idx === 0}
                      className="ht-btn !px-2 !py-1 !text-[11px] disabled:opacity-35"
                      aria-label={t('habits.moveUp')}
                      title={t('habits.moveUp')}
                    >
                      ↑
                    </button>
                    <button
                      onClick={() => moveHabit(h.id, 1)}
                      disabled={idx === activeHabits.length - 1}
                      className="ht-btn !px-2 !py-1 !text-[11px] disabled:opacity-35"
                      aria-label={t('habits.moveDown')}
                      title={t('habits.moveDown')}
                    >
                      ↓
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    <button
                      onClick={() => navigate(`/habits/${h.id}`)}
                      className="ht-btn !px-2 !py-1 !text-[11px] whitespace-nowrap"
                    >
                      {t('common.detail')}
                    </button>
                    <button
                      onClick={() => { setEditingHabit(h); setFormOpen(true); }}
                      className="ht-btn !px-2 !py-1 !text-[11px] whitespace-nowrap"
                    >
                      {t('common.edit')}
                    </button>
                    <button
                      onClick={() => dispatch({ type: 'ARCHIVE_HABIT', payload: h.id })}
                      className="ht-btn !px-2 !py-1 !text-[11px] whitespace-nowrap"
                    >
                      {t('habits.archive')}
                    </button>
                    <button
                      onClick={() => setDeletingId(h.id)}
                      className="text-[11px] px-2 py-1 rounded-lg text-red-500 border border-red-200/60 whitespace-nowrap"
                      style={{ background: 'rgba(239,68,68,.08)' }}
                    >
                      {t('common.delete')}
                    </button>
                  </div>
                </div>
              </div>
              );
            })}

            {archivedHabits.length > 0 && (
              <div className="pt-5">
                <h2 className="text-xs font-medium mb-2" style={{ color: 'var(--muted)' }}>{t('habits.archivedSection')}</h2>
                <div className="space-y-2">
                  {archivedHabits.map((h) => (
                    <div key={h.id} className="ht-surface p-3.5 flex items-center gap-3 opacity-70">
                      <span className="text-xl">{h.emoji}</span>
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => navigate(`/habits/${h.id}`)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            navigate(`/habits/${h.id}`);
                          }
                        }}
                        className="flex-1 min-w-0 cursor-pointer"
                      >
                        <h3 className="text-sm line-through truncate" style={{ color: 'var(--muted)' }}>{h.name}</h3>
                      </div>
                      <button
                        onClick={() => dispatch({ type: 'ARCHIVE_HABIT', payload: h.id })}
                        className="ht-btn !px-2.5 !py-1"
                      >
                        {t('habits.restore')}
                      </button>
                      <button
                        onClick={() => setDeletingId(h.id)}
                        className="text-xs px-2.5 py-1 rounded-lg text-red-500 border border-red-200/60"
                        style={{ background: 'rgba(239,68,68,.08)' }}
                      >
                        {t('common.delete')}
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
          title={t('habits.deleteTitle')}
          message={t('habits.deleteMessage')}
          onConfirm={handleDelete}
          onCancel={() => setDeletingId(null)}
        />
      </div>
    </div>
  );
}
