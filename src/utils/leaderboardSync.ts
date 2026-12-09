import { getSupabase } from '../lib/supabase';
import type { Habit, Checkin, WeekStartDay } from '../types';
import { translate } from '../i18n';
import { diffDays, formatLocalDate, getWeekStart, shiftDate, today } from './date';

// ── 计算连续打卡天数（UTC 整数天差，免疫夏令时 DST） ──────────
function calcStreak(checkins: Checkin[], habitId?: string): number {
  const dates = checkins
    .filter((c) => !c.skipped && (!habitId || c.habitId === habitId))
    .map((c) => c.date);

  const unique = [...new Set(dates)].sort().reverse();
  if (unique.length === 0) return 0;

  let streak = 0;
  let expected = today();

  for (const d of unique) {
    const diff = diffDays(d, expected);

    if (diff === 0) {
      streak++;
      expected = shiftDate(expected, -1);
    } else if (diff === 1 && streak === 0) {
      // 今天还没打卡，允许从昨天起算
      streak++;
      expected = shiftDate(d, -1);
    } else if (diff > 1) {
      break;
    } else {
      continue;
    }
  }
  return streak;
}

function calcLongestStreak(checkins: Checkin[], habitId?: string): number {
  const dates = checkins
    .filter((c) => !c.skipped && (!habitId || c.habitId === habitId))
    .map((c) => c.date);

  const unique = [...new Set(dates)].sort();
  if (unique.length === 0) return 0;

  let longest = 1;
  let current = 1;
  for (let i = 1; i < unique.length; i++) {
    const diff = diffDays(unique[i - 1], unique[i]);
    if (diff === 1) {
      current++;
      longest = Math.max(longest, current);
    } else if (diff > 1) {
      current = 1;
    }
  }
  return longest;
}

// ── 今日 / 本周 / 本月打卡数 ──────────────────────
function thisDayCount(checkins: Checkin[]): number {
  const todayStr = today();
  return checkins.filter((c) => !c.skipped && c.date === todayStr).length;
}

function thisWeekCount(checkins: Checkin[], weekStartsOn: WeekStartDay = 'monday'): number {
  const weekStartStr = formatLocalDate(getWeekStart(new Date(), weekStartsOn));
  return checkins.filter((c) => !c.skipped && c.date >= weekStartStr).length;
}

function thisMonthCount(checkins: Checkin[]): number {
  const prefix = today().slice(0, 7);
  return checkins.filter((c) => !c.skipped && c.date.startsWith(prefix)).length;
}

/**
 * 排行榜头像安全规整：
 * 绝不把 Base64 data: 大图写入公共 leaderboard 表（避免拉一次榜消耗数 MB 免费流量）。
 */
export function safeLeaderboardAvatar(userId: string, rawAvatar?: string | null): string {
  if (!rawAvatar || rawAvatar === 'custom' || rawAvatar.startsWith('data:')) {
    return `https://api.dicebear.com/7.x/thumbs/svg?seed=${userId.slice(0, 8)}`;
  }
  return rawAvatar.slice(0, 200);
}

