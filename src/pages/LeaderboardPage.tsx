import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  fetchLeaderboard,
  type LeaderboardEntry,
  type RankBy,
} from '../utils/leaderboardSync';

const TABS: { key: RankBy; label: string; icon: string }[] = [
  { key: 'daily_pomodoro',   label: '日榜', icon: '☀️' },
  { key: 'weekly_pomodoro',  label: '周榜', icon: '🔥' },
  { key: 'monthly_pomodoro', label: '月榜', icon: '📅' },
  { key: 'total_pomodoro',   label: '总榜', icon: '👑' },
];

// ── 排名徽章 ───────────────────────────────────
function RankBadge({ rank }: { rank: number }) {
  if (rank === 1) return <span className="text-2xl">🥇</span>;
  if (rank === 2) return <span className="text-2xl">🥈</span>;
  if (rank === 3) return <span className="text-2xl">🥉</span>;
  return (
    <span
      className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold"
      style={{ background: 'var(--surface-2)', color: 'var(--muted)' }}
    >
      {rank}
    </span>
  );
}

// ── 排行维度 → 对应打卡数字段 ──────────────────
function getCheckinField(rankBy: RankBy): keyof LeaderboardEntry {
  switch (rankBy) {
    case 'daily_pomodoro':   return 'daily_checkins';
    case 'weekly_pomodoro':  return 'weekly_checkins';
    case 'monthly_pomodoro': return 'month_checkins';
    default:                 return 'total_checkins';
  }
}

function Avatar({ entry, size = 'w-8 h-8' }: { entry: LeaderboardEntry; size?: string }) {
  if (entry.avatar_emoji?.startsWith('http') || entry.avatar_emoji?.startsWith('data:')) {
    return <img src={entry.avatar_emoji} className={`${size} rounded-full object-cover shrink-0`} alt="" />;
  }
  return <span className="text-xl shrink-0">{entry.avatar_emoji}</span>;
}

