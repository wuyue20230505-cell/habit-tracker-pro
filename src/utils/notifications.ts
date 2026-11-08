// 本地系统通知（Capacitor Local Notifications）
//
// 与小程序提醒语义对齐：
// - 习惯：每天 reminder.time 提醒；今天已完成则跳过今天的
// - 目标：截止日前一天 20:00 提醒
// - 倒数日：下一次发生日前一天 20:00 提醒（重复事件排未来几次）
//
// 通知排期是「幂等重排」：每次数据变化/回到前台，先取消自己的旧通知再重排。
// 这样不需要维护复杂的增量状态，也不会出现重复通知。

import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import type { AppState, Countdown, Habit } from '../types';
import { calcDays } from './countdown';
import { isStatutoryHoliday, isWeekendRest } from './holidays';

export const REMINDER_CHANNEL_ID = 'reminders';
const ID_START = 100_000;
const ID_END = 399_999;
const HABIT_DAYS = 14;
const COUNTDOWN_OCCURRENCES = 4;

export type NotificationPermission = 'granted' | 'denied' | 'prompt' | 'unknown';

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

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function localDateStr(d = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function parseLocalDate(dateStr: string): Date {
  return new Date(`${dateStr}T00:00:00`);
}

function atTime(dateStr: string, time = '20:00'): Date {
  return new Date(`${dateStr}T${time}:00`);
}

function shiftDays(dateStr: string, days: number): string {
  const d = parseLocalDate(dateStr);
  d.setDate(d.getDate() + days);
  return localDateStr(d);
}

/** dateStr 距今天还有几天（按本地日历日算，不受时分秒影响） */
function daysUntil(dateStr: string): number {
  const today = parseLocalDate(localDateStr());
  const target = parseLocalDate(dateStr);
  return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

function addMonths(date: Date, n: number): Date {
  const day = date.getDate();
  const d = new Date(date.getFullYear(), date.getMonth() + n, 1);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return d;
}

function nextOccurrences(cd: Countdown, count: number): string[] {
  const skip = { holidays: cd.skipHolidays, weekends: cd.skipWeekends };
  const first = calcDays(cd.targetDate, cd.repeat, skip).nextDate;
  if (!cd.repeat || cd.repeat === 'none') return [first];

  const out = [first];
  let d = parseLocalDate(first);
  for (let i = 1; i < count; i++) {
    if (cd.repeat === 'weekly') {
      d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7);
    } else if (cd.repeat === 'monthly') {
      d = addMonths(d, 1);
    } else {
      d = new Date(d.getFullYear() + 1, d.getMonth(), d.getDate());
    }
    out.push(localDateStr(d));
  }
  return out;
}

export async function ensureReminderChannel(): Promise<void> {
  if (!isNative()) return;
  try {
    await LocalNotifications.createChannel({
      id: REMINDER_CHANNEL_ID,
      name: '打卡提醒',
      description: '习惯、目标、倒数日提醒',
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
    const status: any = await LocalNotifications.checkExactNotificationSetting();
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

function habitBody(habit: Habit): string {
  const goal = habit.dailyGoal ?? 1;
  if (habit.unit) {
    const per = habit.amountPerCheckin ?? 1;
    return `今天还没打卡：目标 ${goal * per}${habit.unit}`;
  }
  return goal > 1 ? `今天还没打卡：还差 ${goal} 次` : '今天还没打卡，去完成吧';
}

function buildHabitNotifications(
  state: AppState,
  isDone: (habit: Habit, date: string) => boolean,
  nextId: () => number,
): any[] {
  const out: any[] = [];
  const today = localDateStr();
  const now = Date.now();

  for (const habit of state.habits) {
    if (habit.archived || !habit.reminder?.enabled) continue;
    const time = habit.reminder.time || '20:00';

    for (let i = 0; i < HABIT_DAYS; i++) {
      const dateStr = shiftDays(today, i);
      if (habit.excludeHolidays && isStatutoryHoliday(dateStr)) continue;
      if (habit.excludeWeekends && isWeekendRest(dateStr)) continue;
      if (i === 0 && isDone(habit, dateStr)) continue;

      const at = atTime(dateStr, time);
      if (at.getTime() <= now) continue;
      out.push({
        id: nextId(),
        title: `⏰ ${habit.name}`,
        body: habitBody(habit),
        largeBody: habitBody(habit),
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

function buildGoalNotifications(state: AppState, nextId: () => number): any[] {
  const out: any[] = [];
  const today = localDateStr();
  const now = Date.now();

  for (const goal of state.goals) {
    if (!goal.remindEnabled || goal.status !== 'active' || !goal.endDate) continue;
    const notifyDate = shiftDays(goal.endDate, -1);
    let at = atTime(notifyDate, '20:00');
    if (at.getTime() <= now) {
      // 截止日就是今天（或提醒点已过）→ 1 分钟后补一条，和小程序一致
      if (goal.endDate < today) continue;
      at = new Date(now + 60_000);
    }
    const when = goal.endDate === today ? '今天' : '明天';
    const unit = goal.unit ? ` ${goal.unit}` : '';
    out.push({
      id: nextId(),
      title: `🎯 ${goal.name}`,
      body: `目标${when}截止，进度 ${goal.currentValue}/${goal.targetValue}${unit}`,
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

function buildCountdownNotifications(state: AppState, nextId: () => number): any[] {
  const out: any[] = [];
  const today = localDateStr();
  const now = Date.now();

  for (const cd of state.countdowns) {
    if (!cd.remindEnabled || !cd.targetDate) continue;
    const occurrences = nextOccurrences(cd, cd.repeat && cd.repeat !== 'none' ? COUNTDOWN_OCCURRENCES : 1);

    occurrences.forEach((dateStr, index) => {
      const notifyDate = shiftDays(dateStr, -1);
      let at = atTime(notifyDate, '20:00');
      if (at.getTime() <= now) {
        if (dateStr < today) return;
        at = new Date(now + 60_000 + index * 1000);
      }
      const when = dateStr === today
        ? '就是今天'
        : `还有 ${daysUntil(dateStr)} 天`;
      out.push({
        id: nextId(),
        title: `📅 ${cd.name}`,
        body: cd.repeat && cd.repeat !== 'none' ? `下一次：${dateStr}（${when}）` : `明天就是${cd.name}`,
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
 * 重排所有提醒。requestPermission=true 时会主动申请权限（用于用户刚打开提醒开关）。
 * 普通数据变化调用时不要传 true，避免反复弹系统框。
 */
export async function syncReminders(
  state: AppState,
  isDone: (habit: Habit, date: string) => boolean,
  options: { requestPermission?: boolean } = {},
): Promise<SyncRemindersResult> {
  if (!isNative()) {
    return { scheduled: 0, permission: 'unknown', exactAlarm: true, native: false };
  }

  await ensureReminderChannel();
  let permission = await getNotificationPermission();
  if (permission === 'prompt' && options.requestPermission) {
    const ok = await requestNotificationPermission();
    permission = ok ? 'granted' : (await getNotificationPermission());
  }
  if (permission !== 'granted') {
    return { scheduled: 0, permission, exactAlarm: await getExactAlarmSetting(), native: true };
  }

  let counter = ID_START;
  const nextId = () => counter++;
  const notifications = [
    ...buildHabitNotifications(state, isDone, nextId),
    ...buildGoalNotifications(state, nextId),
    ...buildCountdownNotifications(state, nextId),
  ].sort((a, b) => a.schedule.at.getTime() - b.schedule.at.getTime());

  await cancelOurPending();
  if (notifications.length > 0) {
    try {
      await LocalNotifications.schedule({ notifications });
    } catch {
      return { scheduled: 0, permission, exactAlarm: await getExactAlarmSetting(), native: true };
    }
  }
  return {
    scheduled: notifications.length,
    permission,
    exactAlarm: await getExactAlarmSetting(),
    native: true,
  };
}

/** 是否有任何启用的提醒（用于判断是否值得在启动时申请权限） */
export function hasEnabledReminders(state: AppState): boolean {
  return state.habits.some((h) => !h.archived && h.reminder?.enabled)
    || state.goals.some((g) => g.remindEnabled && g.status === 'active')
    || state.countdowns.some((c) => c.remindEnabled);
}
