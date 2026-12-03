import { useState, useEffect, useRef } from 'react';
import type { Habit, Frequency, HabitReminder, TimeOfDay } from '../types';
import { useApp } from '../context/AppContext';
import { resolveWeekStartsOn } from '../config/app';
import { useI18n } from '../i18n';
import EmojiPicker from './EmojiPicker';
import FrequencyPicker from './FrequencyPicker';
import { fileToIconDataUrl } from '../utils/imageIcon';
import {
  getHabitTimeOfDay,
  getHabitWeekdays,
  getTimeOfDayOptions,
  normalizeWeekdays,
} from '../utils/habitSchedule';
import {
  getExactAlarmSetting,
  isNativeApp,
  openExactAlarmSettings,
  requestNotificationPermission,
} from '../utils/notifications';
import { showToast } from '../utils/toast';
import { HABIT_COLORS, normalizeHabitColor } from '../utils/colors';

const COLORS = HABIT_COLORS;
const clampPomodoro = (n: number) => Math.max(5, Math.min(120, Math.round(n)));

export interface HabitFormSaveData {
  name: string;
  emoji: string;
  color: string;
  frequency: Frequency;
  targetWeekdays?: number[];
  timeOfDay: TimeOfDay;
  usePomodoro: boolean;
  pomodoroMinutes: number;
  dailyGoal: number;
  excludeHolidays: boolean;
  excludeWeekends: boolean;
  unit?: string;
  amountPerCheckin?: number;
  iconImage?: string;
  reminder?: HabitReminder;
}

interface Props {
  open: boolean;
  habit?: Habit | null;
  onSave: (data: HabitFormSaveData) => void;
  onClose: () => void;
}

