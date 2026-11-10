// App ⇄ 微信小程序 数据迁移
//
// 两个产品的字段高度相似，但有三处不能直接混用：
// 1. 打卡 ID：小程序是 `${habitId}__${date}__序号`，App 云端 id 是 UUID。
// 2. 实体 ID：小程序 ID 不一定是 UUID，直接写进 Supabase 的 UUID 列会失败。
// 3. 字段名：倒数日的 skipHolidays ↔ excludeHolidays；目标多了 mode/events。
//
// 因此导入时统一做「稳定 UUID 映射 + 引用重映射 + 打卡按天/序号去重」，
// 导出时再转回小程序能直接读取的格式。重复导入同一份文件不会产生重复数据。

import type {
  AppState,
  Checkin,
  Countdown,
  Goal,
  GoalCategory,
  GoalEvent,
  GoalMode,
  Habit,
  HabitReminder,
  PomodoroRecord,
} from '../types';
import { normalizeHabitColor } from './colors';

export const STATE_VERSION = 1;
export const EXPORT_FORMAT = 'habit-tracker-backup';
export const EXPORT_VERSION = 1;
export const AUTO_BACKUP_KEY = 'habit-auto-backup';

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
const GOAL_CATEGORIES: GoalCategory[] = [
  '学习', '健康', '财务', '生活',
  '烟酒', '饮食', '熬夜', '手机', '消费',
  '戒除', '其他',
];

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

function normalizeReminder(v: unknown): HabitReminder | undefined {
  if (!isObj(v) || !bool(v.enabled)) return undefined;
  const time = str(v.time, '20:00');
  return { enabled: true, time: /^\d{1,2}:\d{2}$/.test(time) ? time.padStart(5, '0') : '20:00' };
}

