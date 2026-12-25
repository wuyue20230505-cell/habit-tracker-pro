import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import { useI18n } from '../i18n';
import ProfileModal from './ProfileModal';
import PomodoroOverlay from './PomodoroOverlay';
import ShareModal from './ShareModal';
import { UiIcon, type UiIconName } from './AppIcon';
import { isTomorrow } from '../utils/countdown';

export default function Layout() {
  const { user, getUsername, getAvatar } = useAuth();
  const { state } = useApp();
  const { t } = useI18n();
  const navigate = useNavigate();
  const [showProfile, setShowProfile] = useState(false);
  const [showShare, setShowShare] = useState(false);

  const tabs: { to: string; label: string; icon: UiIconName }[] = [
    { to: '/checkin', label: t('nav.checkin'), icon: 'checkin' },
    { to: '/habits', label: t('nav.habits'), icon: 'habits' },
    { to: '/goals', label: t('nav.goals'), icon: 'goals' },
    { to: '/countdowns', label: t('nav.countdowns'), icon: 'countdowns' },
    { to: '/stats', label: t('nav.stats'), icon: 'stats' },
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

  const isFocusing = Boolean(state.activePomodoro);

  return (
    <div className="min-h-dvh flex flex-col relative" style={{ background: 'var(--bg)' }}>
      <div className="ht-paper-grain" aria-hidden="true" />
      {/* 极简毛玻璃顶栏：左侧专注胶囊 / 右侧轻图标按钮 + 账号 */}
      <header
        className="sticky top-0 z-30 ht-bar-glass"
        style={{ borderBottom: '1px solid var(--border)' }}
      >
        <div className="max-w-lg mx-auto flex items-center justify-between px-4 h-14 gap-2">
          <button
            onClick={() => navigate(isFocusing ? '/pomodoro-timer' : '/pomodoro')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold shrink-0 transition-all"
            style={
              isFocusing
                ? {
                    background: 'var(--accent)',
                    color: 'var(--accent-fg)',
                  }
                : {
                    background: 'var(--surface)',
                    color: 'var(--text)',
                    border: '1px solid var(--border)',
                  }
            }
            title={isFocusing ? t('nav.focusTitleActive') : t('nav.focusTitleIdle')}
          >
            {isFocusing && (
              <span
                className="w-1.5 h-1.5 rounded-full animate-pulse"
                style={{ background: 'currentColor' }}
              />
            )}
            <UiIcon
              name={state.activePomodoro?.mode === 'stopwatch' ? 'stopwatch' : 'focus'}
              size={14}
              strokeWidth={2}
            />
            <span>{isFocusing ? t('nav.focusing') : t('nav.focus')}</span>
          </button>

          <div className="flex items-center gap-1">
            <button
              onClick={() => setShowShare(true)}
              className="ht-icon-btn"
              title={t('nav.share')}
              aria-label={t('nav.share')}
            >
              <UiIcon name="share" size={17} />
            </button>
            <button
              onClick={() => navigate('/settings')}
              className="ht-icon-btn"
              title={t('nav.settingsTitle')}
              aria-label={t('nav.settingsTitle')}
            >
              <UiIcon name="settings" size={17} />
            </button>
            {user ? (
              <button
                onClick={() => setShowProfile(!showProfile)}
                className="flex items-center gap-1.5 pl-1.5 pr-2 py-1 rounded-full ml-0.5"
                style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}
              >
                {getAvatar().startsWith('data:') || getAvatar().startsWith('http') ? (
                  <img
                    src={getAvatar()}
                    alt=""
                    className="w-5 h-5 rounded-full object-cover"
                  />
                ) : (
                  <span
                    className="w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold"
                    style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                  >
                    {getUsername().slice(0, 1).toUpperCase()}
                  </span>
                )}
                <span className="text-[11px] font-semibold max-w-[56px] truncate" style={{ color: 'var(--text)' }}>
                  {getUsername()}
                </span>
              </button>
            ) : (
              <button
                onClick={() => navigate('/auth')}
                className="text-xs font-semibold px-2.5 py-1.5 rounded-lg ml-0.5"
                style={{ color: 'var(--accent)', background: 'var(--accent-soft)' }}
              >
                {t('nav.login')}
              </button>
            )}
          </div>
        </div>
      </header>

      {showShare && <ShareModal open={showShare} onClose={() => setShowShare(false)} />}
      {showProfile && <ProfileModal user={user} onClose={() => setShowProfile(false)} />}

      <main className="flex-1 pb-28 relative z-[2]">
        <Outlet />
      </main>
      <PomodoroOverlay />

      {/* 底部 5 Tab：Apple C 悬浮毛玻璃药丸胶囊底栏 */}
      <nav
        className="fixed left-1/2 -translate-x-1/2 z-30 w-[calc(100%-1.5rem)] max-w-[460px] rounded-full ht-floating-nav px-1.5 py-1.5"
        style={{ bottom: 'calc(0.75rem + env(safe-area-inset-bottom, 0px))' }}
      >
        <div className="flex items-center justify-around">
          {tabs.map((tab) => {
            const badge = badgeForTab(tab.to);
            return (
              <NavLink
                key={tab.to}
                to={tab.to}
                className="relative flex-1 flex flex-col items-center justify-center py-1.5 px-1.5 rounded-full text-[10px] gap-1 transition-all"
                style={({ isActive }) => ({
                  color: isActive ? 'var(--accent)' : 'var(--muted)',
                  background: isActive ? 'var(--accent-soft)' : 'transparent',
                  fontWeight: isActive ? 600 : 500,
                })}
              >
                {({ isActive }) => (
                  <>
                    <UiIcon name={tab.icon} size={19} strokeWidth={isActive ? 2.15 : 1.75} />
                    <span className="leading-none">{tab.label}</span>
                    {badge > 0 && (
                      <span
                        className="absolute top-0.5 right-2 min-w-[15px] h-[15px] px-1 rounded-full text-[9px] leading-[15px] text-center font-semibold"
                        style={{ background: 'var(--red)', color: '#fff' }}
                      >
                        {badge > 99 ? '99+' : badge}
                      </span>
                    )}
                  </>
                )}
              </NavLink>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