// ── 主入口：同步当前用户数据到排行榜 ──────────
export async function syncToLeaderboard(
  habits: Habit[],
  checkins: Checkin[],
  pomodoroRecords: { date: string; minutes: number }[],
  displayName?: string,
  weekStartsOn: WeekStartDay = 'monday',
) {
  const supabase = getSupabase();
  if (!supabase) return;
  const { data: { session } } = await supabase.auth.getSession();
  const user = session?.user;
  if (!user) return;

  const realCheckins = checkins.filter((c) => !c.skipped);
  const lastDate = realCheckins.length > 0
    ? [...realCheckins].sort((a, b) => b.date.localeCompare(a.date))[0].date
    : null;

  const existing = await supabase
    .from('leaderboard')
    .select('longest_streak')
    .eq('user_id', user.id)
    .maybeSingle();

  const prevLongest = existing.data?.longest_streak ?? 0;

  const newStreak = calcStreak(realCheckins);
  const newLongest = Math.max(prevLongest, calcLongestStreak(realCheckins));

  // 专注时长统计
  const todayStr = today();
  const weekStart = formatLocalDate(getWeekStart(new Date(), weekStartsOn));
  const monthStart = todayStr.slice(0, 7);
  const totalPomodoro = pomodoroRecords.reduce((s, r) => s + r.minutes, 0);
  const dailyPomodoro = pomodoroRecords.filter((r) => r.date === todayStr).reduce((s, r) => s + r.minutes, 0);
  const weeklyPomodoro = pomodoroRecords.filter((r) => r.date >= weekStart).reduce((s, r) => s + r.minutes, 0);
  const monthlyPomodoro = pomodoroRecords.filter((r) => r.date.startsWith(monthStart)).reduce((s, r) => s + r.minutes, 0);

  const md = user.user_metadata || {};
  const payload = {
    user_id: user.id,
    display_name: displayName || md?.username || user.email?.split('@')[0] || translate('common.anonymous'),
    avatar_emoji: safeLeaderboardAvatar(user.id, md?.avatar),
    total_checkins: realCheckins.length,
    daily_checkins: thisDayCount(realCheckins),
    current_streak: newStreak,
    longest_streak: newLongest,
    weekly_checkins: thisWeekCount(realCheckins, weekStartsOn),
    month_checkins: thisMonthCount(realCheckins),
    habit_count: habits.filter((h) => !h.archived).length,
    total_pomodoro: totalPomodoro,
    daily_pomodoro: dailyPomodoro,
    weekly_pomodoro: weeklyPomodoro,
    monthly_pomodoro: monthlyPomodoro,
    last_checkin_date: lastDate,
    updated_at: new Date().toISOString(),
  };

  const { error } = await supabase
    .from('leaderboard')
    .upsert(payload, { onConflict: 'user_id' });

  if (error) {
    console.warn('[leaderboard] sync failed:', error.message);
  }
}

// ── 拉取排行榜 ──────────────────────────────────
export type LeaderboardEntry = {
  id: string;
  user_id: string;
  display_name: string;
  avatar_emoji: string;
  total_checkins: number;
  current_streak: number;
  longest_streak: number;
  weekly_checkins: number;
  month_checkins: number;
  daily_checkins: number;
  habit_count: number;
  total_pomodoro: number;
  weekly_pomodoro: number;
  monthly_pomodoro: number;
  daily_pomodoro: number;
  last_checkin_date: string | null;
  updated_at: string;
};

export type RankBy = 'daily_pomodoro' | 'weekly_pomodoro' | 'monthly_pomodoro' | 'total_pomodoro';

/**
 * 计算本地当日 / 本周 / 本月起始 00:00:00 对应的完整 ISO UTC 时间戳，
 * 避免直接传本地 YYYY-MM-DD 给 TIMESTAMPTZ 列导致 UTC+8 凌晨 00:00–08:00 跨时区漏榜。
 */
export function getPeriodStart(
  rankBy: RankBy,
  weekStartsOn: WeekStartDay = 'monday',
  now: Date = new Date(),
): string | null {
  switch (rankBy) {
    case 'daily_pomodoro': {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
      return start.toISOString();
    }
    case 'weekly_pomodoro': {
      const start = getWeekStart(now, weekStartsOn);
      return start.toISOString();
    }
    case 'monthly_pomodoro': {
      const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
      return start.toISOString();
    }
    default:
      return null;
  }
}

export async function fetchLeaderboard(
  rankBy: RankBy = 'daily_pomodoro',
  limit = 50,
  weekStartsOn: WeekStartDay = 'monday',
): Promise<LeaderboardEntry[]> {
  const supabase = getSupabase();
  if (!supabase) return [];

  let query = supabase.from('leaderboard').select('*');

  const periodStart = getPeriodStart(rankBy, weekStartsOn);
  if (periodStart) {
    query = query.gte('updated_at', periodStart);
  }

  query = query.order(rankBy, { ascending: false }).limit(limit);

  const { data, error } = await query;

  if (error) {
    console.warn('[leaderboard] fetch failed:', error.message);
    return [];
  }
  return data as LeaderboardEntry[];
}

export async function fetchMyRank(
  rankBy: RankBy,
  weekStartsOn: WeekStartDay = 'monday',
): Promise<number | null> {
  const supabase = getSupabase();
  if (!supabase) return null;
  const { data: { session } } = await supabase.auth.getSession();
  const user = session?.user;
  if (!user) return null;

  let query = supabase.from('leaderboard').select('user_id');

  const periodStart = getPeriodStart(rankBy, weekStartsOn);
  if (periodStart) {
    query = query.gte('updated_at', periodStart);
  }

  query = query.order(rankBy, { ascending: false });

  const { data: all } = await query;
  if (!all) return null;
  const idx = all.findIndex((r) => r.user_id === user.id);
  return idx === -1 ? null : idx + 1;
}
