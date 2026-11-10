// 习惯颜色：与小程序使用同一套 hex 值。
// App 早期版本存的是 Tailwind 类名（bg-indigo-500），互导到小程序后
// 会被当成非法 CSS 背景色，所以这里统一做一次归一化。

/** 小程序 habits 表单里的 8 种颜色 */
export const HABIT_COLORS = [
  '#6366f1',
  '#10b981',
  '#f59e0b',
  '#ef4444',
  '#8b5cf6',
  '#06b6d4',
  '#ec4899',
  '#84cc16',
];

/** 旧 App 数据里的 Tailwind 类名 → hex */
const LEGACY_COLOR_MAP: Record<string, string> = {
  'bg-indigo-500': '#6366f1',
  'bg-blue-500': '#3b82f6',
  'bg-cyan-500': '#06b6d4',
  'bg-teal-500': '#14b8a6',
  'bg-emerald-500': '#10b981',
  'bg-green-500': '#22c55e',
  'bg-lime-500': '#84cc16',
  'bg-amber-500': '#f59e0b',
  'bg-orange-500': '#f97316',
  'bg-red-500': '#ef4444',
  'bg-rose-500': '#f43f5e',
  'bg-pink-500': '#ec4899',
  'bg-violet-500': '#8b5cf6',
  'bg-purple-500': '#a855f7',
  'bg-fuchsia-500': '#d946ef',
  'bg-slate-500': '#64748b',
};

/** 任意来源的习惯颜色 → 合法 hex；无法识别时回退到主题紫 */
export function normalizeHabitColor(value: unknown): string {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (LEGACY_COLOR_MAP[raw]) return LEGACY_COLOR_MAP[raw];
  if (/^#[0-9a-f]{6}$/i.test(raw)) return raw.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(raw)) {
    return `#${raw[1]}${raw[1]}${raw[2]}${raw[2]}${raw[3]}${raw[3]}`.toLowerCase();
  }
  return '#6366f1';
}
