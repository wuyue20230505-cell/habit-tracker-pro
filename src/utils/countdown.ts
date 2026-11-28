// 倒数日工具

import type { CalendarType, CountdownRepeat } from '../types'
import { countWorkdaysBetween } from './holidays'
import { solarToLunar } from './lunar'

/** 本地时区今天日期 (YYYY-MM-DD) —— 不用 date.ts 的 UTC 版 */
function todayLocal(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** 跳过选项：为 true 时倒数只统计工作日 */
export interface CountdownSkip {
  holidays?: boolean
  weekends?: boolean
}

/** dateStr 偏移 delta 天（本地时区安全） */
function shiftDay(dateStr: string, delta: number): string {
  const d = new Date(dateStr + 'T00:00:00')
  d.setDate(d.getDate() + delta)
  return toDateStr(d)
}

/**
 * 下一次「每年 month 月 day 日」。
 * 2/29 在平年不存在，要逐年往后找到真正的闰年，
 * 不能只跳一年（否则 2026 年看会得到 2027-03-01）。
 */
export function nextYearlyDate(fromDate: string, month: number, day: number): string {
  const now = new Date(fromDate + 'T00:00:00')
  let y = now.getFullYear()
  let next = new Date(y, month - 1, day)
  if (next.getTime() < now.getTime()) {
    y += 1
    next = new Date(y, month - 1, day)
  }
  let guard = 0
  while ((next.getMonth() + 1 !== month || next.getDate() !== day) && guard++ < 20) {
    y += 1
    next = new Date(y, month - 1, day)
  }
  return toDateStr(next)
}

/**
 * 下一次「每月 day 日」。
 * 没有这一天的月份直接跳过（如「每月31日」2 月没有，就找 3/31），
 * 不能依赖 Date 溢出后读 getMonth，否则 2/30 会变成 3/2 并吃掉 3 月。
 */
export function nextMonthlyDate(fromDate: string, day: number): string {
  const now = new Date(fromDate + 'T00:00:00')
  let y = now.getFullYear()
  let mi = now.getMonth()
  let next = new Date(y, mi, day)
  if (next.getTime() < now.getTime()) {
    mi += 1
    next = new Date(y, mi, day)
  }
  let guard = 0
  while (next.getDate() !== day && guard++ < 36) {
    mi += 1
    next = new Date(y, mi, day)
  }
  return toDateStr(next)
}

/** 下一次「每年农历 lunarMonth 月 lunarDay 日」（从 fromDate 起含当天） */
function nextLunarYearlyDate(fromDate: string, lunarMonth: number, lunarDay: number): string {
  const start = new Date(fromDate + 'T00:00:00')
  for (let i = 0; i < 400; i++) {
    const check = new Date(start)
    check.setDate(check.getDate() + i)
    const s = toDateStr(check)
    try {
      const lunar = solarToLunar(s)
      if (lunar.month === lunarMonth && lunar.day === lunarDay && !lunar.isLeap) return s
    } catch { /* continue */ }
  }
  return fromDate
}

/** 下一次「每月农历 lunarDay 日」（从 fromDate 起含当天） */
function nextLunarMonthlyDate(fromDate: string, lunarDay: number): string {
  const start = new Date(fromDate + 'T00:00:00')
  for (let i = 0; i < 65; i++) {
    const check = new Date(start)
    check.setDate(check.getDate() + i)
    const s = toDateStr(check)
    try {
      const lunar = solarToLunar(s)
      if (lunar.day === lunarDay && !lunar.isLeap) return s
    } catch { /* continue */ }
  }
  return fromDate
}

/** (fromDate, toDate] 区间（不含 fromDate、含 toDate）的工作日数 */
function workdaysAfter(fromDate: string, toDate: string): number {
  if (toDate <= fromDate) return 0
  return countWorkdaysBetween(shiftDay(fromDate, 1), toDate)
}

/** [fromDate, toDate) 区间（含 fromDate、不含 toDate）的工作日数 */
function workdaysBefore(fromDate: string, toDate: string): number {
  if (toDate <= fromDate) return 0
  return countWorkdaysBetween(fromDate, shiftDay(toDate, -1))
}

/** 12 种卡片预设颜色（与小程序一致） */
export const CARD_COLORS = [
  '#FF8C5A', // 珊瑚橙
  '#5BB5B0', // 青绿
  '#5B8BD0', // 天蓝
  '#96CEB4', // 薄荷绿
  '#DDA0DD', // 淡紫
  '#F59E0B', // 暖金
  '#EF4444', // 正红
  '#06B6D4', // 湖蓝
  '#84CC16', // 亮绿
  '#A855F7', // 紫罗兰
  '#FB923C', // 橘黄
  '#EC4899', // 粉红
]

/** 8 种边框颜色 */
export const BORDER_COLORS = [
  '#FF6B6B', '#4ECDC4', '#45B7D1', '#96CEB4',
  '#DDA0DD', '#F59E0B', '#FF8C5A', '#6366F1',
]

/** 星期文本 */
const WEEKDAY_NAMES = ['日', '一', '二', '三', '四', '五', '六']

/** 计算距离下一次发生的天数（考虑重复规则、农历重复；skip 开启时只统计工作日） */
export function calcDays(
  targetDate: string,
  repeat?: CountdownRepeat,
  skip?: CountdownSkip,
  calendarType: CalendarType = 'solar',
): { days: number; isPast: boolean; label: string; nextDate: string } {
  const target = new Date(targetDate + 'T00:00:00')
  const now = new Date(todayLocal() + 'T00:00:00')
  const todayStr = todayLocal()
  const skipActive = !!(skip?.holidays || skip?.weekends)

  let nextDate = targetDate
  let diff = Math.floor((target.getTime() - now.getTime()) / 86400000)

  // 对于重复事件，始终计算下一次发生日期
  if (repeat === 'yearly') {
    if (calendarType === 'lunar') {
      try {
        const lunar = solarToLunar(targetDate)
        nextDate = nextLunarYearlyDate(todayStr, lunar.month, lunar.day)
      } catch {
        nextDate = nextYearlyDate(todayStr, target.getMonth() + 1, target.getDate())
      }
    } else {
      const tMonth = target.getMonth() + 1
      const tDay = target.getDate()
      nextDate = nextYearlyDate(todayStr, tMonth, tDay)
    }
    diff = Math.floor((new Date(nextDate + 'T00:00:00').getTime() - now.getTime()) / 86400000)
  } else if (repeat === 'monthly') {
    if (calendarType === 'lunar') {
      try {
        const lunar = solarToLunar(targetDate)
        nextDate = nextLunarMonthlyDate(todayStr, lunar.day)
      } catch {
        nextDate = nextMonthlyDate(todayStr, target.getDate())
      }
    } else {
      const tDay = target.getDate()
      nextDate = nextMonthlyDate(todayStr, tDay)
    }
    diff = Math.floor((new Date(nextDate + 'T00:00:00').getTime() - now.getTime()) / 86400000)
  } else if (repeat === 'weekly') {
    const tDayOfWeek = target.getDay()
    const nowDay = now.getDay()
    let daysUntil = tDayOfWeek - nowDay
    if (daysUntil < 0) daysUntil += 7
    const next = new Date(now)
    next.setDate(next.getDate() + (daysUntil === 0 ? 0 : daysUntil))
    nextDate = toDateStr(next)
    diff = daysUntil === 0 ? 0 : daysUntil
  }

  const unit = skipActive ? '个工作日' : '天'

  if (diff === 0) {
    return { days: 0, isPast: false, label: '就是今天！', nextDate }
  }
  if (diff > 0) {
    // 未来：跳过模式只统计 (今天, 目标日] 区间的工作日
    const days = skipActive ? workdaysAfter(todayStr, nextDate) : diff
    return { days, isPast: false, label: `还有 ${days} ${unit}`, nextDate }
  }
  // 已过（仅不重复）：跳过模式只统计 [目标日, 今天) 区间的工作日
  const days = skipActive ? workdaysBefore(nextDate, todayStr) : Math.abs(diff)
  return { days, isPast: true, label: `已经 ${days} ${unit}`, nextDate }
}

/** 获取下一次发生日期（用于表单保存时构造 targetDate） */
export function getNextOccurrence(dateStr: string, repeat: CountdownRepeat, calendarType: CalendarType = 'solar'): string {
  if (!repeat || repeat === 'none') return dateStr
  const result = calcDays(dateStr, repeat, undefined, calendarType)
  return result.nextDate
}

/** 判断下一次发生是否是明天 */
export function isTomorrow(targetDate: string, repeat?: CountdownRepeat, calendarType: CalendarType = 'solar'): boolean {
  if (!targetDate) return false
  if (repeat && repeat !== 'none') {
    const { days } = calcDays(targetDate, repeat, undefined, calendarType)
    return days === 1
  }
  const target = new Date(targetDate + 'T00:00:00')
  const tomorrow = new Date(todayLocal() + 'T00:00:00')
  tomorrow.setDate(tomorrow.getDate() + 1)
  return target.getTime() === tomorrow.getTime()
}

/** 重复类型文本 */
export function formatRepeat(r: CountdownRepeat): string {
  const map: Record<CountdownRepeat, string> = {
    none: '不重复',
    weekly: '每周重复',
    monthly: '每月重复',
    yearly: '每年重复',
  }
  return map[r]
}

/** 格式化日期 YYYY-MM-DD → YYYY.MM.DD */
export function formatCountdownDate(dateStr: string): string {
  return dateStr.replace(/-/g, '.')
}

/** 获取星期中文名 */
export function getWeekdayName(dateStr: string): string {
  const d = new Date(dateStr + 'T00:00:00')
  return '星期' + WEEKDAY_NAMES[d.getDay()]
}

function toDateStr(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
