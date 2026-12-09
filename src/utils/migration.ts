// App ⇄ 微信小程序 数据迁移 & 实体规范化
//
// 两个产品的字段高度相似，但有三处不能直接混用：
// 1. 打卡 ID：小程序是 `${habitId}__${date}__序号`，App 云端 id 是 UUID。
// 2. 实体 ID：小程序 ID 不一定是 UUID，直接写进 Supabase 的 UUID 列会失败。
// 3. 字段名：倒数日的 skipHolidays ↔ excludeHolidays；目标多了 mode/events。
//
// 因此导入时统一做「稳定 UUID 映射 + 引用重映射 + 打卡按天/序号去重」，
// 导出时再转回小程序能直接读取的格式。重复导入同一份文件不会产生重复数据。

import type {
  AppLanguage,
  AppSettings,
  AppState,
  Checkin,
  ColorTheme,
  Countdown,
  Goal,
  GoalEvent,
  GoalMode,
  Habit,
  HabitReminder,
  PomodoroRecord,
  ThemeMode,
  TimeOfDay,
  WeekStartDay,
} from '../types';
import { translate } from '../i18n';
import { normalizeHabitColor } from './colors';
import { generateId } from './date';
import { normalizeGoalCategory, toLegacyGoalCategory } from './goals';
import { normalizeWeekdays } from './habitSchedule';

export const STATE_VERSION = 1;
export const EXPORT_FORMAT = 'habit-tracker-backup';
export const EXPORT_VERSION = 1;
export const AUTO_BACKUP_KEY = 'habit-auto-backup';

export type EntityKind = 'habit' | 'checkin' | 'pomodoro' | 'goal' | 'countdown';

export interface BackupEnvelope {
  format: typeof EXPORT_FORMAT;
  version: number;
  source: 'app' | 'weapp';
  exportedAt: string;
  state: AppState;
}

export interface ParsedBackup {
  state: AppState;
  source: 'app' | 'weapp' | 'unknown';
  exportedAt?: string;
}

export interface ImportSummary {
  mode: 'merge' | 'replace';
  habits: number;
  goals: number;
  countdowns: number;
  checkinsAdded: number;
  pomodoro: number;
  skippedCheckins: number;
}

export interface ImportResult {
  state: AppState;
  summary: ImportSummary;
}

type Dict = Record<string, unknown>;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GOAL_MODES: GoalMode[] = ['build', 'quit-streak', 'quit-quota'];

