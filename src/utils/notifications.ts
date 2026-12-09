// 本地系统通知（Capacitor Local Notifications）
//
// 与小程序提醒语义对齐：
// - 习惯：每天 reminder.time 提醒；今天已完成则跳过今天的
// - 目标：截止日前一天 20:00 提醒（戒除型目标进度使用 goalCurrentValue）
// - 倒数日：下一次发生日前一天 20:00 提醒（完整支持农历重复与当天文案）

import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import type { AppLanguage, AppState, Countdown, Habit } from '../types';
import { getCurrentLanguage, translate } from '../i18n';
import {
  calcDays,
  nextLunarMonthlyDate,
  nextLunarYearlyDate,
  nextMonthlyDate,
  nextYearlyDate,
} from './countdown';
import { diffDays, formatLocalDate, shiftDate, today as getToday } from './date';
import { goalCurrentValue, goalUnit } from './goals';
import { isHabitScheduledOnDate } from './habitSchedule';
import { solarToLunar } from './lunar';

export const REMINDER_CHANNEL_ID = 'reminders';
const ID_START = 100_000;
const ID_END = 399_999;
const HABIT_DAYS = 14;
const COUNTDOWN_OCCURRENCES = 4;
const MAX_SCHEDULE_LIMIT = 64;

export type NotificationPermission =
  | 'granted'
  | 'denied'
  | 'prompt'
  | 'prompt-with-rationale'
  | 'unknown';

export interface SyncRemindersResult {
  scheduled: number;
  permission: NotificationPermission;
  exactAlarm: boolean;
  native: boolean;
}

export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

function isNative(): boolean {
  return isNativeApp();
}

/** 规范化 HH:mm（单位数小时/分钟自动补零，越界或非法值回退默认值，防止拼出 Invalid Date） */
export function normalizeReminderTime(raw?: string | null, fallback = '20:00'): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  const m = /^(\d{1,2}):(\d{1,2})$/.exec(trimmed);
  if (!m) return fallback;
  const h = Math.min(23, Math.max(0, Number(m[1])));
  const min = Math.min(59, Math.max(0, Number(m[2])));
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

export function atTime(dateStr: string, time = '20:00'): Date {
  const safeTime = normalizeReminderTime(time, '20:00');
  return new Date(`${dateStr}T${safeTime}:00`);
}

/** 导出供单测验证的倒数日未来发生日期计算（支持公历 & 农历重复） */
export function nextCountdownOccurrences(
  cd: Countdown,
  count: number,
  referenceToday?: string,
): string[] {
  const todayStr = referenceToday || getToday();
  const skip = { holidays: cd.skipHolidays, weekends: cd.skipWeekends };
  const first = calcDays(cd.targetDate, cd.repeat, skip, cd.calendarType, todayStr).nextDate;
  if (!cd.repeat || cd.repeat === 'none') return [first];

  const out = [first];
  const [, origMonth, origDay] = cd.targetDate.split('-').map(Number);
  let lunarAnchor: { month: number; day: number } | null = null;
  if (cd.calendarType === 'lunar') {
    try {
      const l = solarToLunar(cd.targetDate);
      lunarAnchor = { month: l.month, day: l.day };
    } catch {
      lunarAnchor = null;
    }
  }

  let cursor = first;
  for (let i = 1; i < count; i++) {
    const after = shiftDate(cursor, 1);
    if (cd.repeat === 'weekly') {
      cursor = shiftDate(cursor, 7);
    } else if (cd.repeat === 'monthly') {
      cursor = lunarAnchor
        ? nextLunarMonthlyDate(after, lunarAnchor.day)
        : nextMonthlyDate(after, origDay);
    } else {
      cursor = lunarAnchor
        ? nextLunarYearlyDate(after, lunarAnchor.month, lunarAnchor.day)
        : nextYearlyDate(after, origMonth, origDay);
    }
    out.push(cursor);
  }
  return out;
}

