import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { useI18n } from '../i18n';
import type { Habit } from '../types';
import HabitForm, { type HabitFormSaveData } from '../components/HabitForm';
import EmptyState from '../components/EmptyState';
import ConfirmDialog from '../components/ConfirmDialog';
import { HabitIcon, UiIcon } from '../components/AppIcon';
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
  const [expandedId, setExpandedId] = useState<string | null>(null);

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
          <p className="ht-sub flex-1 ht-num">{t('habits.activeCount', { count: activeHabits.length })}</p>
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
              const accent = normalizeHabitColor(h.color);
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
                    className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 overflow-hidden"
                    style={{
                      background: `${accent}18`,
                      color: accent,
                      border: `1px solid ${accent}30`,
                    }}
                  >
                    <HabitIcon emoji={h.emoji} iconImage={h.iconImage} size={19} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <h3 className="font-semibold text-[14px] truncate" style={{ color: 'var(--text)' }}>{h.name}</h3>
                      {h.timeOfDay && h.timeOfDay !== 'anytime' && (
                        <span
                          className="text-[10px] px-1.5 py-0.5 rounded-md shrink-0 font-medium"
                          style={{ background: 'var(--surface)', color: 'var(--muted)' }}
                        >
                          {timeMeta.label}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] mt-0.5 truncate flex items-center gap-1.5 ht-num" style={{ color: 'var(--muted)' }}>
                      <span>{formatFrequencyLabel(h, lang)}{skipTag}</span>
                      {h.usePomodoro && (
                        <span className="inline-flex items-center gap-0.5">
                          <UiIcon name="clock" size={11} />
                          {h.pomodoroMinutes ?? 25}{t('common.minutes')}
                        </span>
                      )}
                      {h.unit && <span>{t('habits.perCheckin', { amount: h.amountPerCheckin ?? 1, unit: h.unit })}</span>}
                      {h.reminder?.enabled && (
                        <span className="inline-flex items-center gap-0.5">
                          <UiIcon name="bell" size={10} />
                          {h.reminder.time}
                        </span>
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setExpandedId((prev) => (prev === h.id ? null : h.id));
                    }}
                    className="ht-icon-btn shrink-0"
                    style={
                      expandedId === h.id
                        ? { background: 'var(--surface)', color: 'var(--text)', borderColor: 'var(--border)' }
                        : undefined
                    }
                    aria-expanded={expandedId === h.id}
                    aria-label={h.name}
                  >
                    <UiIcon name="more" size={17} />
                  </button>
                </div>

                {expandedId === h.id && (
                  <div className="flex flex-wrap items-center justify-between gap-1.5 mt-3 pt-2.5 border-t border-[var(--border)]">
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => moveHabit(h.id, -1)}
                        disabled={idx === 0}
                        className="ht-btn !px-2 !py-1 disabled:opacity-30 inline-flex items-center"
                        aria-label={t('habits.moveUp')}
                        title={t('habits.moveUp')}
                      >
                        <UiIcon name="arrow-up" size={13} />
                      </button>
                      <button
                        onClick={() => moveHabit(h.id, 1)}
                        disabled={idx === activeHabits.length - 1}
                        className="ht-btn !px-2 !py-1 disabled:opacity-30 inline-flex items-center"
                        aria-label={t('habits.moveDown')}
                        title={t('habits.moveDown')}
                      >
                        <UiIcon name="arrow-down" size={13} />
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
                        className="text-[11px] px-2 py-1 rounded-lg whitespace-nowrap font-medium"
                        style={{ color: 'var(--red)', background: 'rgba(217,72,72,.09)', border: '1px solid rgba(217,72,72,.2)' }}
                      >
                        {t('common.delete')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
              );
            })}

            {archivedHabits.length > 0 && (
              <div className="pt-5">
                <h2 className="text-xs font-medium mb-2" style={{ color: 'var(--muted)' }}>{t('habits.archivedSection')}</h2>
                <div className="space-y-2">
                  {archivedHabits.map((h) => (
                    <div key={h.id} className="ht-surface p-3.5 flex items-center gap-3 opacity-75">
                      <div
                        className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0"
                        style={{ background: 'var(--surface-2)', color: 'var(--muted)' }}
                      >
                        <HabitIcon emoji={h.emoji} iconImage={h.iconImage} size={17} />
                      </div>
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
                        className="text-xs px-2.5 py-1 rounded-lg font-medium"
                        style={{ color: 'var(--red)', background: 'rgba(220,38,38,.09)', border: '1px solid rgba(220,38,38,.2)' }}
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
