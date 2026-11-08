import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useProCtx } from '../context/ProContext';
import { useApp } from '../context/AppContext';
import ProfileModal from './ProfileModal';
import PomodoroOverlay from './PomodoroOverlay';
import ShareModal from './ShareModal';
import { isTomorrow } from '../utils/countdown';

// 与小程序一致的 5 个 tab；排行/登录/分享/反馈放在顶栏
const TABS = [
  { to: '/checkin', label: '打卡', icon: '✅' },
  { to: '/habits', label: '习惯', icon: '📋' },
  { to: '/goals', label: '目标', icon: '🎯' },
  { to: '/countdowns', label: '倒数日', icon: '📅' },
  { to: '/stats', label: '统计', icon: '📊' },
];

export default function Layout() {
  const { user, getUsername, getAvatar } = useAuth();
  const { isPro, setShowPaywall } = useProCtx();
  const { state } = useApp();
  const navigate = useNavigate();
  const [showProfile, setShowProfile] = useState(false);
  const [showShare, setShowShare] = useState(false);

  // 即将到期的提醒数量（与小程序底部导航角标一致）
  const alerts =
    state.countdowns.filter((c) => c.remindEnabled && isTomorrow(c.targetDate, c.repeat)).length +
    state.goals.filter((g) => g.remindEnabled && g.endDate && isTomorrow(g.endDate) && g.status === 'active').length;

  return (
    <div className="min-h-dvh flex flex-col" style={{ background: 'var(--bg)' }}>
      {/* 顶栏：排行 / 分享 / 反馈 / 登录 */}
      <div
        className="sticky top-0 z-30"
        style={{ background: 'var(--card)', borderBottom: '1px solid var(--border)' }}
      >
        <div className="max-w-lg mx-auto flex items-center justify-between px-3 h-12">
          <button onClick={() => navigate('/checkin')} className="flex items-center gap-1.5">
            <span className="text-lg">✅</span>
            <span className="text-sm font-bold" style={{ color: 'var(--text)' }}>打卡番茄钟</span>
          </button>

          <div className="flex items-center gap-1">
            <button
              onClick={() => navigate('/leaderboard')}
              className="ht-btn !px-2 !py-1 !text-[11px]"
              title="排行榜"
            >
              🏆 排行
            </button>
            <button onClick={() => setShowShare(true)} className="ht-btn !px-2 !py-1 !text-[11px]" title="分享">
              📤 分享
            </button>
            <button onClick={() => navigate('/feedback')} className="ht-btn !px-2 !py-1 !text-[11px]" title="反馈">
              💬 反馈
            </button>
            {!isPro && (
              <button onClick={() => setShowPaywall(true)} className="text-[11px] px-2 py-1 rounded-full bg-amber-100 text-amber-700 font-medium">
                ⭐ Pro
              </button>
            )}
            {user ? (
              <button onClick={() => setShowProfile(!showProfile)} className="flex items-center gap-1.5 ml-1">
                {(getAvatar().startsWith('data:') || getAvatar().startsWith('http')) ? (
                  <img src={getAvatar()} className="w-7 h-7 rounded-full object-cover ring-2 ring-[var(--accent-border)]" />
                ) : (
                  <span className="text-lg">{getAvatar()}</span>
                )}
                <span className="text-xs font-semibold max-w-[68px] truncate" style={{ color: 'var(--text)' }}>
                  {getUsername()}
                </span>
              </button>
            ) : (
              <button onClick={() => navigate('/auth')} className="text-xs font-medium px-2 py-1 ml-1" style={{ color: 'var(--accent)' }}>
                登录
              </button>
            )}
          </div>
        </div>
      </div>

      {showShare && <ShareModal open={showShare} onClose={() => setShowShare(false)} />}
      {showProfile && <ProfileModal user={user} isPro={isPro} onClose={() => setShowProfile(false)} />}

      <main className="flex-1 pb-20">
        <Outlet />
      </main>
      <PomodoroOverlay />

      {/* 底部 5 tab */}
      <nav
        className="fixed bottom-0 inset-x-0 z-30"
        style={{ background: 'var(--card)', borderTop: '1px solid var(--border)' }}
      >
        <div className="max-w-lg mx-auto flex justify-around py-1">
          {TABS.map((tab) => (
            <NavLink
              key={tab.to}
              to={tab.to}
              end={tab.to !== '/habits'}
              className={({ isActive }) =>
                `relative flex flex-col items-center py-1.5 px-2 text-[10px] gap-0.5 transition-colors ${
                  isActive ? 'font-semibold' : ''
                }`
              }
              style={({ isActive }) => ({ color: isActive ? 'var(--accent)' : 'var(--muted)' })}
            >
              <span className="text-base leading-none">{tab.icon}</span>
              <span>{tab.label}</span>
              {tab.to === '/countdowns' && alerts > 0 && (
                <span className="absolute top-0.5 right-1 min-w-[15px] h-[15px] px-1 rounded-full bg-red-500 text-white text-[9px] leading-[15px] text-center">
                  {alerts > 99 ? '99+' : alerts}
                </span>
              )}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
