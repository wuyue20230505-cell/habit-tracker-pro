// 目标工具函数

import type { Goal, GoalCategory, GoalEvent, GoalMode } from '../types'

/** 本地时区今天日期 (YYYY-MM-DD) —— 不用 date.ts 的 UTC 版 */
function todayLocal(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export const CATEGORY_COLORS: Record<GoalCategory, string> = {
  '学习': '#6366f1',
  '健康': '#10b981',
  '财务': '#f59e0b',
  '生活': '#ec4899',
  '烟酒': '#ef4444',
  '饮食': '#f97316',
  '熬夜': '#6366f1',
  '手机': '#06b6d4',
  '消费': '#ec4899',
  '戒除': '#ef4444',
  '其他': '#8b5cf6',
}

// 励志名人名言 —— 目标完成时随机展示
export const QUOTES = [
  '不积跬步，无以至千里。—— 荀子',
  '千里之行，始于足下。—— 老子',
  '世上无难事，只要肯登攀。—— 毛泽东',
  '坚持就是胜利。',
  '每一个伟大的成就都始于一个决定去尝试。',
  '成功的秘诀在于坚持自己的目标。',
  '自律给我自由。',
  '种一棵树最好的时间是十年前，其次是现在。',
  '每天进步一点点，终将抵达远方。',
  '不是因为看到希望才坚持，而是坚持了才看到希望。',
  '你的日积月累，终会成为别人的望尘莫及。',
  '优秀是一种习惯。—— 亚里士多德',
  '天行健，君子以自强不息。—— 《周易》',
  '宝剑锋从磨砺出，梅花香自苦寒来。',
  '只要功夫深，铁杵磨成针。',
]

export function getRandomQuote(): string {
  return QUOTES[Math.floor(Math.random() * QUOTES.length)]
}

function daysBetweenLocal(a: string, b: string): number {
  const start = new Date(`${a}T00:00:00`).getTime()
  const end = new Date(`${b}T00:00:00`).getTime()
  return Math.round((end - start) / 86_400_000)
}

export function goalMode(g: Goal): GoalMode {
  return g.mode ?? 'build'
}

export function isQuitGoal(g: Goal): boolean {
  return goalMode(g) !== 'build'
}

export function sortedGoalEvents(g: Goal): GoalEvent[] {
  return [...(g.events ?? [])].sort((a, b) => a.date.localeCompare(b.date))
}

/** 去重后的破戒/超限日期（升序） */
export function goalEventDates(g: Goal): string[] {
  return [...new Set(sortedGoalEvents(g).map((e) => e.date))].sort()
}

/** 连续戒除的当前连续天数：开始当天算第 1 天，破戒当天算 0 */
export function quitStreakDays(g: Goal): number {
  const t = todayLocal()
  if (t < g.startDate) return 0
  const dates = goalEventDates(g)
  if (dates.length === 0) return daysBetweenLocal(g.startDate, t) + 1
  const last = dates[dates.length - 1]
  if (t <= last) return 0
  return daysBetweenLocal(last, t)
}

export function quitLongestStreak(g: Goal): number {
  const t = todayLocal()
  if (t < g.startDate) return 0
  const dates = goalEventDates(g).filter((d) => d >= g.startDate && d <= t)
  let longest = 0
  let anchor = g.startDate
  for (const d of dates) {
    longest = Math.max(longest, daysBetweenLocal(anchor, d))
    anchor = d
  }
  if (dates.length === 0) {
    longest = Math.max(longest, daysBetweenLocal(anchor, t) + 1)
  } else {
    longest = Math.max(longest, daysBetweenLocal(anchor, t))
  }
  return longest
}

export function relapseCount(g: Goal): number {
  return goalEventDates(g).length
}

/** 限额型：周期内已用次数（同一天只算 1 次） */
export function quotaUsed(g: Goal): number {
  const t = todayLocal()
  const dates = new Set(
    (g.events ?? [])
      .filter((e) => e.date >= g.startDate && e.date <= t && (!g.endDate || e.date <= g.endDate))
      .map((e) => e.date),
  )
  return dates.size
}

export function quotaRemaining(g: Goal): number {
  return Math.max(0, g.targetValue - quotaUsed(g))
}

export function quotaOver(g: Goal): number {
  return Math.max(0, quotaUsed(g) - g.targetValue)
}

export function quotaPeriodDays(g: Goal): number {
  if (!g.endDate) return 0
  return Math.max(0, daysBetweenLocal(g.startDate, g.endDate) + 1)
}

export function quotaElapsedDays(g: Goal): number {
  const t = todayLocal()
  if (!g.endDate) return Math.max(0, daysBetweenLocal(g.startDate, t) + 1)
  const end = t > g.endDate ? g.endDate : t
  if (end < g.startDate) return 0
  return Math.max(0, daysBetweenLocal(g.startDate, end) + 1)
}

export function quotaLongestGap(g: Goal): number {
  const t = todayLocal()
  const end = g.endDate && t > g.endDate ? g.endDate : t
  if (end < g.startDate) return 0
  const dates = goalEventDates(g).filter(
    (d) => d >= g.startDate && d <= end && (!g.endDate || d <= g.endDate),
  )
  let longest = 0
  let anchor = g.startDate
  for (const d of dates) {
    longest = Math.max(longest, daysBetweenLocal(anchor, d))
    anchor = d
  }
  return Math.max(longest, daysBetweenLocal(anchor, end))
}

/** 统一取「当前值」：养成=手填，连续=连续天数，限额=已用次数 */
export function goalCurrentValue(g: Goal): number {
  const mode = goalMode(g)
  if (mode === 'quit-streak') return quitStreakDays(g)
  if (mode === 'quit-quota') return quotaUsed(g)
  return g.currentValue
}

export function goalProgress(g: Goal): number {
  if (g.targetValue <= 0) return 0
  return Math.min(100, Math.round((goalCurrentValue(g) / g.targetValue) * 100))
}

/** 量词：连续型固定「天」，限额型固定「次」 */
export function goalUnit(g: Goal): string {
  const mode = goalMode(g)
  if (mode === 'quit-streak') return '天'
  if (mode === 'quit-quota') return '次'
  return g.unit
}

export function goalModeLabel(g: Goal): string {
  const mode = goalMode(g)
  if (mode === 'quit-streak') return '连续戒除'
  if (mode === 'quit-quota') return '限额戒除'
  return '养成'
}

export function goalEventActionLabel(g: Goal): string {
  return goalMode(g) === 'quit-streak' ? '我破戒了' : '记一次'
}

/** 目标是否真正达成（限额型超支结束不算达成） */
export function goalMet(g: Goal): boolean {
  return g.status === 'completed' && g.outcome !== 'exceeded'
}

/** 惰性结算：连续型达标即完成；限额型到期后按已用次数判定 */
export function evaluateGoal(g: Goal): Goal {
  if (g.status !== 'active') return g
  const mode = goalMode(g)
  if (mode === 'quit-streak') {
    if (g.targetValue > 0 && quitStreakDays(g) >= g.targetValue) {
      return { ...g, status: 'completed', completedAt: new Date().toISOString(), outcome: 'met' }
    }
    return g
  }
  if (mode === 'quit-quota') {
    if (!g.endDate || todayLocal() <= g.endDate) return g
    const met = quotaUsed(g) <= g.targetValue
    return {
      ...g,
      status: 'completed',
      completedAt: new Date().toISOString(),
      outcome: met ? 'met' : 'exceeded',
    }
  }
  return g
}

export function isOverdue(g: Goal): boolean {
  return g.status === 'active' && !!g.endDate && g.endDate < todayLocal()
}

export function formatGoalRange(g: Goal): string {
  // 跨年时保留年份，与小程序一致
  const sameYear = !g.endDate || g.startDate.slice(0, 4) === g.endDate.slice(0, 4)
  const fmt = (s: string) => (sameYear ? s.slice(5) : s)
  const start = fmt(g.startDate)
  return g.endDate ? `${start} ~ ${fmt(g.endDate)}` : `${start} ~ 不限时`
}