function isObj(v: unknown): v is Dict {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function clone<T>(v: T): T {
  if (typeof structuredClone === 'function') return structuredClone(v);
  return JSON.parse(JSON.stringify(v)) as T;
}

function str(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}

function num(v: unknown, fallback: number): number {
  if (v === '' || v === null || v === undefined) return fallback;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function bool(v: unknown): boolean {
  return v === true;
}

function localDate(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function isUuid(v: string): boolean {
  return UUID_RE.test(v);
}

// FNV-1a 32-bit，四个种子拼成 128-bit；用于把小程序 ID 稳定映射成 UUID。
function fnv1a(input: string, seed: number): number {
  let h = seed >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** 非 UUID 的 ID → 稳定的 UUID（同一输入永远得到同一结果） */
export function stableUuid(input: string): string {
  const s = String(input || '');
  if (isUuid(s)) return s.toLowerCase();
  const hex = [
    fnv1a(s, 0x811c9dc5),
    fnv1a(`${s}#1`, 0x01000193),
    fnv1a(`${s}#2`, 0x9e3779b9),
    fnv1a(`${s}#3`, 0x85ebca6b),
  ]
    .map((n) => n.toString(16).padStart(8, '0'))
    .join('');
  // 版本位 4、变体位 8，保证是合法 UUID
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/**
 * 统一 UUID 规整层：
 * - 合法 UUID → 小写返回；
 * - 非空字符串 → 带实体前缀稳定映射成 UUID（不同实体类型不撞车）；
 * - 空字符串 → 结合 fallbackSeed 生成稳定 UUID，无 seed 时生成随机 UUID（绝不全部撞到 stableUuid('')）。
 */
export function ensureUuid(kind: EntityKind, rawId?: string | null, fallbackSeed?: string): string {
  const trimmed = typeof rawId === 'string' ? rawId.trim() : '';
  if (trimmed) {
    return isUuid(trimmed) ? trimmed.toLowerCase() : stableUuid(`${kind}:${trimmed}`);
  }
  if (fallbackSeed && fallbackSeed.trim()) {
    return stableUuid(`${kind}:fallback:${fallbackSeed.trim()}`);
  }
  return generateId();
}

/** 按 id 去重（同 id 保留较新 updatedAt 或后者），防批量 upsert 触发 PostgreSQL 21000 */
export function dedupeById<T extends { id: string; updatedAt?: string }>(items: T[]): T[] {
  const map = new Map<string, T>();
  for (const item of items) {
    const prev = map.get(item.id);
    if (!prev) {
      map.set(item.id, item);
      continue;
    }
    const prevTs = prev.updatedAt ? Date.parse(prev.updatedAt) : 0;
    const nextTs = item.updatedAt ? Date.parse(item.updatedAt) : 0;
    if (!prevTs || nextTs >= prevTs) {
      map.set(item.id, item);
    }
  }
  return [...map.values()];
}

function normalizeReminder(v: unknown): HabitReminder | undefined {
  if (!isObj(v) || !bool(v.enabled)) return undefined;
  const time = str(v.time, '20:00');
  return { enabled: true, time: /^\d{1,2}:\d{2}$/.test(time) ? time.padStart(5, '0') : '20:00' };
}

function normalizeTimeOfDay(v: unknown): TimeOfDay | undefined {
  if (v === 'morning' || v === 'afternoon' || v === 'evening' || v === 'anytime') {
    return v;
  }
  return undefined;
}

function normalizeHabit(v: unknown, idx: number): Habit | null {
  if (!isObj(v)) return null;
  const freqRaw = isObj(v.frequency) ? v.frequency : {};
  const type = str(freqRaw.type, 'daily');
  let frequency: Habit['frequency'];
  let targetWeekdays: number[] | undefined;
  if (type === 'weekdays') {
    const days = normalizeWeekdays(v.targetWeekdays ?? freqRaw.days);
    frequency = { type: 'weekdays', days };
    targetWeekdays = days;
  } else if (type === 'weekly') {
    frequency = { type: 'weekly', count: Math.max(1, num(freqRaw.count, 1)) };
  } else if (type === 'monthly') {
    frequency = { type: 'monthly', count: Math.max(1, num(freqRaw.count, 1)) };
  } else {
    const count = typeof freqRaw.count === 'number' ? Math.max(1, num(freqRaw.count, 1)) : undefined;
    frequency = count ? { type: 'daily', count } : { type: 'daily' };
  }

  const rawId = str(v.id).trim();
  const name = str(v.name).trim();
  if (!rawId && !name) return null;
  const createdAt = str(v.createdAt, new Date().toISOString());
  const id = rawId || ensureUuid('habit', '', `${idx}:${name}:${createdAt}`);

  const dailyGoalRaw = v.dailyGoal;
  const dailyGoal = dailyGoalRaw === undefined || dailyGoalRaw === null
    ? (frequency.type === 'daily' ? frequency.count : undefined)
    : Math.max(1, num(dailyGoalRaw, 1));

  // 小程序只有一个 excludeHolidays，且它的 isHoliday() 已含周末；
  // App 拆成两个字段，导入时必须把周末补上，否则连续天数会在周末断掉。
  const excludeHolidays = v.excludeHolidays !== undefined ? bool(v.excludeHolidays) : undefined;
  const excludeWeekends = v.excludeWeekends !== undefined
    ? bool(v.excludeWeekends)
    : (excludeHolidays === true ? true : undefined);

  const sortOrder = typeof v.sortOrder === 'number' && Number.isFinite(v.sortOrder)
    ? v.sortOrder
    : undefined;
  const timeOfDay = normalizeTimeOfDay(v.timeOfDay);

  return {
    id,
    name: name || translate('common.unnamedHabit'),
    emoji: str(v.emoji, '✅'),
    ...(str(v.iconImage) ? { iconImage: str(v.iconImage) } : {}),
    color: normalizeHabitColor(v.color),
    frequency,
    ...(targetWeekdays ? { targetWeekdays } : {}),
    ...(timeOfDay ? { timeOfDay } : {}),
    createdAt,
    ...(str(v.updatedAt) ? { updatedAt: str(v.updatedAt) } : {}),
    ...(sortOrder !== undefined ? { sortOrder } : {}),
    archived: bool(v.archived),
    ...(v.usePomodoro !== undefined ? { usePomodoro: bool(v.usePomodoro) } : {}),
    ...(v.pomodoroMinutes !== undefined ? { pomodoroMinutes: Math.max(1, num(v.pomodoroMinutes, 25)) } : {}),
    ...(v.breakMinutes !== undefined ? { breakMinutes: Math.max(1, num(v.breakMinutes, 5)) } : {}),
    ...(dailyGoal !== undefined ? { dailyGoal } : {}),
    ...(str(v.unit) ? { unit: str(v.unit) } : {}),
    ...(v.amountPerCheckin !== undefined ? { amountPerCheckin: Math.max(1, num(v.amountPerCheckin, 1)) } : {}),
    ...(normalizeReminder(v.reminder) ? { reminder: normalizeReminder(v.reminder) } : {}),
    ...(excludeHolidays !== undefined ? { excludeHolidays } : {}),
    ...(excludeWeekends !== undefined ? { excludeWeekends } : {}),
    ...(str(v.legacyId) ? { legacyId: str(v.legacyId) } : {}),
  };
}

function normalizeGoalEvent(v: unknown, idx: number): GoalEvent | null {
  if (!isObj(v)) return null;
  const date = str(v.date);
  if (!date) return null;
  const rawDelta = v.delta !== undefined && v.delta !== null ? num(v.delta, Number.NaN) : Number.NaN;
  const delta = Number.isFinite(rawDelta) && rawDelta > 0 ? rawDelta : undefined;
  return {
    id: str(v.id).trim() || stableUuid(`goal-event:${idx}:${date}:${delta ?? ''}:${str(v.note)}`),
    date,
    ...(delta !== undefined ? { delta } : {}),
    ...(str(v.note) ? { note: str(v.note) } : {}),
  };
}

function normalizeGoal(v: unknown, idx: number): Goal | null {
  if (!isObj(v)) return null;
  const rawId = str(v.id).trim();
  const name = str(v.name).trim();
  if (!rawId && !name) return null;
  const createdAt = str(v.createdAt, new Date().toISOString());
  const id = rawId || ensureUuid('goal', '', `${idx}:${name}:${createdAt}`);
  const modeRaw = str(v.mode, 'build') as GoalMode;
  const mode = GOAL_MODES.includes(modeRaw) ? modeRaw : 'build';
  // 统一把旧版中文分类与英文分类无损映射为稳定英文键（study/health/.../other）
  const category = normalizeGoalCategory(v.category);
  const statusRaw = str(v.status, 'active');
  const status = statusRaw === 'completed' || statusRaw === 'abandoned' ? statusRaw : 'active';
  const outcomeRaw = str(v.outcome);
  // P0 修复：限额戒除模式允许 targetValue === 0（零容忍），绝不再被 Math.max(1, ...) 偷改为 1
  const minTarget = mode === 'quit-quota' ? 0 : 1;
  const defaultTarget = mode === 'quit-quota' ? 0 : 1;
  return {
    id,
    name: name || translate('common.unnamedGoal'),
    emoji: str(v.emoji, '🎯'),
    ...(str(v.iconImage) ? { iconImage: str(v.iconImage) } : {}),
    category,
    targetValue: Math.max(minTarget, num(v.targetValue, defaultTarget)),
    currentValue: Math.max(0, num(v.currentValue, 0)),
    unit: str(v.unit, mode === 'quit-streak' ? translate('common.days') : mode === 'quit-quota' ? translate('common.times') : ''),
    startDate: str(v.startDate, localDate()),
    ...(str(v.endDate) ? { endDate: str(v.endDate) } : {}),
    status,
    createdAt,
    ...(str(v.updatedAt) ? { updatedAt: str(v.updatedAt) } : {}),
    ...(str(v.completedAt) ? { completedAt: str(v.completedAt) } : {}),
    ...(v.remindEnabled !== undefined ? { remindEnabled: bool(v.remindEnabled) } : {}),
    mode,
    events: Array.isArray(v.events)
      ? v.events.map((ev, i) => normalizeGoalEvent(ev, i)).filter((x): x is GoalEvent => !!x)
      : [],
    ...(outcomeRaw === 'met' || outcomeRaw === 'exceeded' ? { outcome: outcomeRaw } : {}),
    ...(str(v.legacyId) ? { legacyId: str(v.legacyId) } : {}),
  };
}

function normalizeCountdown(v: unknown, idx: number): Countdown | null {
  if (!isObj(v)) return null;
  const rawId = str(v.id).trim();
  const name = str(v.name).trim();
  const targetDate = str(v.targetDate).trim();
  if ((!rawId && !name) || !targetDate) return null;
  const createdAt = str(v.createdAt, new Date().toISOString());
  const id = rawId || ensureUuid('countdown', '', `${idx}:${name}:${targetDate}:${createdAt}`);
  const repeatRaw = str(v.repeat, 'none');
  const repeat = repeatRaw === 'weekly' || repeatRaw === 'monthly' || repeatRaw === 'yearly' ? repeatRaw : 'none';
  const calRaw = str(v.calendarType, 'solar');
  const skipHolidays = v.skipHolidays !== undefined ? bool(v.skipHolidays) : bool(v.excludeHolidays);
  return {
    id,
    name: name || translate('common.unnamedCountdown'),
    color: str(v.color, '#FF8C5A'),
    targetDate,
    calendarType: calRaw === 'lunar' ? 'lunar' : 'solar',
    repeat,
    ...(str(v.note) ? { note: str(v.note) } : {}),
    ...(str(v.image) ? { image: str(v.image) } : {}),
    ...(str(v.borderColor) ? { borderColor: str(v.borderColor) } : {}),
    ...(v.pinned !== undefined ? { pinned: bool(v.pinned) } : {}),
    ...(v.remindEnabled !== undefined ? { remindEnabled: bool(v.remindEnabled) } : {}),
    // App 的倒数日代码只读 skipHolidays；从旧备份只带 excludeHolidays 时必须补齐
    skipHolidays,
    ...(v.skipWeekends !== undefined ? { skipWeekends: bool(v.skipWeekends) } : {}),
    excludeHolidays: skipHolidays,
    createdAt,
    ...(str(v.updatedAt) ? { updatedAt: str(v.updatedAt) } : {}),
    ...(str(v.legacyId) ? { legacyId: str(v.legacyId) } : {}),
  };
}

function normalizeCheckin(v: unknown, idx: number): Checkin | null {
  if (!isObj(v)) return null;
  const habitId = str(v.habitId).trim();
  const date = str(v.date).trim();
  if (!habitId || !date) return null;
  const rawId = str(v.id).trim();
  return {
    id: rawId || ensureUuid('checkin', '', `${habitId}:${date}:${idx}`),
    habitId,
    date,
    ...(str(v.note) ? { note: str(v.note) } : {}),
    ...(v.skipped === true ? { skipped: true } : {}),
    ...(str(v.updatedAt) ? { updatedAt: str(v.updatedAt) } : {}),
  };
}

function normalizePomodoro(v: unknown, idx: number): PomodoroRecord | null {
  if (!isObj(v)) return null;
  const date = str(v.date).trim();
  if (!date) return null;
  const minutes = Math.max(1, num(v.minutes, 1));
  const habitId = str(v.habitId).trim();
  const rawId = str(v.id).trim();
  const modeRaw = str(v.mode);
  const mode = modeRaw === 'stopwatch' || modeRaw === 'pomodoro' ? modeRaw : undefined;
  return {
    id: rawId || ensureUuid('pomodoro', '', `${idx}:${date}:${minutes}:${habitId}`),
    date,
    minutes,
    ...(habitId ? { habitId } : {}),
    ...(mode ? { mode } : {}),
    ...(str(v.note) ? { note: str(v.note) } : {}),
    ...(str(v.legacyId) ? { legacyId: str(v.legacyId) } : {}),
    ...(str(v.updatedAt) ? { updatedAt: str(v.updatedAt) } : {}),
  };
}

function normalizeSettings(raw: unknown): AppSettings {
  const s = isObj(raw) ? raw : {};
  const themeRaw = str(s.theme);
  const theme: ThemeMode | undefined =
    themeRaw === 'system' || themeRaw === 'light' || themeRaw === 'dark' ? themeRaw : undefined;
  const colorRaw = str(s.colorTheme);
  const colorTheme: ColorTheme | undefined =
    colorRaw === 'cream' || colorRaw === 'sage' || colorRaw === 'apricot' || colorRaw === 'mist'
      ? colorRaw
      : undefined;
  const weekRaw = str(s.weekStartsOn);
  const weekStartsOn: WeekStartDay | undefined =
    weekRaw === 'monday' || weekRaw === 'sunday' ? weekRaw : undefined;
  const langRaw = str(s.language);
  const language: AppLanguage | undefined =
    langRaw === 'zh-CN' || langRaw === 'en' ? langRaw : undefined;

  return {
    ...(s.keepScreenOn !== undefined ? { keepScreenOn: bool(s.keepScreenOn) } : {}),
    ...(theme ? { theme } : {}),
    ...(colorTheme ? { colorTheme } : {}),
    ...(s.soundEnabled !== undefined ? { soundEnabled: bool(s.soundEnabled) } : {}),
    ...(s.hapticEnabled !== undefined ? { hapticEnabled: bool(s.hapticEnabled) } : {}),
    ...(weekStartsOn ? { weekStartsOn } : {}),
    ...(language ? { language } : {}),
    ...(s.todayGroupByTime !== undefined ? { todayGroupByTime: bool(s.todayGroupByTime) } : {}),
    ...(str(s.updatedAt) ? { updatedAt: str(s.updatedAt) } : {}),
  };
}

function normalizeIdList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const set = new Set<string>();
  for (const item of raw) {
    if (typeof item === 'string' && item.trim()) {
      set.add(item.trim());
    }
  }
  return [...set];
}

/** 把任意来源（App / 小程序 / 旧备份）的状态补全成 App 可用的 AppState */
export function normalizeAppState(raw: unknown): AppState {
  const src = isObj(raw) ? raw : {};
  return {
    version: STATE_VERSION,
    settings: normalizeSettings(src.settings),
    habits: Array.isArray(src.habits)
      ? dedupeById(src.habits.map((x, i) => normalizeHabit(x, i)).filter((x): x is Habit => !!x))
      : [],
    checkins: Array.isArray(src.checkins)
      ? dedupeById(src.checkins.map((x, i) => normalizeCheckin(x, i)).filter((x): x is Checkin => !!x))
      : [],
    activePomodoro: isObj(src.activePomodoro) ? (clone(src.activePomodoro) as unknown as AppState['activePomodoro']) : null,
    pomodoroRecords: Array.isArray(src.pomodoroRecords)
      ? dedupeById(src.pomodoroRecords.map((x, i) => normalizePomodoro(x, i)).filter((x): x is PomodoroRecord => !!x))
      : [],
    goals: Array.isArray(src.goals)
      ? dedupeById(src.goals.map((x, i) => normalizeGoal(x, i)).filter((x): x is Goal => !!x))
      : [],
    countdowns: Array.isArray(src.countdowns)
      ? dedupeById(src.countdowns.map((x, i) => normalizeCountdown(x, i)).filter((x): x is Countdown => !!x))
      : [],
    deletedHabitIds: normalizeIdList(src.deletedHabitIds),
    deletedCheckinIds: normalizeIdList(src.deletedCheckinIds),
    deletedGoalIds: normalizeIdList(src.deletedGoalIds),
    deletedCountdownIds: normalizeIdList(src.deletedCountdownIds),
  };
}

/** 解析备份文本：支持 App 信封、小程序裸 AppState、小程序自动备份 { savedAt, state } */
export function parseBackup(text: string): ParsedBackup {
  let obj: unknown;
  try {
    obj = JSON.parse(text);
  } catch {
    throw new Error(translate('migration.invalidJson'));
  }
  if (!isObj(obj)) throw new Error(translate('migration.badFormat'));

  const raw = obj;
  const stateCandidate = isObj(raw.state) ? raw.state : raw;
  const hasKnownArray =
    Array.isArray((stateCandidate as Dict).habits) ||
    Array.isArray((stateCandidate as Dict).checkins) ||
    Array.isArray((stateCandidate as Dict).goals) ||
    Array.isArray((stateCandidate as Dict).countdowns);

  if (!hasKnownArray) {
    throw new Error(translate('migration.noData'));
  }

  const sourceRaw = str(raw.source);
  const source: ParsedBackup['source'] =
    sourceRaw === 'app' || sourceRaw === 'weapp'
      ? sourceRaw
      : str(raw.format) === EXPORT_FORMAT
        ? 'app'
        : 'unknown';

  return {
    state: normalizeAppState(stateCandidate),
    source,
    ...(str(raw.exportedAt) ? { exportedAt: str(raw.exportedAt) } : {}),
  };
}

function groupCheckins(checkins: Checkin[]): Map<string, Checkin[]> {
  const map = new Map<string, Checkin[]>();
  for (const c of checkins) {
    const key = `${c.habitId}__${c.date}`;
    const arr = map.get(key) || [];
    arr.push(c);
    map.set(key, arr);
  }
  for (const arr of map.values()) {
    arr.sort((a, b) => (a.id || '').localeCompare(b.id || ''));
  }
  return map;
}

/** 导出成小程序可直接读取的形状 */
export function buildExportState(state: AppState): AppState {
  const out = clone(normalizeAppState(state));

  // 从小程序迁来的数据带着 original id；导出时换回去，小程序才能认出是同一个习惯，
  // 否则每来回导一次就多一份副本。
  const habitExportId = new Map(out.habits.map((h) => [h.id, h.legacyId || h.id]));
  const goalExportId = new Map(out.goals.map((g) => [g.id, g.legacyId || g.id]));
  const countdownExportId = new Map(out.countdowns.map((c) => [c.id, c.legacyId || c.id]));
  out.habits = out.habits.map((h) => ({ ...h, id: habitExportId.get(h.id) || h.id }));
  out.goals = out.goals.map((g) => ({ ...g, id: goalExportId.get(g.id) || g.id }));
  out.countdowns = out.countdowns.map((c) => ({ ...c, id: countdownExportId.get(c.id) || c.id }));
  out.checkins = out.checkins.map((c) => ({
    ...c,
    habitId: habitExportId.get(c.habitId) || c.habitId,
  }));
  out.pomodoroRecords = out.pomodoroRecords.map((r) => ({
    ...r,
    id: r.legacyId || r.id,
    ...(r.habitId
      ? { habitId: habitExportId.get(r.habitId) || goalExportId.get(r.habitId) || r.habitId }
      : {}),
  }));
  if (out.activePomodoro?.habitId) {
    out.activePomodoro = {
      ...out.activePomodoro,
      habitId:
        habitExportId.get(out.activePomodoro.habitId) ||
        goalExportId.get(out.activePomodoro.habitId) ||
        out.activePomodoro.habitId,
    };
  }
  out.deletedHabitIds = out.deletedHabitIds.map((id) => habitExportId.get(id) || id);
  out.deletedGoalIds = (out.deletedGoalIds || []).map((id) => goalExportId.get(id) || id);
  out.deletedCountdownIds = (out.deletedCountdownIds || []).map((id) => countdownExportId.get(id) || id);

  // 小程序：daily 的 count 等价于 App 的 dailyGoal；两边都写，互相都认。
  // 小程序只认一个 excludeHolidays，App 的 skipWeekends 也并进去（它的 isHoliday 含周末）。
  out.habits = out.habits.map((h) => {
    const merged = {
      ...h,
      ...(h.excludeHolidays || h.excludeWeekends ? { excludeHolidays: true } : {}),
    };
    if (h.frequency.type === 'daily' && h.dailyGoal && h.dailyGoal > 1) {
      return { ...merged, frequency: { ...h.frequency, count: h.dailyGoal } };
    }
    return merged;
  });

  // 倒数日：小程序只认 excludeHolidays；App 的 skipHolidays 同步过去
  out.countdowns = out.countdowns.map((c) => ({
    ...c,
    excludeHolidays: !!(c.skipHolidays ?? c.excludeHolidays),
  }));

  // 目标：补齐小程序 normalizeState 需要的字段，并把英文分类键映射回小程序识别的中文分类
  out.goals = out.goals.map((g) => ({
    ...g,
    category: toLegacyGoalCategory(g.category),
    mode: g.mode || 'build',
    events: g.events || [],
  }));

  // 打卡：App 的 UUID → 小程序确定性 ID（habitId__date__序号）
  const groups = groupCheckins(out.checkins);
  const checkins: Checkin[] = [];
  for (const [key, arr] of groups) {
    const sep = key.lastIndexOf('__');
    const habitId = key.slice(0, sep);
    const date = key.slice(sep + 2);
    arr.forEach((c, i) => checkins.push({ ...c, id: `${habitId}__${date}__${i + 1}` }));
  }
  out.checkins = checkins;

  out.version = STATE_VERSION;
  return out;
}

export function serializeBackup(state: AppState, source: 'app' | 'weapp' = 'app'): string {
  const envelope: BackupEnvelope = {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    source,
    exportedAt: new Date().toISOString(),
    state: buildExportState(state),
  };
  return JSON.stringify(envelope, null, 2);
}

/**
 * 导入。merge：同 ID 以导入文件为准，打卡按 habitId+日期+序号取并集；
 * replace：完全替换本地数据（activePomodoro 保留当前正在跑的计时器）。
 */
export function importBackup(
  parsed: ParsedBackup,
  current: AppState,
  mode: 'merge' | 'replace',
): ImportResult {
  const incoming = normalizeAppState(parsed.state);
  const cur = normalizeAppState(current);
  const nowIso = new Date().toISOString();

  const habitMap = new Map<string, string>();
  const goalMap = new Map<string, string>();
  const countdownMap = new Map<string, string>();
  incoming.habits.forEach((h, i) => habitMap.set(h.id, ensureUuid('habit', h.id, `${i}:${h.name}`)));
  incoming.goals.forEach((g, i) => goalMap.set(g.id, ensureUuid('goal', g.id, `${i}:${g.name}`)));
  incoming.countdowns.forEach((c, i) => countdownMap.set(c.id, ensureUuid('countdown', c.id, `${i}:${c.name}:${c.targetDate}`)));

  const habits: Habit[] = dedupeById(incoming.habits.map((h, i) => {
    const mapped = habitMap.get(h.id) || ensureUuid('habit', h.id, `${i}:${h.name}`);
    return {
      ...h,
      id: mapped,
      updatedAt: h.updatedAt || nowIso,
      ...(h.legacyId ? {} : mapped !== h.id ? { legacyId: h.id } : {}),
    };
  }));
  const goals: Goal[] = dedupeById(incoming.goals.map((g, i) => {
    const mapped = goalMap.get(g.id) || ensureUuid('goal', g.id, `${i}:${g.name}`);
    return {
      ...g,
      id: mapped,
      updatedAt: g.updatedAt || nowIso,
      ...(g.legacyId ? {} : mapped !== g.id ? { legacyId: g.id } : {}),
    };
  }));
  const countdowns: Countdown[] = dedupeById(incoming.countdowns.map((c, i) => {
    const mapped = countdownMap.get(c.id) || ensureUuid('countdown', c.id, `${i}:${c.name}`);
    return {
      ...c,
      id: mapped,
      updatedAt: c.updatedAt || nowIso,
      ...(c.legacyId ? {} : mapped !== c.id ? { legacyId: c.id } : {}),
    };
  }));

  const incomingDeletedHabits = incoming.deletedHabitIds
    .filter(Boolean)
    .map((id) => ensureUuid('habit', id));
  const incomingDeletedCheckins = incoming.deletedCheckinIds
    .filter(Boolean)
    .map((id) => ensureUuid('checkin', id));
  const incomingDeletedGoals = (incoming.deletedGoalIds || [])
    .filter(Boolean)
    .map((id) => ensureUuid('goal', id));
  const incomingDeletedCountdowns = (incoming.deletedCountdownIds || [])
    .filter(Boolean)
    .map((id) => ensureUuid('countdown', id));

  const importedHabitIds = new Set(habits.map((h) => h.id));
  const importedGoalIds = new Set(goals.map((g) => g.id));
  const importedCountdownIds = new Set(countdowns.map((c) => c.id));

  // 打卡：按 habitId + 日期归组，序号用于去重；找不到习惯的打卡跳过（replace 模式绝不回退匹配将被覆盖的 cur.habits）
  const resolvedIncoming: Checkin[] = [];
  let skippedCheckins = 0;
  for (const c of incoming.checkins) {
    const mappedHabitId = habitMap.get(c.habitId)
      || (mode === 'merge' ? cur.habits.find((h) => h.id === c.habitId || h.legacyId === c.habitId)?.id : undefined);
    if (!mappedHabitId) {
      skippedCheckins++;
      continue;
    }
    resolvedIncoming.push({ ...c, habitId: mappedHabitId });
  }

  const curGroups = mode === 'merge' ? groupCheckins(cur.checkins) : new Map<string, Checkin[]>();
  const incomingGroups = groupCheckins(resolvedIncoming);
  const supersededCheckinIds = new Set<string>();
  const notePatches = new Map<string, string>();
  let checkinsAdded = 0;
  const addedCheckins: Checkin[] = [];

  for (const [key, arr] of incomingGroups) {
    const sep = key.lastIndexOf('__');
    const habitId = key.slice(0, sep);
    const date = key.slice(sep + 2);
    const incomingReal = arr.filter((c) => !c.skipped);
    const incomingSkipped = arr.filter((c) => c.skipped);

    if (mode === 'replace') {
      if (incomingReal.length > 0) {
        incomingReal.forEach((src, i) => {
          addedCheckins.push({
            id: stableUuid(`checkin:${habitId}:${date}:${i + 1}`),
            habitId,
            date,
            ...(src.note ? { note: src.note } : {}),
            updatedAt: src.updatedAt || nowIso,
          });
          checkinsAdded++;
        });
      } else if (incomingSkipped.length > 0) {
        const src = incomingSkipped.find((c) => c.note?.trim()) || incomingSkipped[0];
        addedCheckins.push({
          id: stableUuid(`checkin:${habitId}:${date}:1`),
          habitId,
          date,
          skipped: true,
          ...(src.note ? { note: src.note } : {}),
          updatedAt: src.updatedAt || nowIso,
        });
        checkinsAdded++;
      }
      continue;
    }

    // merge 模式：严格保证同日真实打卡与请假互斥，且合并缺失笔记
    const curArr = curGroups.get(key) || [];
    const curReal = curArr.filter((c) => !c.skipped);
    const curSkipped = curArr.filter((c) => c.skipped);

    if (incomingReal.length > 0) {
      // 真实打卡覆盖本机同日请假记录，并把旧请假 ID 记入墓碑防止云端复活
      for (const s of curSkipped) supersededCheckinIds.add(s.id);

      const curHasNote = curReal.some((c) => Boolean(c.note?.trim()));
      const incomingNote = [...incomingReal].reverse().find((c) => c.note?.trim())?.note?.trim();
      if (curReal.length > 0 && !curHasNote && incomingNote) {
        const target = curReal[curReal.length - 1];
        notePatches.set(target.id, incomingNote);
      }

      const existing = curReal.length;
      const desired = Math.max(existing, incomingReal.length);
      for (let i = existing; i < desired; i++) {
        const src = incomingReal[i];
        const useNote = src?.note?.trim()
          ? src.note.trim()
          : (existing === 0 && i === desired - 1 && incomingNote ? incomingNote : undefined);
        addedCheckins.push({
          id: stableUuid(`checkin:${habitId}:${date}:${i + 1}`),
          habitId,
          date,
          ...(useNote ? { note: useNote } : {}),
          updatedAt: src?.updatedAt || nowIso,
        });
        checkinsAdded++;
      }
    } else if (incomingSkipped.length > 0) {
      // 若本机当天已有真实打卡，保持真实打卡优先，不写入冲突的请假记录
      if (curReal.length > 0) continue;
      const src = incomingSkipped.find((c) => c.note?.trim()) || incomingSkipped[0];
      if (curSkipped.length > 0) {
        const curHasNote = curSkipped.some((c) => Boolean(c.note?.trim()));
        if (!curHasNote && src.note?.trim()) {
          notePatches.set(curSkipped[0].id, src.note.trim());
        }
      } else {
        addedCheckins.push({
          id: stableUuid(`checkin:${habitId}:${date}:1`),
          habitId,
          date,
          skipped: true,
          ...(src.note ? { note: src.note } : {}),
          updatedAt: src.updatedAt || nowIso,
        });
        checkinsAdded++;
      }
    }
  }

  const baseCurCheckins =
    mode === 'replace'
      ? []
      : cur.checkins
          .filter((c) => !supersededCheckinIds.has(c.id))
          .map((c) => {
            const patchedNote = notePatches.get(c.id);
            return patchedNote ? { ...c, note: patchedNote, updatedAt: nowIso } : c;
          });

  const checkins = dedupeById(
    mode === 'replace'
      ? addedCheckins
      : [...baseCurCheckins, ...addedCheckins],
  );

  const validHabitIds = new Set([
    ...(mode === 'merge' ? cur.habits.map((h) => h.id) : []),
    ...habits.map((h) => h.id),
  ]);
  const validGoalIds = new Set([
    ...(mode === 'merge' ? cur.goals.map((g) => g.id) : []),
    ...goals.map((g) => g.id),
  ]);
  const mappedRecords: PomodoroRecord[] = dedupeById(
    incoming.pomodoroRecords
      .map((r, i) => {
        const mappedHabitId = r.habitId
          ? (habitMap.get(r.habitId)
            || goalMap.get(r.habitId)
            || (mode === 'merge'
              ? cur.habits.find((h) => h.id === r.habitId || h.legacyId === r.habitId)?.id
                || cur.goals.find((g) => g.id === r.habitId || g.legacyId === r.habitId)?.id
              : undefined))
          : undefined;
        const mappedId = ensureUuid('pomodoro', r.id, `${i}:${r.date}:${r.minutes}`);
        return {
          ...r,
          id: mappedId,
          updatedAt: r.updatedAt || nowIso,
          ...(r.legacyId ? {} : mappedId !== r.id ? { legacyId: r.id } : {}),
          ...(mappedHabitId ? { habitId: mappedHabitId } : {}),
        };
      })
      .filter((r) => !r.habitId || validHabitIds.has(r.habitId) || validGoalIds.has(r.habitId)),
  );

  let mergedHabits: Habit[];
  let mergedGoals: Goal[];
  let mergedCountdowns: Countdown[];
  let mergedRecords: PomodoroRecord[];
  let deletedHabitIds: string[];
  let deletedCheckinIds: string[];
  let deletedGoalIds: string[];
  let deletedCountdownIds: string[];

  if (mode === 'replace') {
    mergedHabits = habits;
    mergedGoals = goals;
    mergedCountdowns = countdowns;
    mergedRecords = mappedRecords;
    deletedHabitIds = incomingDeletedHabits.filter((id) => !importedHabitIds.has(id));
    deletedCheckinIds = [...incomingDeletedCheckins];
    deletedGoalIds = incomingDeletedGoals.filter((id) => !importedGoalIds.has(id));
    deletedCountdownIds = incomingDeletedCountdowns.filter((id) => !importedCountdownIds.has(id));
  } else {
    const habitById = new Map(cur.habits.map((h) => [h.id, h]));
    for (const h of habits) habitById.set(h.id, h);
    mergedHabits = [...habitById.values()];

    const goalById = new Map(cur.goals.map((g) => [g.id, g]));
    for (const g of goals) goalById.set(g.id, g);
    mergedGoals = [...goalById.values()];

    const countdownById = new Map(cur.countdowns.map((c) => [c.id, c]));
    for (const c of countdowns) countdownById.set(c.id, c);
    mergedCountdowns = [...countdownById.values()];

    const recordById = new Map(cur.pomodoroRecords.map((r) => [r.id, r]));
    for (const r of mappedRecords) recordById.set(r.id, r);
    mergedRecords = [...recordById.values()];

    deletedHabitIds = Array.from(new Set([
      ...cur.deletedHabitIds.map((id) => ensureUuid('habit', id)),
      ...incomingDeletedHabits,
    ])).filter((id) => !importedHabitIds.has(id));
    deletedCheckinIds = Array.from(new Set([
      ...cur.deletedCheckinIds.map((id) => ensureUuid('checkin', id)),
      ...incomingDeletedCheckins,
      ...[...supersededCheckinIds].map((id) => ensureUuid('checkin', id)),
    ]));
    deletedGoalIds = Array.from(new Set([
      ...(cur.deletedGoalIds || []).map((id) => ensureUuid('goal', id)),
      ...incomingDeletedGoals,
    ])).filter((id) => !importedGoalIds.has(id));
    deletedCountdownIds = Array.from(new Set([
      ...(cur.deletedCountdownIds || []).map((id) => ensureUuid('countdown', id)),
      ...incomingDeletedCountdowns,
    ])).filter((id) => !importedCountdownIds.has(id));
  }

  const liveCheckinIds = new Set(checkins.map((c) => c.id));
  deletedCheckinIds = deletedCheckinIds.filter((id) => !liveCheckinIds.has(id));

  const next: AppState = {
    version: STATE_VERSION,
    settings: mode === 'merge'
      ? { ...cur.settings, ...incoming.settings, updatedAt: nowIso }
      : { ...incoming.settings, updatedAt: nowIso },
    habits: mergedHabits,
    checkins,
    activePomodoro: cur.activePomodoro, // 不把另一台设备的计时器搬过来
    pomodoroRecords: mergedRecords,
    goals: mergedGoals,
    countdowns: mergedCountdowns,
    deletedHabitIds,
    deletedCheckinIds,
    deletedGoalIds,
    deletedCountdownIds,
  };

  return {
    state: next,
    summary: {
      mode,
      habits: habits.length,
      goals: goals.length,
      countdowns: countdowns.length,
      checkinsAdded,
      pomodoro: mappedRecords.length,
      skippedCheckins,
    },
  };
}

export function saveAutoBackup(state: AppState): void {
  try {
    localStorage.setItem(AUTO_BACKUP_KEY, JSON.stringify({
      savedAt: new Date().toISOString(),
      state,
    }));
  } catch {
    /* 备份失败不影响主流程 */
  }
}

export function loadAutoBackup(): { savedAt: string; state: AppState } | null {
  try {
    const raw = localStorage.getItem(AUTO_BACKUP_KEY);
    if (!raw) return null;
    const obj = JSON.parse(raw);
    if (!isObj(obj) || !isObj(obj.state)) return null;
    return { savedAt: str(obj.savedAt), state: normalizeAppState(obj.state) };
  } catch {
    return null;
  }
}
