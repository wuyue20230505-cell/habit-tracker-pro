// 目标表单组件 —— 创建/编辑共用（底层使用稳定英文 GoalCategory 键，UI 按当前语言本地化展示）

import { useState, useEffect, useRef } from 'react';
import EmojiPicker, { BUILD_EMOJIS, QUIT_EMOJIS } from './EmojiPicker';
import DatePicker from './DatePicker';
import { useI18n } from '../i18n';
import {
  BUILD_CATEGORY_KEYS,
  getCategoryColor,
  getGoalCategoryLabel,
  normalizeGoalCategory,
  QUIT_CATEGORY_KEYS,
} from '../utils/goals';
import { fileToIconDataUrl } from '../utils/imageIcon';
import { showToast } from '../utils/toast';
import {
  getExactAlarmSetting,
  isNativeApp,
  openExactAlarmSettings,
  requestNotificationPermission,
} from '../utils/notifications';
import type { CanonicalGoalCategory, Goal, GoalCategory, GoalMode } from '../types';

export interface GoalFormData {
  name: string;
  emoji: string;
  iconImage?: string;
  category: GoalCategory;
  targetValue: number;
  unit: string;
  endDate?: string;
  mode: GoalMode;
  remindEnabled?: boolean;
}

function addMonthsLocal(dateStr: string, n: number): string {
  const d = new Date(`${dateStr}T00:00:00`);
  const day = d.getDate();
  d.setMonth(d.getMonth() + n);
  if (d.getDate() < day) d.setDate(0);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function todayLocal(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

interface Props {
  open: boolean;
  initial?: Goal | null;
  onClose: () => void;
  onSubmit: (data: GoalFormData) => void;
}

export default function GoalForm({ open, initial, onClose, onSubmit }: Props) {
  const { t, lang, isEn } = useI18n();
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState('📖');
  const [iconImage, setIconImage] = useState('');
  const [category, setCategory] = useState<CanonicalGoalCategory>('study');
  const [mode, setMode] = useState<GoalMode>('build');
  const [targetValue, setTargetValue] = useState(10);
  const [targetDraft, setTargetDraft] = useState('10');
  const [unit, setUnit] = useState('');
  const [useEndDate, setUseEndDate] = useState(false);
  const [endDate, setEndDate] = useState('');
  const [remindEnabled, setRemindEnabled] = useState(false);
  const [showEndPicker, setShowEndPicker] = useState(false);
  const [iconBusy, setIconBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    if (initial) {
      setName(initial.name);
      setEmoji(initial.emoji);
      setCategory(normalizeGoalCategory(initial.category));
      setMode(initial.mode ?? 'build');
      setTargetValue(initial.targetValue);
      setTargetDraft(String(initial.targetValue));
      setUnit(initial.unit);
      setIconImage(initial.iconImage || '');
      setUseEndDate(!!initial.endDate);
      setEndDate(initial.endDate || '');
      setRemindEnabled(!!initial.remindEnabled);
    } else {
      setName('');
      setEmoji('📚');
      setIconImage('');
      setCategory('study');
      setMode('build');
      setTargetValue(10);
      setTargetDraft('10');
      setUnit('');
      setUseEndDate(false);
      setEndDate('');
      setRemindEnabled(false);
    }
  }, [open, initial]);

  if (!open) return null;

  const isQuota = mode === 'quit-quota';
  const isStreak = mode === 'quit-streak';
  const isQuit = isQuota || isStreak;
  const minTarget = isQuota ? 0 : 1;
  const modeLocked = !!initial;
  const categories = isQuit ? QUIT_CATEGORY_KEYS : BUILD_CATEGORY_KEYS;

  const allModeOptions: { key: GoalMode; title: string; sub: string; emoji: string }[] = [
    { key: 'build', title: t('goalForm.modeBuildTitle'), sub: t('goalForm.modeBuildSub'), emoji: '🌱' },
    { key: 'quit-quota', title: t('goalForm.modeQuotaTitle'), sub: t('goalForm.modeQuotaSub'), emoji: '🎯' },
    { key: 'quit-streak', title: t('goalForm.modeStreakTitle'), sub: t('goalForm.modeStreakSub'), emoji: '🔥' },
  ];
  const modeOptions = allModeOptions.filter((m) => m.key !== 'quit-streak' || initial?.mode === 'quit-streak');

  const parseTarget = () => {
    if (targetDraft.trim() === '') return Math.max(minTarget, targetValue);
    const raw = Number(targetDraft);
    return Number.isFinite(raw)
      ? Math.max(minTarget, Math.min(9999, Math.round(raw)))
      : Math.max(minTarget, targetValue);
  };

  const commitTarget = () => {
    const n = parseTarget();
    setTargetValue(n);
    setTargetDraft(String(n));
  };

  const stepTarget = (delta: number) => {
    const n = Math.max(minTarget, Math.min(9999, parseTarget() + delta));
    setTargetValue(n);
    setTargetDraft(String(n));
  };

  const pickMode = (m: GoalMode) => {
    if (modeLocked || m === mode) return;
    setMode(m);
    if (m === 'quit-streak') {
      setUnit(t('common.days'));
      const nextVal = Math.max(1, parseTarget());
      setTargetValue(nextVal);
      setTargetDraft(String(nextVal));
      if (!QUIT_CATEGORY_KEYS.includes(category)) setCategory('other');
      if (!QUIT_EMOJIS.includes(emoji)) setEmoji(QUIT_EMOJIS[0]);
    } else if (m === 'quit-quota') {
      setUnit(t('common.times'));
      setUseEndDate(true);
      setEndDate((d) => d || addMonthsLocal(todayLocal(), 3));
      if (!QUIT_CATEGORY_KEYS.includes(category)) setCategory('other');
      if (!QUIT_EMOJIS.includes(emoji)) setEmoji(QUIT_EMOJIS[0]);
    } else {
      const nextVal = Math.max(1, parseTarget());
      setTargetValue(nextVal);
      setTargetDraft(String(nextVal));
      if (!BUILD_CATEGORY_KEYS.includes(category)) setCategory('other');
      if (!BUILD_EMOJIS.includes(emoji)) setEmoji(BUILD_EMOJIS[0]);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    if (isQuota && !endDate) {
      showToast(t('goalForm.toastNeedEndDate'));
      return;
    }
    const finalTarget = parseTarget();
    setTargetValue(finalTarget);
    setTargetDraft(String(finalTarget));
    onSubmit({
      name: name.trim(),
      emoji,
      iconImage: iconImage || undefined,
      category,
      targetValue: finalTarget,
      unit: isStreak ? t('common.days') : isQuota ? t('common.times') : unit.trim(),
      endDate: (isQuota || useEndDate) && endDate ? endDate : undefined,
      mode,
      remindEnabled: !!(isQuota || useEndDate) && endDate ? remindEnabled : false,
    });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    setIconBusy(true);
    try {
      setIconImage(await fileToIconDataUrl(file));
    } catch (err: any) {
      showToast(err?.message || t('habitForm.toastIconFailed'));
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
          {initial ? t('goalForm.editTitle') : t('goalForm.newTitle')}
        </h2>
        <form onSubmit={handleSubmit} className="space-y-5">
          {/* 名称 */}
          <div>
            <label className="block text-sm font-medium text-[var(--text-2)] mb-2">{t('goalForm.nameLabel')}</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('goalForm.namePlaceholder')}
              maxLength={32}
              className="w-full ht-input"
              autoFocus
            />
          </div>

          {/* 目标类型：创建后锁定，避免同一批 events 含义漂移 */}
          <div>
            <label className="block text-sm font-medium text-[var(--text-2)] mb-2">
              {t('goalForm.modeLabel')}{' '}
              {modeLocked && <span className="text-[11px] font-normal text-[var(--muted)]">{t('goalForm.modeLocked')}</span>}
            </label>
            <div className="space-y-2">
              {modeOptions.map((m) => (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => pickMode(m.key)}
                  disabled={modeLocked && m.key !== mode}
                  className={`w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-all ${
                    mode === m.key
                      ? 'bg-indigo-500/20 border-2 border-indigo-400/60'
                      : 'bg-[var(--surface)] border-2 border-transparent'
                  } ${modeLocked && m.key !== mode ? 'opacity-40' : ''}`}
                >
                  <span className="text-xl">{m.emoji}</span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-medium text-[var(--text)]">{m.title}</span>
                    <span className="block text-[11px] text-[var(--muted)] mt-0.5">{m.sub}</span>
                  </span>
                  {mode === m.key && <span className="text-indigo-400 font-bold">✓</span>}
                </button>
              ))}
            </div>
          </div>

          {/* 预设图标：养成与戒除分别展示不同图标集 */}
          <EmojiPicker
            value={emoji}
            onChange={(e) => { setEmoji(e); setIconImage(''); }}
            variant={isQuit ? 'quit' : 'build'}
          />

          {/* 自选图标 */}
          <div>
            <label className="block text-sm font-medium text-[var(--text-2)] mb-2">{t('goalForm.customIconLabel')}</label>
            <div className="flex gap-3">
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleFileChange}
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={iconBusy}
                className="flex items-center gap-2 px-4 py-2 rounded-xl border border-[var(--border-2)] bg-[var(--surface)] hover:bg-[var(--surface-2)] text-sm"
              >
                <span>📷</span>
                <span>{iconBusy ? t('common.processing') : t('goalForm.chooseImage')}</span>
              </button>
              {iconImage && (
                <button
                  type="button"
                  onClick={() => setIconImage('')}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl border border-[var(--border-2)] bg-[var(--surface)] hover:bg-[var(--surface-2)] text-sm"
                >
                  <img src={iconImage} className="w-5 h-5 rounded object-cover border border-[var(--border-2)]" alt="" />
                  <span>{t('goalForm.clearIcon')}</span>
                </button>
              )}
            </div>
          </div>

          {/* 分类 */}
          <div>
            <label className="block text-sm font-medium text-[var(--text-2)] mb-2">{t('goalForm.categoryLabel')}</label>
            <div className={`grid gap-1.5 ${isEn ? 'grid-cols-3' : categories.length === 6 ? 'grid-cols-6' : 'grid-cols-5'}`}>
              {categories.map((c) => {
                const active = category === c;
                const catColor = getCategoryColor(c);
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCategory(c)}
                    className={`text-center py-2 px-1 rounded-xl text-xs font-medium whitespace-nowrap border transition-all truncate ${
                      active
                        ? 'text-white shadow-sm'
                        : 'border-[var(--border-2)] bg-[var(--surface)] text-[var(--text-2)] hover:bg-[var(--surface-2)]'
                    }`}
                    style={active ? { background: catColor, borderColor: catColor } : undefined}
                  >
                    {getGoalCategoryLabel(c, lang)}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 目标值 */}
          <div>
            <label className="block text-sm font-medium text-[var(--text-2)] mb-2">
              {isQuota ? t('goalForm.targetQuotaLabel') : isStreak ? t('goalForm.targetStreakLabel') : t('goalForm.targetBuildLabel')}
            </label>
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => stepTarget(-1)}
                  className="w-8 h-8 rounded-lg bg-[var(--surface)] hover:bg-[var(--surface-2)]"
                >
                  -
                </button>
                <input
                  type="text"
                  inputMode="numeric"
                  value={targetDraft}
                  onChange={(e) => setTargetDraft(e.target.value.replace(/[^\d]/g, '').slice(0, 4))}
                  onBlur={commitTarget}
                  className="ht-input !w-20 !text-center !py-1.5"
                />
                <button
                  type="button"
                  onClick={() => stepTarget(1)}
                  className="w-8 h-8 rounded-lg bg-[var(--surface)] hover:bg-[var(--surface-2)]"
                >
                  +
                </button>
                <span className="text-xs text-[var(--muted)]">
                  {isStreak ? t('common.days') : isQuota ? t('common.times') : unit.trim()}
                </span>
              </div>
            </div>
            {isQuota && <p className="text-[11px] text-[var(--muted)] mt-1.5">{t('goalForm.quotaZeroHint')}</p>}
          </div>

          {/* 单位：戒除型的单位由模式决定 */}
          {!isQuit && (
            <div>
              <label className="block text-sm font-medium text-[var(--text-2)] mb-2">{t('goalForm.unitLabel')}</label>
              <input
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder={t('goalForm.unitPlaceholder')}
                maxLength={10}
                className="w-full ht-input"
              />
            </div>
          )}

          {/* 截止日期开关 */}
          <div className="bg-[var(--surface)] rounded-xl p-4">
            <div className="flex items-center gap-3">
              <div className="flex-1">
                <span className="text-sm font-medium text-[var(--text)]">
                  {isQuota ? t('goalForm.endDateQuotaTitle') : t('goalForm.endDateBuildTitle')}
                </span>
                <p className="text-xs text-[var(--muted)] mt-0.5">
                  {useEndDate && endDate ? endDate : isQuota ? t('goalForm.endDateQuotaSub') : t('common.optional')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (isQuota) return;
                  const next = !useEndDate;
                  setUseEndDate(next);
                  if (!next) setRemindEnabled(false);
                }}
                disabled={isQuota}
                className={`relative w-12 h-7 rounded-full shrink-0 transition-colors ${
                  useEndDate || isQuota ? 'bg-indigo-500' : 'bg-gray-300 dark:bg-gray-600'
                } ${isQuota ? 'opacity-70' : ''}`}
              >
                <span
                  className={`absolute top-0.5 w-6 h-6 rounded-full bg-white shadow transition-all ${
                    useEndDate || isQuota ? 'left-5' : 'left-0.5'
                  }`}
                />
              </button>
            </div>

            {(useEndDate || isQuota) && (
              <div className="mt-3">
                <button
                  type="button"
                  onClick={() => setShowEndPicker(true)}
                  className="w-full ht-input flex items-center justify-between text-left"
                >
                  <span>{endDate || t('goalForm.chooseEndDate')}</span>
                  <span style={{ color: 'var(--muted)' }}>📅</span>
                </button>
                <DatePicker
                  open={showEndPicker}
                  title={t('goalForm.endDatePickerTitle')}
                  value={endDate}
                  min={todayLocal()}
                  onClose={() => setShowEndPicker(false)}
                  onConfirm={(v) => {
                    setEndDate(v);
                    setShowEndPicker(false);
                  }}
                />
              </div>
            )}
          </div>

          {/* 提醒 */}
          {(useEndDate || isQuota) && endDate && (
            <div className="bg-[var(--surface)] rounded-xl p-4 flex items-center gap-3">
              <div className="flex-1">
                <span className="text-sm font-medium text-[var(--text)]">{t('goalForm.remindTitle')}</span>
                <p className="text-xs text-[var(--muted)] mt-0.5">{t('goalForm.remindDesc')}</p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  const next = !remindEnabled;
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
                  setRemindEnabled(next);
                }}
                className={`relative w-12 h-7 rounded-full shrink-0 transition-colors ${
                  remindEnabled ? 'bg-indigo-500' : 'bg-[var(--surface-2)]'
                }`}
              >
                <span
                  className={`absolute top-0.5 w-6 h-6 rounded-full bg-white shadow transition-all ${
                    remindEnabled ? 'left-5' : 'left-0.5'
                  }`}
                />
              </button>
            </div>
          )}

          {/* 操作按钮 */}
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
              className="flex-1 px-4 py-2.5 rounded-xl bg-indigo-500 text-white font-medium hover:bg-indigo-600 transition-colors"
            >
              {initial ? t('common.save') : t('common.create')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
