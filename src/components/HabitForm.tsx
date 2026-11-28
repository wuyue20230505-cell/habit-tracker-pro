import { useState, useEffect, useRef } from 'react';
import type { Habit, Frequency, HabitReminder } from '../types';
import EmojiPicker from './EmojiPicker';
import FrequencyPicker from './FrequencyPicker';
import { fileToIconDataUrl } from '../utils/imageIcon';
import {
  getExactAlarmSetting,
  isNativeApp,
  openExactAlarmSettings,
  requestNotificationPermission,
} from '../utils/notifications';
import { showToast } from '../utils/toast';
import { HABIT_COLORS, normalizeHabitColor } from '../utils/colors';

// 与小程序共用同一套 hex 色值；旧数据里的 Tailwind 类名由 normalizeHabitColor 转换
const COLORS = HABIT_COLORS;

// 番茄钟时长范围与小程序一致：5–120 分钟
const clampPomodoro = (n: number) => Math.max(5, Math.min(120, Math.round(n)));

interface Props {
  open: boolean;
  habit?: Habit | null;
  onSave: (data: {
    name: string;
    emoji: string;
    color: string;
    frequency: Frequency;
    usePomodoro: boolean;
    pomodoroMinutes: number;
    dailyGoal: number;
    excludeHolidays: boolean;
    excludeWeekends: boolean;
    unit?: string;
    amountPerCheckin?: number;
    iconImage?: string;
    reminder?: HabitReminder;
  }) => void;
  onClose: () => void;
}