export async function ensureReminderChannel(lang: AppLanguage = getCurrentLanguage()): Promise<void> {
  if (!isNative()) return;
  try {
    await LocalNotifications.createChannel({
      id: REMINDER_CHANNEL_ID,
      name: translate('notify.channelName', undefined, lang),
      description: translate('notify.channelDesc', undefined, lang),
      importance: 4,
      visibility: 1,
      sound: 'reminder.wav',
      vibration: true,
      lights: true,
      lightColor: '#6366f1',
    });
  } catch {
    /* 渠道已存在或系统不支持时忽略 */
  }
}

export async function getNotificationPermission(): Promise<NotificationPermission> {
  if (!isNative()) return 'unknown';
  try {
    const status = await LocalNotifications.checkPermissions();
    return (status.display as NotificationPermission) || 'unknown';
  } catch {
    return 'unknown';
  }
}

/** 用户点击「开启提醒」时调用；返回是否拿到通知权限 */
export async function requestNotificationPermission(): Promise<boolean> {
  if (!isNative()) return false;
  await ensureReminderChannel();
  try {
    const current = await LocalNotifications.checkPermissions();
    if (current.display === 'granted') return true;
    const status = await LocalNotifications.requestPermissions();
    return status.display === 'granted';
  } catch {
    return false;
  }
}

/** Android 12+ 精确闹钟开关；Web/旧系统返回 true */
export async function getExactAlarmSetting(): Promise<boolean> {
  if (!isNative()) return true;
  try {
    const status: { exact_alarm?: string } = await LocalNotifications.checkExactNotificationSetting();
    return status?.exact_alarm === 'granted';
  } catch {
    return true;
  }
}

export async function openExactAlarmSettings(): Promise<void> {
  if (!isNative()) return;
  try {
    await LocalNotifications.changeExactNotificationSetting();
  } catch {
    /* 忽略 */
  }
}

function habitBody(habit: Habit, lang: AppLanguage = getCurrentLanguage()): string {
  const goal = habit.dailyGoal ?? 1;
  if (habit.unit) {
    const per = habit.amountPerCheckin ?? 1;
    return translate('notify.habitUnitBody', { target: goal * per, unit: habit.unit }, lang);
  }
  return goal > 1
    ? translate('notify.habitMultiBody', { goal }, lang)
    : translate('notify.habitSingleBody', undefined, lang);
}

function buildHabitNotifications(
  state: AppState,
  isDone: (habit: Habit, date: string) => boolean,
  nextId: () => number,
  todayStr: string,
  now: number,
  lang: AppLanguage = getCurrentLanguage(),
): any[] {
  const out: any[] = [];

  for (const habit of state.habits) {
    if (habit.archived || !habit.reminder?.enabled) continue;
    const time = habit.reminder.time || '20:00';

    for (let i = 0; i < HABIT_DAYS; i++) {
      const dateStr = shiftDate(todayStr, i);
      if (!isHabitScheduledOnDate(habit, dateStr)) continue;
      if (i === 0 && isDone(habit, dateStr)) continue;

      const at = atTime(dateStr, time);
      const ts = at.getTime();
      if (Number.isNaN(ts) || ts <= now) continue;
      const body = habitBody(habit, lang);
      out.push({
        id: nextId(),
        title: `⏰ ${habit.name}`,
        body,
        largeBody: body,
        channelId: REMINDER_CHANNEL_ID,
        smallIcon: 'ic_stat_reminder',
        iconColor: '#6366f1',
        autoCancel: true,
        schedule: { at, allowWhileIdle: true },
        extra: { route: '/checkin', kind: 'habit', id: habit.id },
      });
    }
  }
  return out;
}

export function buildGoalNotifications(
  state: AppState,
  nextId: () => number,
  todayStr = getToday(),
  now = Date.now(),
  lang: AppLanguage = getCurrentLanguage(),
): any[] {
  const out: any[] = [];

  for (const goal of state.goals) {
    if (!goal.remindEnabled || goal.status !== 'active' || !goal.endDate) continue;
    const notifyDate = shiftDate(goal.endDate, -1);
    let at = atTime(notifyDate, '20:00');
    if (Number.isNaN(at.getTime())) continue;
    if (at.getTime() <= now) {
      if (goal.endDate < todayStr) continue;
      at = new Date(now + 60_000);
    }
    const curVal = goalCurrentValue(goal, todayStr);
    const u = goalUnit(goal, lang);
    const unit = u ? ` ${u}` : '';
    const bodyKey = goal.endDate === todayStr ? 'notify.goalBodyToday' : 'notify.goalBodyTomorrow';
    out.push({
      id: nextId(),
      title: `🎯 ${goal.name}`,
      body: translate(bodyKey, { cur: curVal, target: goal.targetValue, unit }, lang),
      channelId: REMINDER_CHANNEL_ID,
      smallIcon: 'ic_stat_reminder',
      iconColor: '#6366f1',
      autoCancel: true,
      schedule: { at, allowWhileIdle: true },
      extra: { route: `/goals/${goal.id}`, kind: 'goal', id: goal.id },
    });
  }
  return out;
}

