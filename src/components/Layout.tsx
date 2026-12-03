import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import { useI18n } from '../i18n';
import ProfileModal from './ProfileModal';
import PomodoroOverlay from './PomodoroOverlay';
import ShareModal from './ShareModal';
import { isTomorrow } from '../utils/countdown';

export default function Layout() {
  const { user, getUsername, getAvatar } = useAuth();
  const { state } = useApp();
  const { t } = useI18n();
  const navigate = useNavigate();
  const [showProfile, setShowProfile] = useState(false);
  const [showShare, setShowShare] = useState(false);

  const tabs = [
    { to: '/checkin', label: t('nav.checkin'), icon: '✅' },
    { to: '/habits', label: t('nav.habits'), icon: '📋' },
    { to: '/goals', label: t('nav.goals'), icon: '🎯' },
    { to: '/countdowns', label: t('nav.countdowns'), icon: '📅' },
    { to: '/stats', label: t('nav.stats'), icon: '📊' },
  ];

  // 目标与倒数日提醒角标分别挂到对应 Tab，不再错挂在一起
  const goalAlerts = state.goals.filter(
    (g) => g.remindEnabled && g.endDate && isTomorrow(g.endDate) && g.status === 'active',
  ).length;
  const countdownAlerts = state.countdowns.filter(
    (c) => c.remindEnabled && isTomorrow(c.targetDate, c.repeat, c.calendarType),
  ).length;

  const badgeForTab = (to: string): number => {
    if (to === '/goals') return goalAlerts;
    if (to === '/countdowns') return countdownAlerts;
    return 0;
  };

  return (
    <div className="min-h-dvh flex flex-col" style={{ background: 'var(--bg)' }}>
      {/* 顶栏：左侧自由番茄钟快捷入口 / 右侧分享、反馈、设置、登录 */}
      <div
        className="sticky top-0 z-30"
        style={{ background: 'var(--card)', borderBottom: '1px solid var(--border)' }}
      >
        <div className="max-w-lg mx-auto flex items-center justify-between px-3 h-12 gap-1.5">
          <button
            onClick={() => navigate(state.activePomodoro ? '/pomodoro-timer' : '/pomodoro')}
            className="ht-btn !px-2 !py-1 !text-[11px] flex items-center gap-1 shrink-0"
            style={
              state.activePomodoro
                ? {
                    background: 'var(--accent-soft)',
                    color: 'var(--accent)',
                    borderColor: 'var(--accent-border)',
                  }
                : undefined
            }
            title={state.activePomodoro ? t('nav.focusTitleActive') : t('nav.focusTitleIdle')}
          >
            <span>{state.activePomodoro?.mode === 'stopwatch' ? '⏱️' : '🍅'}</span>
            <span>{state.activePomodoro ? t('nav.focusing') : t('nav.focus')}</span>
          </button>

          <div className="flex items-center gap-1">
            <button onClick={() => setShowShare(true)} className="ht-btn !px-2 !py-1 !text-[11px]" title={t('nav.share')} aria-label={t('nav.share')}>
              📤<span className="hidden sm:inline ml-0.5">{t('nav.share')}</span>
            </button>
            <button onClick={() => navigate('/feedback')} className="ht-btn !px-2 !py-1 !text-[11px]" title={t('nav.feedbackTitle')} aria-label={t('nav.feedbackTitle')}>
              💬<span className="hidden sm:inline ml-0.5">{t('nav.feedback')}</span>
            </button>
            <button onClick={() => navigate('/settings')} className="ht-btn !px-2 !py-1 !text-[11px]" title={t('nav.settingsTitle')} aria-label={t('nav.settingsTitle')}>
              ⚙️<span className="hidden sm:inline ml-0.5">{t('nav.settings')}</span>
            </button>
            {user ? (
              <button onClick={() => setShowProfile(!showProfile)} className="flex items-center gap-1.5 ml-1">
                {(getAvatar().startsWith('data:') || getAvatar().startsWith('http')) ? (
                  <img src={getAvatar()} alt="" className="w-7 h-7 rounded-full object-cover ring-2 ring-[var(--accent-border)]" />
                ) : (
                  <span className="text-lg">{getAvatar()}</span>
                )}
                <span className="text-xs font-semibold max-w-[64px] truncate" style={{ color: 'var(--text)' }}>
                  {getUsername()}
                </span>
              </button>
            ) : (
              <button onClick={() => navigate('/auth')} className="text-xs font-medium px-2 py-1 ml-0.5" style={{ color: 'var(--accent)' }}>
                {t('nav.login')}
              </button>
            )}
          </div>
        </div>
      </div>

      {showShare && <ShareModal open={showShare} onClose={() => setShowShare(false)} />}
      {showProfile && <ProfileModal user={user} onClose={() => setShowProfile(false)} />}

      <main className="flex-1 pb-20">
        <Outlet />
      </main>
      <PomodoroOverlay />

      {/* 底部 5 tab（不传 end，使 /goals/:id 和 /countdowns/:id 等详情页也保持父 Tab 高亮） */}
      <nav
        className="fixed bottom-0 inset-x-0 z-30"
        style={{ background: 'var(--card)', borderTop: '1px solid var(--border)' }}
      >
        <div className="max-w-lg mx-auto flex justify-around py-1">
          {tabs.map((tab) => {
            const badge = badgeForTab(tab.to);
            return (
              <NavLink
                key={tab.to}
                to={tab.to}
                className={({ isActive }) =>
                  `relative flex flex-col items-center py-1.5 px-2 text-[10px] gap-0.5 transition-colors ${
                    isActive ? 'font-semibold' : ''
                  }`
                }
                style={({ isActive }) => ({ color: isActive ? 'var(--accent)' : 'var(--muted)' })}
              >
                <span className="text-base leading-none">{tab.icon}</span>
                <span>{tab.label}</span>
                {badge > 0 && (
                  <span className="absolute top-0.5 right-1 min-w-[15px] h-[15px] px-1 rounded-full bg-red-500 text-white text-[9px] leading-[15px] text-center">
                    {badge > 99 ? '99+' : badge}
                  </span>
                )}
              </NavLink>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