// ── 领奖台 ───────────────────────────────────
function Podium({ entries, rankBy }: { entries: LeaderboardEntry[]; rankBy: RankBy }) {
  const order = [entries[1], entries[0], entries[2]];
  const heights = ['h-16', 'h-24', 'h-12'];
  const medals = ['🥈', '🥇', '🥉'];
  return (
    <div className="ht-card flex items-end justify-center gap-2 px-3 pt-4 pb-0 mb-4 overflow-hidden">
      {order.map((entry, i) => {
        if (!entry) return <div key={i} className="flex-1" />;
        const minutes = entry[rankBy] ?? 0;
        return (
          <div key={entry.user_id} className="flex-1 flex flex-col items-center min-w-0">
            <Avatar entry={entry} size={i === 1 ? 'w-12 h-12' : 'w-9 h-9'} />
            <div className="text-xs mt-1 truncate max-w-full" style={{ color: 'var(--text)' }}>{entry.display_name}</div>
            <div className="text-[10px]" style={{ color: 'var(--muted)' }}>{minutes} 分钟</div>
            <div
              className={`w-full ${heights[i]} mt-1.5 rounded-t-lg flex items-start justify-center pt-1 text-lg`}
              style={{
                background: i === 1 ? 'linear-gradient(180deg,#fde68a,#f59e0b)' : 'var(--surface-2)',
              }}
            >
              {medals[i]}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ── 排行榜行 ──────────────────────────────────
function LeaderboardRow({
  entry,
  rank,
  rankBy,
  isMe,
}: {
  entry: LeaderboardEntry;
  rank: number;
  rankBy: RankBy;
  isMe: boolean;
}) {
  const periodCheckins = entry[getCheckinField(rankBy)] ?? 0;
  const focusMinutes = entry[rankBy] ?? 0;

  return (
    <div
      className="flex items-center gap-3 px-2 py-2.5 rounded-xl"
      style={{
        background: isMe ? 'var(--accent-soft)' : 'transparent',
        border: `1px solid ${isMe ? 'var(--accent-border)' : 'transparent'}`,
      }}
    >
      <div className="w-7 flex justify-center shrink-0"><RankBadge rank={rank} /></div>
      <Avatar entry={entry} />
      <div className="flex-1 min-w-0">
        <span className="text-sm font-medium truncate block" style={{ color: 'var(--text)' }}>
          {entry.display_name}
          {isMe && (
            <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded-full" style={{ background: 'var(--accent-border)', color: '#4338ca' }}>
              我
            </span>
          )}
        </span>
        <span className="text-[10px]" style={{ color: 'var(--muted)' }}>
          🍅 专注 {focusMinutes} 分钟 · ✅ 打卡 {periodCheckins} 次
        </span>
      </div>
      <div className="text-right shrink-0">
        <span className="text-base font-bold" style={{ color: '#d97706' }}>
          {focusMinutes}<span className="text-[10px] font-normal" style={{ color: 'var(--muted)' }}> 分钟</span>
        </span>
      </div>
    </div>
  );
}

// ── 页面主体 ──────────────────────────────────
export default function LeaderboardPage() {
  const { user } = useAuth();
  const [rankBy, setRankBy] = useState<RankBy>('daily_pomodoro');
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const data = await fetchLeaderboard(rankBy);
    setEntries(data);
    setLoading(false);
  }, [rankBy]);

  // 初次加载 + 切换 Tab + 30秒自动刷新
  useEffect(() => {
    load();
    const timer = setInterval(load, 30000);
    return () => clearInterval(timer);
  }, [load]);

  return (
    <div className="ht-page">
      <div className="ht-wrap">
        <div className="flex items-center justify-between mb-1">
          <h1 className="ht-title">排行榜</h1>
        </div>
        <p className="ht-sub mb-4">和全站用户比比谁更自律</p>

        {/* 未登录提示 */}
        {!user && (
          <div className="rounded-2xl p-4 text-center mb-4" style={{ background: 'rgba(245,158,11,.1)', border: '1px solid rgba(245,158,11,.3)' }}>
            <p className="text-sm text-amber-600">📝 登录后才能上榜哦</p>
          </div>
        )}

        {/* Tab 切换 */}
        <div className="flex rounded-xl p-1 mb-4" style={{ background: 'var(--surface)' }}>
          {TABS.map((tab) => (
            <button
              key={tab.key}
              onClick={() => setRankBy(tab.key)}
              className="flex-1 py-2 px-1 rounded-lg text-xs font-medium transition-all whitespace-nowrap flex flex-col items-center"
              style={rankBy === tab.key
                ? { background: 'var(--card)', color: 'var(--accent)', boxShadow: '0 1px 4px rgba(0,0,0,.08)' }
                : { color: 'var(--muted)' }}
            >
              <span className="text-sm">{tab.icon}</span>
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        {/* 内容 */}
        {loading ? (
          <div className="text-center py-16">
            <div className="animate-spin text-4xl mb-3">⏳</div>
            <p className="text-xs" style={{ color: 'var(--muted)' }}>加载排行榜...</p>
          </div>
        ) : entries.length === 0 ? (
          <div className="text-center py-16">
            <span className="text-5xl block mb-4">🏆</span>
            <p className="font-medium text-sm" style={{ color: 'var(--text-2)' }}>还没有人上榜</p>
            <p className="text-xs mt-1" style={{ color: 'var(--muted)' }}>成为第一个上榜的人吧！</p>
          </div>
        ) : (
          <>
            {entries.length >= 3 && <Podium entries={entries} rankBy={rankBy} />}
            <div className="ht-card px-1 py-1">
              {(entries.length >= 3 ? entries.slice(3) : entries).map((entry, i) => (
                <LeaderboardRow
                  key={entry.user_id}
                  entry={entry}
                  rank={(entries.length >= 3 ? 3 : 0) + i + 1}
                  rankBy={rankBy}
                  isMe={entry.user_id === user?.id}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