export function buildCountdownNotifications(
  state: AppState,
  nextId: () => number,
  todayStr = getToday(),
  now = Date.now(),
  lang: AppLanguage = getCurrentLanguage(),
): any[] {
  const out: any[] = [];

  for (const cd of state.countdowns) {
    if (!cd.remindEnabled || !cd.targetDate) continue;
    const occurrences = nextCountdownOccurrences(
      cd,
      cd.repeat && cd.repeat !== 'none' ? COUNTDOWN_OCCURRENCES : 1,
      todayStr,
    );

    occurrences.forEach((dateStr, index) => {
      const notifyDate = shiftDate(dateStr, -1);
      let at = atTime(notifyDate, '20:00');
      if (Number.isNaN(at.getTime())) return;
      if (at.getTime() <= now) {
        if (dateStr < todayStr) return;
        at = new Date(now + 60_000 + index * 1000);
      }
      // 按通知真正触发当天的日期计算剩余天数，避免提前排期时文案显示"还有 19 天 / 1000 天"
      const fireDate = formatLocalDate(at);
      const daysAtFire = diffDays(fireDate, dateStr);
      const when = daysAtFire <= 0
        ? translate('notify.cdWhenToday', undefined, lang)
        : daysAtFire === 1
          ? translate('notify.cdWhenTomorrow', undefined, lang)
          : translate('notify.cdWhenDays', { days: daysAtFire }, lang);
      const oneShotBody =
        daysAtFire <= 0
          ? translate('notify.cdOneShotToday', { name: cd.name }, lang)
          : daysAtFire === 1
            ? translate('notify.cdOneShotTomorrow', { name: cd.name }, lang)
            : translate('notify.cdOneShotDays', { days: daysAtFire, name: cd.name }, lang);
      out.push({
        id: nextId(),
        title: `📅 ${cd.name}`,
        body:
          cd.repeat && cd.repeat !== 'none'
            ? translate('notify.cdRepeatBody', { date: dateStr, when }, lang)
            : oneShotBody,
        channelId: REMINDER_CHANNEL_ID,
        smallIcon: 'ic_stat_reminder',
        iconColor: '#6366f1',
        autoCancel: true,
        schedule: { at, allowWhileIdle: true },
        extra: { route: `/countdowns/${cd.id}`, kind: 'countdown', id: cd.id },
      });
    });
  }
  return out;
}

async function cancelOurPending(): Promise<void> {
  try {
    const pending = await LocalNotifications.getPending();
    const ours = (pending.notifications || [])
      .filter((n) => n.id >= ID_START && n.id <= ID_END)
      .map((n) => ({ id: n.id }));
    if (ours.length > 0) {
      await LocalNotifications.cancel({ notifications: ours });
    }
  } catch {
    /* 忽略 */
  }
}

/**
 * 分批/上限兜底排期：
 * - 先按触发时间从近到远限制在安全上限（MAX_SCHEDULE_LIMIT）内排期；
 * - 若原生系统因单次/总闹钟数量超限抛错，按更小批次（保留最近触发的通知）逐步重试，
 *   避免一次 schedule 异常导致已清空的全部通知永久丢失。
 */
async function scheduleWithFallback(notifications: any[]): Promise<number> {
  if (notifications.length === 0) return 0;

  const initialCap = Math.min(notifications.length, MAX_SCHEDULE_LIMIT);
  const candidates: number[] = [initialCap];
  for (const size of [32, 16, 8, 4, 1]) {
    if (size < initialCap) candidates.push(size);
  }

  for (let i = 0; i < candidates.length; i++) {
    const cap = candidates[i];
    const slice = notifications.slice(0, cap);
    if (i > 0) {
      await cancelOurPending();
    }
    try {
      await LocalNotifications.schedule({ notifications: slice });
      return slice.length;
    } catch {
      // 当前上限被系统拒绝，缩小批次保留最近触发的通知继续尝试
    }
  }
  return 0;
}

