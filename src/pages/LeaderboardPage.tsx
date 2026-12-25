import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import { resolveWeekStartsOn } from '../config/app';
import { useI18n } from '../i18n';
import { UiIcon, type UiIconName } from '../components/AppIcon';
import {
  fetchLeaderboard,
  type LeaderboardEntry,
  type RankBy,
} from '../utils/leaderboardSync';

// ── 排名徽章 ───────────────────────────────────
function RankBadge({ rank }: { rank: number }) {
  if (rank === 1) {
    return (
      <span
        className="w-7 h-7 rounded-full flex items-center justify-center"
        style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
      >
        <UiIcon name="trophy" size={14} />
      </span>
    );
  }
  if (rank === 2 || rank === 3) {
    return (
      <span
        className="w-7 h-7 rounded-full flex items-center justify-center border"
        style={{
          background: 'var(--accent-soft)',
          color: 'var(--accent)',
          borderColor: 'var(--accent-border)',
        }}
      >
        <UiIcon name="award" size={14} />
      </span>
    );
  }
  return (
    <span
      className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold ht-num"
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
  return (
    <span
      className={`${size} rounded-full flex items-center justify-center text-xs font-bold shrink-0`}
      style={{ background: 'var(--surface)', color: 'var(--text-2)', border: '1px solid var(--border)' }}
    >
      {entry.avatar_emoji || entry.display_name.slice(0, 1).toUpperCase()}
    </span>
  );
}

// ── 领奖台 ───────────────────────────────────
function Podium({ entries, rankBy }: { entries: LeaderboardEntry[]; rankBy: RankBy }) {
  const { t } = useI18n();
  const order = [
    { entry: entries[1], rank: 2, height: 'h-16' },
    { entry: entries[0], rank: 1, height: 'h-24' },
    { entry: entries[2], rank: 3, height: 'h-12' },
  ];
  return (
    <div className="ht-card flex items-end justify-center gap-2.5 px-4 pt-5 pb-0 mb-4 overflow-hidden">
      {order.map(({ entry, rank, height }, i) => {
        if (!entry) return <div key={i} className="flex-1" />;
        const minutes = entry[rankBy] ?? 0;
        const isTop = rank === 1;
        return (
          <div key={entry.user_id} className="flex-1 flex flex-col items-center min-w-0">
            <Avatar entry={entry} size={isTop ? 'w-12 h-12' : 'w-9 h-9'} />
            <div className="text-xs font-medium mt-1.5 truncate max-w-full" style={{ color: 'var(--text)' }}>
              {entry.display_name}
            </div>
            <div className="text-[10px] ht-num" style={{ color: 'var(--muted)' }}>
              {t('leaderboard.minsLabel', { minutes })}
            </div>
            <div
              className={`w-full ${height} mt-2 rounded-t-xl flex flex-col items-center justify-start pt-2 border-t border-x`}
              style={
                isTop
                  ? {
                      background: 'var(--accent)',
                      color: 'var(--accent-fg)',
                      borderColor: 'var(--accent)',
                    }
                  : {
                      background: 'var(--surface)',
                      color: 'var(--text-2)',
                      borderColor: 'var(--border)',
                    }
              }
            >
              <UiIcon name={isTop ? 'trophy' : 'award'} size={isTop ? 18 : 15} />
              <span className="ht-num text-[10px] font-bold mt-0.5">{rank}</span>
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
  const { t } = useI18n();
  const periodCheckins = Number(entry[getCheckinField(rankBy)] ?? 0);
  const focusMinutes = entry[rankBy] ?? 0;

  return (
    <div
      className="flex items-center gap-3 px-2.5 py-2.5 rounded-xl"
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
            <span
              className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded-full font-semibold"
              style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
            >
              {t('leaderboard.meBadge')}
            </span>
          )}
        </span>
        <span className="text-[10px] ht-num" style={{ color: 'var(--muted)' }}>
          {t('leaderboard.rowMeta', { minutes: focusMinutes, checkins: periodCheckins })}
        </span>
      </div>
      <div className="text-right shrink-0">
        <span className="ht-display ht-num text-base font-bold" style={{ color: 'var(--accent)' }}>
          {focusMinutes}
          <span className="text-[10px] font-normal ml-0.5" style={{ color: 'var(--muted)' }}>
            {t('leaderboard.minsSuffix')}
          </span>
        </span>
      </div>
    </div>
  );
}

// ── 页面主体 ──────────────────────────────────
export default function LeaderboardPage() {
  const { user } = useAuth();
  const { state } = useApp();
  const { t, lang } = useI18n();
  const weekStartsOn = resolveWeekStartsOn(state.settings?.weekStartsOn, lang);
  const [rankBy, setRankBy] = useState<RankBy>('daily_pomodoro');
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const tabs: { key: RankBy; label: string; icon: UiIconName }[] = [
    { key: 'daily_pomodoro',   label: t('leaderboard.tabDaily'),   icon: 'sun' },
    { key: 'weekly_pomodoro',  label: t('leaderboard.tabWeekly'),  icon: 'flame' },
    { key: 'monthly_pomodoro', label: t('leaderboard.tabMonthly'), icon: 'calendar' },
    { key: 'total_pomodoro',   label: t('leaderboard.tabTotal'),   icon: 'gem' },
  ];

  const load = useCallback(async () => {
    setLoading(true);
    const data = await fetchLeaderboard(rankBy, 50, weekStartsOn);
    setEntries(data);
    setLoading(false);
  }, [rankBy, weekStartsOn]);

  useEffect(() => {
    load();
    const timer = setInterval(load, 30000);
    return () => clearInterval(timer);
  }, [load]);

  return (
    <div className="ht-page">
      <div className="ht-wrap">
        <div className="flex items-center justify-between mb-1">
          <h1 className="ht-title ht-display">{t('leaderboard.title')}</h1>
        </div>
        <p className="ht-sub mb-4">{t('leaderboard.subtitle')}</p>

        {!user && (
          <div
            className="ht-card p-3.5 text-center mb-4"
            style={{
              background: 'var(--accent-soft)',
              borderColor: 'var(--accent-border)',
            }}
          >
            <p className="text-xs font-medium" style={{ color: 'var(--accent)' }}>
              {t('leaderboard.loginPrompt')}
            </p>
          </div>
        )}

        <div className="flex rounded-2xl p-1 mb-4" style={{ background: 'var(--surface)' }}>
          {tabs.map((tab) => {
            const active = rankBy === tab.key;
            return (
              <button
                key={tab.key}
                onClick={() => setRankBy(tab.key)}
                className="flex-1 py-2 px-1 rounded-xl text-xs font-medium transition-all whitespace-nowrap flex flex-col items-center gap-1"
                style={
                  active
                    ? {
                        background: 'var(--card-solid)',
                        color: 'var(--accent)',
                        boxShadow: 'var(--shadow-card)',
                        fontWeight: 600,
                      }
                    : { color: 'var(--muted)' }
                }
              >
                <UiIcon name={tab.icon} size={15} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {loading ? (
          <div className="text-center py-16 flex flex-col items-center gap-3">
            <div
              className="w-10 h-10 rounded-full border-2 animate-spin"
              style={{ borderColor: 'var(--surface-2)', borderTopColor: 'var(--accent)' }}
            />
            <p className="text-xs" style={{ color: 'var(--muted)' }}>{t('leaderboard.loading')}</p>
          </div>
        ) : entries.length === 0 ? (
          <div className="ht-card py-14 px-4 text-center flex flex-col items-center gap-2">
            <div
              className="w-14 h-14 rounded-2xl flex items-center justify-center mb-1"
              style={{ background: 'var(--surface)', color: 'var(--accent)', border: '1px solid var(--border)' }}
            >
              <UiIcon name="trophy" size={26} />
            </div>
            <p className="font-semibold text-sm" style={{ color: 'var(--text)' }}>{t('leaderboard.emptyTitle')}</p>
            <p className="text-xs" style={{ color: 'var(--muted)' }}>{t('leaderboard.emptyDesc')}</p>
          </div>
        ) : (
          <>
            {entries.length >= 3 && <Podium entries={entries} rankBy={rankBy} />}
            <div className="ht-card p-1.5 space-y-0.5">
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