function normalizeHabit(v: unknown): Habit | null {
  if (!isObj(v)) return null;
  const freqRaw = isObj(v.frequency) ? v.frequency : {};
  const type = str(freqRaw.type, 'daily');
  let frequency: Habit['frequency'];
  if (type === 'weekly') {
    frequency = { type: 'weekly', count: Math.max(1, num(freqRaw.count, 1)) };
  } else if (type === 'monthly') {
    frequency = { type: 'monthly', count: Math.max(1, num(freqRaw.count, 1)) };
  } else {
    const count = typeof freqRaw.count === 'number' ? Math.max(1, num(freqRaw.count, 1)) : undefined;
    frequency = count ? { type: 'daily', count } : { type: 'daily' };
  }

  const id = str(v.id);
  const name = str(v.name);
  if (!id && !name) return null;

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

  return {
    id,
    name: name || '未命名习惯',
    emoji: str(v.emoji, '✅'),
    ...(str(v.iconImage) ? { iconImage: str(v.iconImage) } : {}),
    color: normalizeHabitColor(v.color),
    frequency,
    createdAt: str(v.createdAt, new Date().toISOString()),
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

function normalizeGoalEvent(v: unknown): GoalEvent | null {
  if (!isObj(v)) return null;
  const date = str(v.date);
  if (!date) return null;
  return {
    id: str(v.id) || stableUuid(`goal-event:${date}:${str(v.note)}`),
    date,
    ...(str(v.note) ? { note: str(v.note) } : {}),
  };
}

function normalizeGoal(v: unknown): Goal | null {
  if (!isObj(v)) return null;
  const id = str(v.id);
  const name = str(v.name);
  if (!id && !name) return null;
  const modeRaw = str(v.mode, 'build') as GoalMode;
  const mode = GOAL_MODES.includes(modeRaw) ? modeRaw : 'build';
  const categoryRaw = str(v.category, '其他') as GoalCategory;
  const category = GOAL_CATEGORIES.includes(categoryRaw) ? categoryRaw : '其他';
  const statusRaw = str(v.status, 'active');
  const status = statusRaw === 'completed' || statusRaw === 'abandoned' ? statusRaw : 'active';
  const outcomeRaw = str(v.outcome);
  return {
    id,
    name: name || '未命名目标',
    emoji: str(v.emoji, '🎯'),
    ...(str(v.iconImage) ? { iconImage: str(v.iconImage) } : {}),
    category,
    targetValue: Math.max(1, num(v.targetValue, 1)),
    currentValue: Math.max(0, num(v.currentValue, 0)),
    unit: str(v.unit, mode === 'quit-streak' ? '天' : '次'),
    startDate: str(v.startDate, localDate()),
    ...(str(v.endDate) ? { endDate: str(v.endDate) } : {}),
    status,
    createdAt: str(v.createdAt, new Date().toISOString()),
    ...(str(v.completedAt) ? { completedAt: str(v.completedAt) } : {}),
    ...(v.remindEnabled !== undefined ? { remindEnabled: bool(v.remindEnabled) } : {}),
    mode,
    events: Array.isArray(v.events) ? v.events.map(normalizeGoalEvent).filter((x): x is GoalEvent => !!x) : [],
    ...(outcomeRaw === 'met' || outcomeRaw === 'exceeded' ? { outcome: outcomeRaw } : {}),
    ...(str(v.legacyId) ? { legacyId: str(v.legacyId) } : {}),
  };
}

function normalizeCountdown(v: unknown): Countdown | null {
  if (!isObj(v)) return null;
  const id = str(v.id);
  const name = str(v.name);
  const targetDate = str(v.targetDate);
  if ((!id && !name) || !targetDate) return null;
  const repeatRaw = str(v.repeat, 'none');
  const repeat = repeatRaw === 'weekly' || repeatRaw === 'monthly' || repeatRaw === 'yearly' ? repeatRaw : 'none';
  const calRaw = str(v.calendarType, 'solar');
  const skipHolidays = v.skipHolidays !== undefined ? bool(v.skipHolidays) : bool(v.excludeHolidays);
  return {
    id,
    name: name || '未命名倒数日',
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
    createdAt: str(v.createdAt, new Date().toISOString()),
    ...(str(v.legacyId) ? { legacyId: str(v.legacyId) } : {}),
  };
}

function normalizeCheckin(v: unknown): Checkin | null {
  if (!isObj(v)) return null;
  const habitId = str(v.habitId);
  const date = str(v.date);
  if (!habitId || !date) return null;
  return {
    id: str(v.id),
    habitId,
    date,
    ...(str(v.note) ? { note: str(v.note) } : {}),
  };
}

function normalizePomodoro(v: unknown): PomodoroRecord | null {
  if (!isObj(v)) return null;
  const date = str(v.date);
  if (!date) return null;
  return {
    id: str(v.id),
    date,
    minutes: Math.max(1, num(v.minutes, 1)),
    ...(str(v.habitId) ? { habitId: str(v.habitId) } : {}),
    ...(str(v.legacyId) ? { legacyId: str(v.legacyId) } : {}),
  };
}

/** 把任意来源（App / 小程序 / 旧备份）的状态补全成 App 可用的 AppState */
export function normalizeAppState(raw: unknown): AppState {
  const src = isObj(raw) ? raw : {};
  const settingsRaw = isObj(src.settings) ? src.settings : {};
  return {
    version: STATE_VERSION,
    settings: {
      ...(settingsRaw.keepScreenOn !== undefined ? { keepScreenOn: bool(settingsRaw.keepScreenOn) } : {}),
    },
    habits: Array.isArray(src.habits)
      ? src.habits.map(normalizeHabit).filter((x): x is Habit => !!x)
      : [],
    checkins: Array.isArray(src.checkins)
      ? src.checkins.map(normalizeCheckin).filter((x): x is Checkin => !!x)
      : [],
    activePomodoro: isObj(src.activePomodoro) ? (clone(src.activePomodoro) as unknown as AppState['activePomodoro']) : null,
    pomodoroRecords: Array.isArray(src.pomodoroRecords)
      ? src.pomodoroRecords.map(normalizePomodoro).filter((x): x is PomodoroRecord => !!x)
      : [],
    goals: Array.isArray(src.goals)
      ? src.goals.map(normalizeGoal).filter((x): x is Goal => !!x)
      : [],
    countdowns: Array.isArray(src.countdowns)
      ? src.countdowns.map(normalizeCountdown).filter((x): x is Countdown => !!x)
      : [],
    deletedHabitIds: Array.isArray(src.deletedHabitIds)
      ? src.deletedHabitIds.filter((x): x is string => typeof x === 'string')
      : [],
    deletedCheckinIds: Array.isArray(src.deletedCheckinIds)
      ? src.deletedCheckinIds.filter((x): x is string => typeof x === 'string')
      : [],
  };
}

/** 解析备份文本：支持 App 信封、小程序裸 AppState、小程序自动备份 { savedAt, state } */
export function parseBackup(text: string): ParsedBackup {
  let obj: unknown;
  try {
    obj = JSON.parse(text);
  } catch {
    throw new Error('文件不是有效的 JSON');
  }
  if (!isObj(obj)) throw new Error('备份内容格式不正确');

  const raw = obj;
  const stateCandidate = isObj(raw.state) ? raw.state : raw;
  const hasKnownArray =
    Array.isArray((stateCandidate as Dict).habits) ||
    Array.isArray((stateCandidate as Dict).checkins) ||
    Array.isArray((stateCandidate as Dict).goals) ||
    Array.isArray((stateCandidate as Dict).countdowns);

  if (!hasKnownArray) {
    throw new Error('备份里没有找到习惯、打卡、目标或倒数日数据');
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
    ...(r.habitId ? { habitId: habitExportId.get(r.habitId) || r.habitId } : {}),
  }));
  if (out.activePomodoro?.habitId) {
    out.activePomodoro = {
      ...out.activePomodoro,
      habitId: habitExportId.get(out.activePomodoro.habitId) || out.activePomodoro.habitId,
    };
  }
  out.deletedHabitIds = out.deletedHabitIds.map((id) => habitExportId.get(id) || id);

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

  // 目标：补齐小程序 normalizeState 需要的字段
  out.goals = out.goals.map((g) => ({
    ...g,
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

function mapId(kind: 'habit' | 'goal' | 'countdown', id: string): string {
  return isUuid(id) ? id.toLowerCase() : stableUuid(`${kind}:${id}`);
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

  const habitMap = new Map<string, string>();
  const goalMap = new Map<string, string>();
  const countdownMap = new Map<string, string>();
  for (const h of incoming.habits) habitMap.set(h.id, mapId('habit', h.id));
  for (const g of incoming.goals) goalMap.set(g.id, mapId('goal', g.id));
  for (const c of incoming.countdowns) countdownMap.set(c.id, mapId('countdown', c.id));

  const habits: Habit[] = incoming.habits.map((h) => {
    const mapped = habitMap.get(h.id) || h.id;
    return {
      ...h,
      id: mapped,
      ...(h.legacyId ? {} : mapped !== h.id ? { legacyId: h.id } : {}),
    };
  });
  const goals: Goal[] = incoming.goals.map((g) => {
    const mapped = goalMap.get(g.id) || g.id;
    return {
      ...g,
      id: mapped,
      ...(g.legacyId ? {} : mapped !== g.id ? { legacyId: g.id } : {}),
    };
  });
  const countdowns: Countdown[] = incoming.countdowns.map((c) => {
    const mapped = countdownMap.get(c.id) || c.id;
    return {
      ...c,
      id: mapped,
      ...(c.legacyId ? {} : mapped !== c.id ? { legacyId: c.id } : {}),
    };
  });

  const incomingDeleted = incoming.deletedHabitIds.map((id) => mapId('habit', id));
  const importedHabitIds = new Set(habits.map((h) => h.id));

  // 打卡：按 habitId + 日期归组，序号用于去重；找不到习惯的打卡跳过
  const resolvedIncoming: Checkin[] = [];
  let skippedCheckins = 0;
  for (const c of incoming.checkins) {
    const mappedHabitId = habitMap.get(c.habitId)
      || (cur.habits.find((h) => h.id === c.habitId)?.id);
    if (!mappedHabitId) {
      skippedCheckins++;
      continue;
    }
    resolvedIncoming.push({ ...c, habitId: mappedHabitId });
  }

  const currentCounts = new Map<string, number>();
  for (const c of cur.checkins) {
    const key = `${c.habitId}__${c.date}`;
    currentCounts.set(key, (currentCounts.get(key) || 0) + 1);
  }

  const incomingGroups = groupCheckins(resolvedIncoming);
  let checkinsAdded = 0;
  const addedCheckins: Checkin[] = [];
  for (const [key, arr] of incomingGroups) {
    const sep = key.lastIndexOf('__');
    const habitId = key.slice(0, sep);
    const date = key.slice(sep + 2);
    const existing = mode === 'merge' ? (currentCounts.get(key) || 0) : 0;
    const desired = mode === 'merge' ? Math.max(existing, arr.length) : arr.length;
    for (let i = existing; i < desired; i++) {
      const src = arr[i];
      addedCheckins.push({
        id: stableUuid(`checkin:${habitId}:${date}:${i + 1}`),
        habitId,
        date,
        ...(src?.note ? { note: src.note } : {}),
      });
      checkinsAdded++;
    }
  }

  const checkins = mode === 'replace'
    ? addedCheckins
    : [...cur.checkins, ...addedCheckins];

  const validHabitIds = new Set([
    ...cur.habits.map((h) => h.id),
    ...habits.map((h) => h.id),
  ]);
  const mappedRecords: PomodoroRecord[] = incoming.pomodoroRecords
    .map((r) => {
      const mappedHabitId = r.habitId
        ? (habitMap.get(r.habitId) || cur.habits.find((h) => h.id === r.habitId)?.id)
        : undefined;
      const mappedId = isUuid(r.id) ? r.id.toLowerCase() : stableUuid(`pomodoro:${r.id}`);
      return {
        ...r,
        id: mappedId,
        ...(r.legacyId ? {} : mappedId !== r.id ? { legacyId: r.id } : {}),
        ...(mappedHabitId ? { habitId: mappedHabitId } : {}),
      };
    })
    .filter((r) => !r.habitId || validHabitIds.has(r.habitId));

  let mergedHabits: Habit[];
  let mergedGoals: Goal[];
  let mergedCountdowns: Countdown[];
  let mergedRecords: PomodoroRecord[];
  let deletedHabitIds: string[];
  let deletedCheckinIds: string[];

  if (mode === 'replace') {
    mergedHabits = habits;
    mergedGoals = goals;
    mergedCountdowns = countdowns;
    mergedRecords = mappedRecords;
    deletedHabitIds = incomingDeleted.filter((id) => !importedHabitIds.has(id));
    deletedCheckinIds = [...incoming.deletedCheckinIds];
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

    deletedHabitIds = Array.from(new Set([...cur.deletedHabitIds, ...incomingDeleted]))
      .filter((id) => !importedHabitIds.has(id));
    deletedCheckinIds = Array.from(new Set([...cur.deletedCheckinIds, ...incoming.deletedCheckinIds]));
  }

  const liveCheckinIds = new Set(checkins.map((c) => c.id));
  deletedCheckinIds = deletedCheckinIds.filter((id) => !liveCheckinIds.has(id));

  const next: AppState = {
    version: STATE_VERSION,
    settings: mode === 'merge'
      ? { ...cur.settings, ...incoming.settings }
      : { ...incoming.settings },
    habits: mergedHabits,
    checkins,
    activePomodoro: cur.activePomodoro, // 不把另一台设备的计时器搬过来
    pomodoroRecords: mergedRecords,
    goals: mergedGoals,
    countdowns: mergedCountdowns,
    deletedHabitIds,
    deletedCheckinIds,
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