interface PendingSyncJob {
  state: AppState;
  isDone: (habit: Habit, date: string) => boolean;
  requestPermission: boolean;
  resolvers: Array<(res: SyncRemindersResult) => void>;
}

let syncInFlight: Promise<void> | null = null;
let pendingSyncJob: PendingSyncJob | null = null;

async function executeSyncReminders(
  state: AppState,
  isDone: (habit: Habit, date: string) => boolean,
  options: { requestPermission?: boolean } = {},
): Promise<SyncRemindersResult> {
  if (!isNative()) {
    return { scheduled: 0, permission: 'unknown', exactAlarm: true, native: false };
  }

  await ensureReminderChannel();
  let permission = await getNotificationPermission();
  if (
    (permission === 'prompt' || permission === 'prompt-with-rationale') &&
    options.requestPermission
  ) {
    const ok = await requestNotificationPermission();
    permission = ok ? 'granted' : (await getNotificationPermission());
  }
  if (permission !== 'granted') {
    return { scheduled: 0, permission, exactAlarm: await getExactAlarmSetting(), native: true };
  }

  let counter = ID_START;
  const nextId = () => counter++;
  const todayStr = getToday();
  const now = Date.now();
  const notifications = [
    ...buildHabitNotifications(state, isDone, nextId, todayStr, now),
    ...buildGoalNotifications(state, nextId, todayStr, now),
    ...buildCountdownNotifications(state, nextId, todayStr, now),
  ].sort((a, b) => a.schedule.at.getTime() - b.schedule.at.getTime());

  await cancelOurPending();
  const scheduled = await scheduleWithFallback(notifications);
  return {
    scheduled,
    permission,
    exactAlarm: await getExactAlarmSetting(),
    native: true,
  };
}

/**
 * 重排所有提醒（串行互斥 + 合并待执行队列，彻底消除切回前台与 state 变化并发触发导致
 * cancelOurPending() 互相清空已排期通知的竞态 Bug）。
 * requestPermission=true 时会主动申请权限（用于用户刚打开提醒开关）。
 * 普通数据变化调用时不要传 true，避免反复弹系统框。
 */
export function syncReminders(
  state: AppState,
  isDone: (habit: Habit, date: string) => boolean,
  options: { requestPermission?: boolean } = {},
): Promise<SyncRemindersResult> {
  return new Promise<SyncRemindersResult>((resolve) => {
    if (pendingSyncJob) {
      pendingSyncJob.state = state;
      pendingSyncJob.isDone = isDone;
      pendingSyncJob.requestPermission =
        pendingSyncJob.requestPermission || Boolean(options.requestPermission);
      pendingSyncJob.resolvers.push(resolve);
    } else {
      pendingSyncJob = {
        state,
        isDone,
        requestPermission: Boolean(options.requestPermission),
        resolvers: [resolve],
      };
    }

    if (syncInFlight) return;

    const drain = async () => {
      try {
        while (pendingSyncJob) {
          const job = pendingSyncJob;
          pendingSyncJob = null;
          let result: SyncRemindersResult;
          try {
            result = await executeSyncReminders(job.state, job.isDone, {
              requestPermission: job.requestPermission,
            });
          } catch {
            result = { scheduled: 0, permission: 'unknown', exactAlarm: true, native: isNative() };
          }
          for (const done of job.resolvers) {
            done(result);
          }
        }
      } finally {
        syncInFlight = null;
      }
    };

    syncInFlight = drain();
  });
}

/** 是否有任何启用的提醒（用于判断是否值得在启动时申请权限） */
export function hasEnabledReminders(state: AppState): boolean {
  return state.habits.some((h) => !h.archived && h.reminder?.enabled)
    || state.goals.some((g) => g.remindEnabled && g.status === 'active')
    || state.countdowns.some((c) => c.remindEnabled);
}