export default function HabitForm({ open, habit, onSave, onClose }: Props) {
  const { state } = useApp();
  const { t, lang, isEn } = useI18n();
  const weekStartsOn = resolveWeekStartsOn(state.settings?.weekStartsOn, lang);
  const timeOfDayOptions = getTimeOfDayOptions(lang);

  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState('💪');
  const [color, setColor] = useState(COLORS[0]);
  const [frequency, setFrequency] = useState<Frequency>({ type: 'daily' });
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>('anytime');
  const [usePomodoro, setUsePomodoro] = useState(false);
  const [pomodoroMinutes, setPomodoroMinutes] = useState(25);
  const [pomodoroDraft, setPomodoroDraft] = useState('25');
  const [dailyGoal, setDailyGoal] = useState(1);
  const [dailyGoalDraft, setDailyGoalDraft] = useState('1');
  const [excludeRest, setExcludeRest] = useState(false);
  const [unit, setUnit] = useState('');
  const [amountPerCheckin, setAmountPerCheckin] = useState(1);
  const [amountDraft, setAmountDraft] = useState('1');
  const [iconImage, setIconImage] = useState('');
  const [reminderEnabled, setReminderEnabled] = useState(false);
  const [reminderTime, setReminderTime] = useState('20:00');
  const [iconBusy, setIconBusy] = useState(false);
  const iconFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (habit) {
      setName(habit.name);
      setEmoji(habit.emoji);
      setColor(normalizeHabitColor(habit.color));
      setFrequency(
        habit.frequency.type === 'weekdays'
          ? { type: 'weekdays', days: getHabitWeekdays(habit) }
          : habit.frequency,
      );
      setTimeOfDay(getHabitTimeOfDay(habit));
      setUsePomodoro(habit.usePomodoro ?? false);
      const minutes = clampPomodoro(habit.pomodoroMinutes ?? 25);
      setPomodoroMinutes(minutes);
      setPomodoroDraft(String(minutes));
      const dg = Math.max(1, Math.min(99, habit.dailyGoal ?? 1));
      setDailyGoal(dg);
      setDailyGoalDraft(String(dg));
      setExcludeRest(!!(habit.excludeWeekends || habit.excludeHolidays));
      setUnit(habit.unit || '');
      const amt = Math.max(1, Math.min(9999, habit.amountPerCheckin ?? 1));
      setAmountPerCheckin(amt);
      setAmountDraft(String(amt));
      setIconImage(habit.iconImage || '');
      setReminderEnabled(!!habit.reminder?.enabled);
      setReminderTime(habit.reminder?.time || '20:00');
    } else {
      setName('');
      setEmoji('💪');
      setColor(COLORS[0]);
      setFrequency({ type: 'daily' });
      setTimeOfDay('anytime');
      setUsePomodoro(false);
      setPomodoroMinutes(25);
      setPomodoroDraft('25');
      setDailyGoal(1);
      setDailyGoalDraft('1');
      setExcludeRest(false);
      setUnit('');
      setAmountPerCheckin(1);
      setAmountDraft('1');
      setIconImage('');
      setReminderEnabled(false);
      setReminderTime('20:00');
    }
  }, [habit, open]);

  if (!open) return null;

  const parsePomodoro = () => {
    const raw = Number(pomodoroDraft);
    return Number.isFinite(raw) && raw > 0 ? clampPomodoro(raw) : pomodoroMinutes;
  };

  const commitPomodoro = () => {
    const n = parsePomodoro();
    setPomodoroMinutes(n);
    setPomodoroDraft(String(n));
  };

  const stepPomodoro = (delta: number) => {
    const n = clampPomodoro(parsePomodoro() + delta);
    setPomodoroMinutes(n);
    setPomodoroDraft(String(n));
  };

  const parseDailyGoal = () => {
    const raw = Number(dailyGoalDraft);
    return Number.isFinite(raw) && raw >= 1 ? Math.max(1, Math.min(99, Math.round(raw))) : dailyGoal;
  };

  const commitDailyGoal = () => {
    const n = parseDailyGoal();
    setDailyGoal(n);
    setDailyGoalDraft(String(n));
  };

  const stepDailyGoal = (delta: number) => {
    const n = Math.max(1, Math.min(99, parseDailyGoal() + delta));
    setDailyGoal(n);
    setDailyGoalDraft(String(n));
  };

  const parseAmount = () => {
    const raw = Number(amountDraft);
    return Number.isFinite(raw) && raw >= 1 ? Math.max(1, Math.min(9999, Math.round(raw))) : amountPerCheckin;
  };

  const commitAmount = () => {
    const n = parseAmount();
    setAmountPerCheckin(n);
    setAmountDraft(String(n));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const minutes = parsePomodoro();
    const goalNum = parseDailyGoal();
    const amtNum = parseAmount();
    setPomodoroMinutes(minutes);
    setDailyGoal(goalNum);
    setAmountPerCheckin(amtNum);
    const normalizedFreq: Frequency =
      frequency.type === 'weekdays'
        ? { type: 'weekdays', days: normalizeWeekdays(frequency.days) }
        : frequency;
    onSave({
      name: name.trim(),
      emoji,
      color,
      frequency: normalizedFreq,
      targetWeekdays: normalizedFreq.type === 'weekdays' ? normalizedFreq.days : undefined,
      timeOfDay,
      usePomodoro,
      pomodoroMinutes: minutes,
      dailyGoal: goalNum,
      // 英文模式下仅跳过周末，不套用中国法定节假日/补班日
      excludeHolidays: normalizedFreq.type === 'daily' && !isEn ? excludeRest : false,
      excludeWeekends: normalizedFreq.type === 'daily' ? excludeRest : false,
      unit: unit.trim(),
      amountPerCheckin: amtNum,
      iconImage: iconImage || undefined,
      reminder: { enabled: reminderEnabled, time: reminderTime },
    });
    onClose();
  };

  const toggleReminder = async () => {
    const next = !reminderEnabled;
    if (next && isNativeApp()) {
      const ok = await requestNotificationPermission();
      if (!ok) {
        setReminderEnabled(false);
        showToast(t('habitForm.toastNotifyDenied'));
        return;
      }
      if (!(await getExactAlarmSetting())) {
        showToast(t('habitForm.toastExactAlarm'));
        openExactAlarmSettings();
      }
    }
    setReminderEnabled(next);
  };

  const handleIconFile = async (file: File) => {
    setIconBusy(true);
    try {
      setIconImage(await fileToIconDataUrl(file));
      showToast(t('habitForm.toastIconSelected'));
    } catch (e: any) {
      showToast(e?.message || t('habitForm.toastIconFailed'));
    } finally {
      setIconBusy(false);
    }
  };

  return (
    <div className="ht-overlay" onClick={onClose}>
      <div
        className="ht-sheet"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-xl font-bold text-[var(--text)] mb-6">
          {habit ? t('habitForm.editTitle') : t('habitForm.newTitle')}
        </h2>
        <form onSubmit={handleSubmit} className="space-y-5" noValidate>
          <div>
            <label className="block text-sm font-medium text-[var(--text-2)] mb-2">{t('habitForm.nameLabel')}</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('habitForm.namePlaceholder')}
              className="ht-input"
              autoFocus
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="block text-sm font-medium text-[var(--text-2)]">{t('habitForm.iconLabel')}</label>
              <span className="text-[11px] text-[var(--muted)]">{t('habitForm.iconHint')}</span>
            </div>
            <EmojiPicker value={emoji} onChange={(e) => { setEmoji(e); setIconImage(''); }} variant="habit" hideLabel />
            <input
              ref={iconFileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleIconFile(f);
                e.currentTarget.value = '';
              }}
            />
            <div className="flex items-center gap-2 mt-2.5">
              {iconImage ? (
                <>
                  <img src={iconImage} alt={t('habitForm.iconAlt')} className="w-10 h-10 rounded-xl object-cover border border-[var(--border-2)]" />
                  <button type="button" onClick={() => setIconImage('')} className="text-xs text-[var(--muted)] underline">
                    {t('habitForm.removeImage')}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => iconFileRef.current?.click()}
                  disabled={iconBusy}
                  className="px-3 py-1.5 rounded-xl border border-[var(--border-2)] bg-[var(--surface)] text-xs text-[var(--text)]"
                >
                  {iconBusy ? t('common.processing') : t('habitForm.uploadImage')}
                </button>
              )}
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-[var(--text-2)] mb-2">{t('habitForm.colorLabel')}</label>
            <div className="flex flex-wrap gap-2">
              {COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  className={`w-8 h-8 rounded-full transition-all ${
                    color === c ? 'ring-2 ring-offset-2 ring-gray-400 scale-110' : ''
                  }`}
                  style={{ background: c }}
                  aria-label={t('habitForm.colorAria', { color: c })}
                />
              ))}
            </div>
          </div>

          <FrequencyPicker
            value={frequency}
            onChange={setFrequency}
            excludeRest={excludeRest}
            onExcludeRestChange={setExcludeRest}
            weekStartsOn={weekStartsOn}
          />

          {/* 早/中/晚时段分组 */}
          <div>
            <label className="block text-sm font-medium text-[var(--text-2)] mb-2">{t('habitForm.timeOfDayLabel')}</label>
            <div className="grid grid-cols-4 gap-1.5">
              {timeOfDayOptions.map((opt) => {
                const active = timeOfDay === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setTimeOfDay(opt.key)}
                    className={`py-2 px-1 rounded-xl text-[11px] font-medium border transition-colors flex flex-col items-center justify-center gap-0.5 ${
                      active
                        ? 'bg-[var(--accent)] border-[var(--accent)] text-white shadow-sm'
                        : 'bg-[var(--surface)] border-[var(--border-2)] text-[var(--text-2)] hover:bg-[var(--surface-2)]'
                    }`}
                  >
                    <span className="text-sm leading-none">{opt.icon}</span>
                    <span className="truncate max-w-full leading-tight">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Daily goal */}
          <div>
            <label className="block text-sm font-medium text-[var(--text-2)] mb-2">{t('habitForm.dailyGoalLabel')}</label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => stepDailyGoal(-1)}
                className="w-8 h-8 rounded-lg bg-[var(--surface)] hover:bg-[var(--surface-2)]"
              >
                -
              </button>
              <input
                type="text"
                inputMode="numeric"
                value={dailyGoalDraft}
                onChange={(e) => setDailyGoalDraft(e.target.value.replace(/[^\d]/g, '').slice(0, 2))}
                onBlur={commitDailyGoal}
                className="ht-input !w-16 !text-center !py-1.5"
              />
              <button
                type="button"
                onClick={() => stepDailyGoal(1)}
                className="w-8 h-8 rounded-lg bg-[var(--surface)] hover:bg-[var(--surface-2)]"
              >
                +
              </button>
              <span className="text-xs text-[var(--muted)]">{t('habitForm.timesPerDay')}</span>
            </div>
          </div>

          {/* 单位与每次量 */}
          <div>
            <label className="block text-sm font-medium text-[var(--text-2)] mb-2">{t('habitForm.unitSection')}</label>
            <div className="flex items-center gap-2">
              <input
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder={t('habitForm.unitPlaceholder')}
                maxLength={10}
                className="ht-input"
              />
              <input
                type="text"
                inputMode="numeric"
                value={amountDraft}
                onChange={(e) => setAmountDraft(e.target.value.replace(/[^\d]/g, '').slice(0, 4))}
                onBlur={commitAmount}
                className="ht-input !w-20 !text-center"
              />
              <span className="text-xs text-[var(--muted)] shrink-0">{t('habitForm.perTime')}</span>
            </div>
            {unit.trim() && (
              <p className="text-[11px] text-[var(--muted)] mt-1">
                {t('habitForm.unitPreview', {
                  per: parseAmount(),
                  unit: unit.trim(),
                  total: parseDailyGoal() * parseAmount(),
                })}
              </p>
            )}
          </div>

          {/* 每日提醒 */}
          <div className="bg-[var(--surface)] rounded-xl p-4">
            <div className="flex items-center gap-3">
              <div className="flex-1">
                <span className="text-sm font-medium text-[var(--text)]">{t('habitForm.reminderTitle')}</span>
                <p className="text-xs text-[var(--muted)] mt-0.5">
                  {reminderEnabled
                    ? t('habitForm.reminderOnDesc', { time: reminderTime })
                    : t('habitForm.reminderOffDesc')}
                </p>
              </div>
              <button
                type="button"
                onClick={toggleReminder}
                className={`relative w-12 h-7 rounded-full shrink-0 transition-colors ${
                  reminderEnabled ? 'bg-[var(--accent)]' : 'bg-gray-300 dark:bg-gray-600'
                }`}
              >
                <span
                  className={`absolute top-0.5 w-6 h-6 rounded-full bg-white shadow transition-all ${
                    reminderEnabled ? 'left-5' : 'left-0.5'
                  }`}
                />
              </button>
            </div>
            {reminderEnabled && (
              <div className="flex items-center gap-2 mt-3 flex-wrap">
                <span className="text-xs text-[var(--muted)]">{t('habitForm.reminderTimeLabel')}</span>
                <input
                  type="time"
                  value={reminderTime}
                  onChange={(e) => setReminderTime(e.target.value)}
                  className="ht-input !w-auto !py-1.5"
                />
                <span className="text-[11px] text-[var(--muted)]">{t('habitForm.reminderSkipToday')}</span>
              </div>
            )}
          </div>

          {/* Pomodoro toggle */}
          <div className="bg-[var(--surface)] rounded-xl p-4">
            <div className="flex items-center gap-3 mb-3">
              <div className="flex-1">
                <span className="text-sm font-medium text-[var(--text)]">{t('habitForm.pomoTitle')}</span>
                <p className="text-xs text-[var(--muted)] mt-0.5">{t('habitForm.pomoDesc')}</p>
              </div>
              <button
                type="button"
                onClick={() => setUsePomodoro(!usePomodoro)}
                className={`relative w-12 h-7 rounded-full shrink-0 transition-colors ${
                  usePomodoro ? 'bg-[var(--accent)]' : 'bg-gray-300 dark:bg-gray-600'
                }`}
              >
                <span
                  className={`absolute top-0.5 w-6 h-6 rounded-full bg-white shadow transition-all ${
                    usePomodoro ? 'left-5' : 'left-0.5'
                  }`}
                />
              </button>
            </div>

            {usePomodoro && (
              <div className="flex items-center gap-2">
                <span className="text-xs text-[var(--muted)]">{t('habitForm.pomoDuration')}</span>
                <button
                  type="button"
                  onClick={() => stepPomodoro(-5)}
                  className="w-7 h-7 rounded-lg bg-[var(--surface-2)] text-sm"
                >
                  -
                </button>
                <input
                  type="text"
                  inputMode="numeric"
                  value={pomodoroDraft}
                  onChange={(e) => setPomodoroDraft(e.target.value.replace(/[^\d]/g, '').slice(0, 3))}
                  onBlur={commitPomodoro}
                  className="ht-input !w-14 !text-center !py-1"
                />
                <button
                  type="button"
                  onClick={() => stepPomodoro(5)}
                  className="w-7 h-7 rounded-lg bg-[var(--surface-2)] text-sm"
                >
                  +
                </button>
                <span className="text-xs text-[var(--muted)]">{t('common.minutes')}</span>
              </div>
            )}
          </div>

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-4 py-2.5 rounded-xl bg-[var(--surface)] hover:bg-[var(--surface-2)] transition-colors"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              className="flex-1 px-4 py-2.5 rounded-xl bg-[var(--accent)] text-white font-medium hover:opacity-90 transition-opacity"
            >
              {habit ? t('common.save') : t('common.create')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