export default function HabitForm({ open, habit, onSave, onClose }: Props) {
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState('💪');
  const [color, setColor] = useState(COLORS[0]);
  const [frequency, setFrequency] = useState<Frequency>({ type: 'daily' });
  const [usePomodoro, setUsePomodoro] = useState(false);
  const [pomodoroMinutes, setPomodoroMinutes] = useState(25);
  // 输入框用字符串草稿：允许清空后重新输入，不会每敲一位就被钳到 5
  const [pomodoroDraft, setPomodoroDraft] = useState('25');
  const [dailyGoal, setDailyGoal] = useState(1);
  const [excludeRest, setExcludeRest] = useState(false);
  const [unit, setUnit] = useState('');
  const [amountPerCheckin, setAmountPerCheckin] = useState(1);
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
      setFrequency(habit.frequency);
      setUsePomodoro(habit.usePomodoro ?? false);
      const minutes = clampPomodoro(habit.pomodoroMinutes ?? 25);
      setPomodoroMinutes(minutes);
      setPomodoroDraft(String(minutes));
      setDailyGoal(habit.dailyGoal ?? 1);
      setExcludeRest(!!(habit.excludeHolidays || habit.excludeWeekends));
      setUnit(habit.unit || '');
      setAmountPerCheckin(habit.amountPerCheckin ?? 1);
      setIconImage(habit.iconImage || '');
      setReminderEnabled(!!habit.reminder?.enabled);
      setReminderTime(habit.reminder?.time || '20:00');
    } else {
      setName('');
      setEmoji('💪');
      setColor(COLORS[0]);
      setFrequency({ type: 'daily' });
      setUsePomodoro(false);
      setPomodoroMinutes(25);
      setPomodoroDraft('25');
      setDailyGoal(1);
      setExcludeRest(false);
      setUnit('');
      setAmountPerCheckin(1);
      setIconImage('');
      setReminderEnabled(false);
      setReminderTime('20:00');
    }
  }, [habit, open]);

  if (!open) return null;

  // 空草稿回退到上一次有效值；0 也回退，避免保存出 0 分钟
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

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    // 输入框还没失焦就点创建时，以草稿为准
    const minutes = parsePomodoro();
    setPomodoroMinutes(minutes);
    onSave({
      name: name.trim(),
      emoji,
      color,
      frequency,
      usePomodoro,
      pomodoroMinutes: minutes,
      dailyGoal,
      excludeHolidays: excludeRest,
      excludeWeekends: excludeRest,
      unit: unit.trim(),
      amountPerCheckin: Math.max(1, amountPerCheckin),
      iconImage: iconImage || undefined,
      reminder: { enabled: reminderEnabled, time: reminderTime },
    });
    onClose();
  };

  const toggleReminder = async () => {
    const next = !reminderEnabled;
    setReminderEnabled(next);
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
  };

  const handleIconFile = async (file: File) => {
    setIconBusy(true);
    try {
      setIconImage(await fileToIconDataUrl(file));
      showToast('图片已选好');
    } catch (e: any) {
      showToast(e?.message || '图片处理失败');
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
        <h2 className="text-xl font-bold text-[var(--text)] mb-6">{habit ? '编辑习惯' : '新建习惯'}</h2>
        <form onSubmit={handleSubmit} className="space-y-5" noValidate>
          <div>
            <label className="block text-sm font-medium text-[var(--text-2)] mb-2">名称</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例如：每天喝8杯水"
              className="ht-input"
              autoFocus
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="block text-sm font-medium text-[var(--text-2)]">图标</label>
              <span className="text-[11px] text-[var(--muted)]">可用 emoji，也可以上传图片</span>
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
                  <img src={iconImage} alt="习惯图标" className="w-10 h-10 rounded-xl object-cover border border-[var(--border-2)]" />
                  <button type="button" onClick={() => setIconImage('')} className="text-xs text-[var(--muted)] underline">
                    移除图片
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => iconFileRef.current?.click()}
                  disabled={iconBusy}
                  className="px-3 py-1.5 rounded-xl border border-[var(--border-2)] bg-[var(--surface)] text-xs text-[var(--text)]"
                >
                  {iconBusy ? '处理中…' : '📷 上传图片'}
                </button>
              )}
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-[var(--text-2)] mb-2">颜色</label>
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
                  aria-label={`颜色 ${c}`}
                />
              ))}
            </div>
          </div>

          <FrequencyPicker
            value={frequency}
            onChange={setFrequency}
            excludeRest={excludeRest}
            onExcludeRestChange={setExcludeRest}
          />

          {/* Daily goal */}
          <div>
            <label className="block text-sm font-medium text-[var(--text-2)] mb-2">每日打卡次数</label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDailyGoal((p) => Math.max(1, p - 1))}
                className="w-8 h-8 rounded-lg bg-[var(--surface)] hover:bg-[var(--surface-2)]"
              >
                -
              </button>
              <input
                type="number"
                value={dailyGoal}
                onChange={(e) => setDailyGoal(Math.max(1, Math.min(99, Number(e.target.value))))}
                className="ht-input !w-16 !text-center !py-1.5"
                min={1}
                max={99}
              />
              <button
                type="button"
                onClick={() => setDailyGoal((p) => Math.min(99, p + 1))}
                className="w-8 h-8 rounded-lg bg-[var(--surface)] hover:bg-[var(--surface-2)]"
              >
                +
              </button>
              <span className="text-xs text-[var(--muted)]">次/天</span>
            </div>
          </div>

          {/* 单位与每次量：对齐小程序 */}
          <div>
            <label className="block text-sm font-medium text-[var(--text-2)] mb-2">计量（可选）</label>
            <div className="flex items-center gap-2">
              <input
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="单位，如 杯 / 页 / 公里"
                maxLength={8}
                className="ht-input"
              />
              <input
                type="number"
                value={amountPerCheckin}
                onChange={(e) => setAmountPerCheckin(Math.max(1, Math.min(9999, Number(e.target.value))))}
                className="ht-input !w-20 !text-center"
                min={1}
                max={9999}
              />
              <span className="text-xs text-[var(--muted)] shrink-0">/次</span>
            </div>
            {unit.trim() && (
              <p className="text-[11px] text-[var(--muted)] mt-1">
                每次打卡记 {Math.max(1, amountPerCheckin)}{unit.trim()}，目标 {dailyGoal * Math.max(1, amountPerCheckin)}{unit.trim()}
              </p>
            )}
          </div>

          {/* 每日提醒：真正落到系统通知 */}
          <div className="bg-[var(--surface)] rounded-xl p-4">
            <div className="flex items-center gap-3">
              <div className="flex-1">
                <span className="text-sm font-medium text-[var(--text)]">⏰ 每日提醒</span>
                <p className="text-xs text-[var(--muted)] mt-0.5">
                  {reminderEnabled ? `每天 ${reminderTime} 推送系统通知` : '到点提醒你打卡'}
                </p>
              </div>
              <button
                type="button"
                onClick={toggleReminder}
                className={`relative w-12 h-7 rounded-full shrink-0 transition-colors ${
                  reminderEnabled ? 'bg-indigo-500' : 'bg-gray-300 dark:bg-gray-600'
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
              <div className="flex items-center gap-2 mt-3">
                <span className="text-xs text-[var(--muted)]">提醒时间</span>
                <input
                  type="time"
                  value={reminderTime}
                  onChange={(e) => setReminderTime(e.target.value)}
                  className="ht-input !w-auto !py-1.5"
                />
                <span className="text-[11px] text-[var(--muted)]">今天已打卡则跳过</span>
              </div>
            )}
          </div>

          {/* Pomodoro toggle */}
          <div className="bg-[var(--surface)] rounded-xl p-4">
            <div className="flex items-center gap-3 mb-3">
              <div className="flex-1">
                <span className="text-sm font-medium text-[var(--text)]">🍅 番茄钟模式</span>
                <p className="text-xs text-[var(--muted)] mt-0.5">打卡时自动开启专注计时和音乐</p>
              </div>
              <button
                type="button"
                onClick={() => setUsePomodoro(!usePomodoro)}
                className={`relative w-12 h-7 rounded-full shrink-0 transition-colors ${
                  usePomodoro ? 'bg-indigo-500' : 'bg-gray-300 dark:bg-gray-600'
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
                <span className="text-xs text-[var(--muted)]">专注时长：</span>
                <button
                  type="button"
                  onClick={() => stepPomodoro(-5)}
                  className="w-7 h-7 rounded-lg bg-[var(--surface-2)] text-sm"
                >
                  -
                </button>
                <input
                  type="number"
                  inputMode="numeric"
                  value={pomodoroDraft}
                  onChange={(e) => setPomodoroDraft(e.target.value.replace(/[^\d]/g, '').slice(0, 3))}
                  onBlur={commitPomodoro}
                  className="ht-input !w-14 !text-center !py-1"
                  min={5}
                  max={120}
                  step={1}
                />
                <button
                  type="button"
                  onClick={() => stepPomodoro(5)}
                  className="w-7 h-7 rounded-lg bg-[var(--surface-2)] text-sm"
                >
                  +
                </button>
                <span className="text-xs text-[var(--muted)]">分钟</span>
              </div>
            )}
          </div>

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-4 py-2.5 rounded-xl bg-[var(--surface)] hover:bg-[var(--surface-2)] transition-colors"
            >
              取消
            </button>
            <button
              type="submit"
              className="flex-1 px-4 py-2.5 rounded-xl bg-indigo-500 text-white font-medium hover:bg-indigo-600 transition-colors"
            >
              {habit ? '保存' : '创建'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
