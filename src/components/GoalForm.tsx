// 目标表单组件 —— 创建/编辑共用

import { useState, useEffect, useRef } from 'react';
import EmojiPicker, { BUILD_EMOJIS, QUIT_EMOJIS } from './EmojiPicker';
import DatePicker from './DatePicker';
import { CATEGORY_COLORS } from '../utils/goals';
import { fileToIconDataUrl } from '../utils/imageIcon';
import { showToast } from '../utils/toast';
import {
  getExactAlarmSetting,
  isNativeApp,
  openExactAlarmSettings,
  requestNotificationPermission,
} from '../utils/notifications';
import type { Goal, GoalCategory, GoalMode } from '../types';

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

// 与小程序一致：分类跟着目标类型走
const BUILD_CATEGORIES: GoalCategory[] = ['学习', '健康', '财务', '生活', '其他'];
const QUIT_CATEGORIES: GoalCategory[] = ['烟酒', '饮食', '熬夜', '手机', '消费', '其他'];

const MODE_OPTIONS: { key: GoalMode; title: string; sub: string; emoji: string }[] = [
  { key: 'build', title: '养成好习惯', sub: '完成 N 次 / 本 / 小时', emoji: '🌱' },
  { key: 'quit-quota', title: '限额戒除', sub: '一段时间内最多 N 次，可设 0 次', emoji: '🎯' },
  { key: 'quit-streak', title: '连续戒除（已下线）', sub: '连续 N 天不碰', emoji: '🔥' },
];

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
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState('📖');
  const [iconImage, setIconImage] = useState('');
  const [category, setCategory] = useState<GoalCategory>('学习');
  const [mode, setMode] = useState<GoalMode>('build');
  const [targetValue, setTargetValue] = useState(10);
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
      setCategory(initial.category);
      setMode(initial.mode ?? 'build');
      setTargetValue(initial.targetValue);
      setUnit(initial.unit);
      setIconImage(initial.iconImage || '');
      setUseEndDate(!!initial.endDate);
      setEndDate(initial.endDate || '');
      setRemindEnabled(!!initial.remindEnabled);
    } else {
      setName('');
      setEmoji('📚');
      setIconImage('');
      setCategory('学习');
      setMode('build');
      setTargetValue(10);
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
  const modeLocked = !!initial;
  const categories = isQuit ? QUIT_CATEGORIES : BUILD_CATEGORIES;
  const modeOptions = MODE_OPTIONS.filter((m) => m.key !== 'quit-streak' || initial?.mode === 'quit-streak');

  const pickMode = (m: GoalMode) => {
    if (modeLocked || m === mode) return;
    setMode(m);
    if (m === 'quit-streak') {
      setUnit('天');
      setTargetValue((v) => Math.max(1, v));
      if (!QUIT_CATEGORIES.includes(category)) setCategory('其他');
      if (!QUIT_EMOJIS.includes(emoji)) setEmoji(QUIT_EMOJIS[0]);
    } else if (m === 'quit-quota') {
      setUnit('次');
      setUseEndDate(true);
      setEndDate((d) => d || addMonthsLocal(todayLocal(), 3));
      if (!QUIT_CATEGORIES.includes(category)) setCategory('其他');
      if (!QUIT_EMOJIS.includes(emoji)) setEmoji(QUIT_EMOJIS[0]);
    } else {
      setTargetValue((v) => Math.max(1, v));
      if (!BUILD_CATEGORIES.includes(category)) setCategory('其他');
      if (!BUILD_EMOJIS.includes(emoji)) setEmoji(BUILD_EMOJIS[0]);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    if (isQuota && !endDate) {
      showToast('限额目标需要结束日期');
      return;
    }
    onSubmit({
      name: name.trim(),
      emoji,
      iconImage: iconImage || undefined,
      category,
      targetValue: Math.max(isQuota ? 0 : 1, targetValue),
      unit: isStreak ? '天' : isQuota ? '次' : unit.trim(),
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
      showToast(err?.message || '图片处理失败');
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
        <h2 className="text-xl font-bold text-[var(--text)] mb-6">{initial ? '编辑目标' : '新建目标'}</h2>
        <form onSubmit={handleSubmit} className="space-y-5">
          {/* 名称 */}
          <div>
            <label className="block text-sm font-medium text-[var(--text-2)] mb-2">名称</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例如：读完10本书"
              maxLength={16}
              className="w-full ht-input"
              autoFocus
            />
          </div>

          {/* 目标类型：创建后锁定，避免同一批 events 含义漂移 */}
          <div>
            <label className="block text-sm font-medium text-[var(--text-2)] mb-2">
              目标类型 {modeLocked && <span className="text-[11px] font-normal text-[var(--muted)]">（创建后不可改）</span>}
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
            <label className="block text-sm font-medium text-[var(--text-2)] mb-2">自选图标</label>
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
                <span>{iconBusy ? '处理中…' : '选图片'}</span>
              </button>
              {iconImage && (
                <button
                  type="button"
                  onClick={() => setIconImage('')}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl border border-[var(--border-2)] bg-[var(--surface)] hover:bg-[var(--surface-2)] text-sm"
                >
                  <img src={iconImage} className="w-5 h-5 rounded object-cover border border-[var(--border-2)]" alt="" />
                  <span>✕ 清除</span>
                </button>
              )}
            </div>
          </div>

          {/* 分类：单行展示，每个分类带清晰框线 */}
          <div>
            <label className="block text-sm font-medium text-[var(--text-2)] mb-2">分类</label>
            <div className={`grid gap-1.5 ${categories.length === 6 ? 'grid-cols-6' : 'grid-cols-5'}`}>
              {categories.map((c) => {
                const active = category === c;
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCategory(c)}
                    className={`text-center py-2 px-1 rounded-xl text-xs font-medium whitespace-nowrap border transition-all ${
                      active
                        ? 'text-white shadow-sm'
                        : 'border-[var(--border-2)] bg-[var(--surface)] text-[var(--text-2)] hover:bg-[var(--surface-2)]'
                    }`}
                    style={active ? { background: CATEGORY_COLORS[c], borderColor: CATEGORY_COLORS[c] } : undefined}
                  >
                    {c}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 目标值 */}
          <div>
            <label className="block text-sm font-medium text-[var(--text-2)] mb-2">
              {isQuota ? '周期内最多几次' : isStreak ? '连续多少天' : '目标值'}
            </label>
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTargetValue(Math.max(isQuota ? 0 : 1, targetValue - 1))}
                  className="w-8 h-8 rounded-lg bg-[var(--surface)] hover:bg-[var(--surface-2)]"
                >
                  -
                </button>
                <input
                  type="number"
                  value={targetValue}
                  onChange={(e) => setTargetValue(Math.max(isQuota ? 0 : 1, Math.min(9999, Number(e.target.value) || 0)))}
                  className="ht-input !w-20 !text-center !py-1.5"
                  min={isQuota ? 0 : 1}
                />
                <button
                  type="button"
                  onClick={() => setTargetValue(targetValue + 1)}
                  className="w-8 h-8 rounded-lg bg-[var(--surface)] hover:bg-[var(--surface-2)]"
                >
                  +
                </button>
                <span className="text-xs text-[var(--muted)]">{isStreak ? '天' : isQuota ? '次' : unit.trim()}</span>
              </div>
            </div>
            {isQuota && <p className="text-[11px] text-[var(--muted)] mt-1.5">设为 0 表示一次都不允许；到期后按已用次数结算。</p>}
          </div>

          {/* 单位：戒除型的单位由模式决定 */}
          {!isQuit && (
            <div>
              <label className="block text-sm font-medium text-[var(--text-2)] mb-2">单位</label>
              <input
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="本 / 元 / 小时 / 天"
                maxLength={4}
                className="w-full ht-input"
              />
            </div>
          )}

          {/* 截止日期开关 */}
          <div className="bg-[var(--surface)] rounded-xl p-4">
            <div className="flex items-center gap-3">
              <div className="flex-1">
                <span className="text-sm font-medium text-[var(--text)]">
                  {isQuota ? '周期结束日期（必填）' : '设置截止日期'}
                </span>
                <p className="text-xs text-[var(--muted)] mt-0.5">
                  {useEndDate && endDate ? endDate : isQuota ? '限额目标必须有终点' : '可选'}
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
                  <span>{endDate || '选择截止日期'}</span>
                  <span style={{ color: 'var(--muted)' }}>📅</span>
                </button>
                <DatePicker
                  open={showEndPicker}
                  title="截止日期"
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

          {/* 提醒：创建/编辑时直接选，不用建完再进详情页开 */}
          {(useEndDate || isQuota) && endDate && (
            <div className="bg-[var(--surface)] rounded-xl p-4 flex items-center gap-3">
              <div className="flex-1">
                <span className="text-sm font-medium text-[var(--text)]">⏰ 截止前一天提醒</span>
                <p className="text-xs text-[var(--muted)] mt-0.5">前一天 20:00 系统通知</p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  const next = !remindEnabled;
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
              取消
            </button>
            <button
              type="submit"
              className="flex-1 px-4 py-2.5 rounded-xl bg-indigo-500 text-white font-medium hover:bg-indigo-600 transition-colors"
            >
              {initial ? '保存' : '创建'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
