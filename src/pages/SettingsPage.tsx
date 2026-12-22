// 设置中心：外观与主题 / 音效震动 / 专注防熄屏 / 每周起始日 / 语言实时切换 / 云同步联动

import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { resolveWeekStartsOn } from '../config/app';
import { useI18n } from '../i18n';
import { isWakeLockSupported } from '../hooks/useWakeLock';
import { COLOR_THEMES, getColorThemeDisplay } from '../utils/theme';
import { UiIcon, type UiIconName } from '../components/AppIcon';
import type { AppLanguage, ColorTheme, ThemeMode, WeekStartDay } from '../types';

function ToggleSwitch({
  checked,
  onChange,
  ariaLabel,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  ariaLabel: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={() => onChange(!checked)}
      className="relative w-12 h-7 rounded-full shrink-0 transition-colors"
      style={{ background: checked ? 'var(--accent)' : 'var(--surface-2)' }}
    >
      <span
        className={`absolute top-0.5 w-6 h-6 rounded-full bg-white shadow transition-all ${
          checked ? 'left-5' : 'left-0.5'
        }`}
      />
    </button>
  );
}

export default function SettingsPage() {
  const { state, updateSettings, syncStatus } = useApp();
  const { user } = useAuth();
  const { t, lang, setLang } = useI18n();
  const navigate = useNavigate();

  const settings = state.settings || {};
  const themeMode: ThemeMode = settings.theme ?? 'system';
  const colorTheme: ColorTheme = settings.colorTheme ?? 'cream';
  const soundEnabled = settings.soundEnabled !== false;
  const hapticEnabled = settings.hapticEnabled !== false;
  const keepScreenOn = settings.keepScreenOn === true;
  const weekStartsOn: WeekStartDay = resolveWeekStartsOn(settings.weekStartsOn, lang);
  const todayGroupByTime = settings.todayGroupByTime === true;
  const language: AppLanguage = lang;
  const wakeLockAvailable = isWakeLockSupported();

  const syncBadgeText = !user
    ? t('settings.syncLocalOnly')
    : syncStatus === 'syncing'
      ? t('settings.syncSyncing')
      : syncStatus === 'error'
        ? t('settings.syncRetry')
        : t('settings.syncDone');

  const handleLanguageChange = (next: AppLanguage) => {
    setLang(next);
    updateSettings({ language: next });
  };

  const serviceLinks: { icon: UiIconName; title: string; sub: string; to: string }[] = [
    { icon: 'cloud', title: t('settings.linkBackupTitle'), sub: t('settings.linkBackupSub'), to: '/backup' },
    { icon: 'focus', title: t('settings.linkPomoTitle'), sub: t('settings.linkPomoSub'), to: '/pomodoro' },
    { icon: 'feedback', title: t('settings.linkFeedbackTitle'), sub: t('settings.linkFeedbackSub'), to: '/feedback' },
    { icon: 'lock', title: t('settings.linkPrivacyTitle'), sub: t('settings.linkPrivacySub'), to: '/privacy' },
  ];

  return (
    <div className="ht-page">
      <div className="ht-wrap">
        <div className="flex items-center justify-between mb-3">
          <button
            onClick={() => {
              if ((window.history.state as { idx?: number } | null)?.idx) navigate(-1);
              else navigate('/checkin');
            }}
            className="inline-flex items-center gap-1 text-sm font-medium"
            style={{ color: 'var(--text-2)' }}
          >
            <UiIcon name="chevron-left" size={16} />
            {t('common.back')}
          </button>
          <span
            className="text-[11px] px-2.5 py-1 rounded-full font-medium"
            style={{
              background: user ? 'var(--accent-soft)' : 'var(--surface)',
              color: user ? 'var(--accent)' : 'var(--muted)',
              border: `1px solid ${user ? 'var(--accent-border)' : 'var(--border)'}`,
            }}
          >
            {syncBadgeText}
          </span>
        </div>

        <h1 className="ht-title mb-1">{t('settings.title')}</h1>
        <p className="ht-sub mb-4">{t('settings.subtitle')}</p>

        {/* 1. 外观与主题 */}
        <div className="ht-card p-4 mb-3">
          <h2 className="text-sm font-bold mb-3" style={{ color: 'var(--text)' }}>
            {t('settings.appearanceTitle')}
          </h2>

          {/* 浅/深/系统 */}
          <div className="grid grid-cols-3 gap-2 mb-4">
            {(
              [
                { key: 'system' as const, label: t('settings.modeSystem') },
                { key: 'light' as const, label: t('settings.modeLight') },
                { key: 'dark' as const, label: t('settings.modeDark') },
              ]
            ).map((opt) => {
              const active = themeMode === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => updateSettings({ theme: opt.key })}
                  className="py-2 rounded-xl text-xs font-semibold border transition-colors"
                  style={
                    active
                      ? { background: 'var(--accent)', color: 'var(--accent-fg)', borderColor: 'var(--accent)' }
                      : { background: 'var(--surface)', color: 'var(--text-2)', borderColor: 'var(--border)' }
                  }
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {/* 4 套主题配色 */}
          <div className="grid grid-cols-2 gap-2.5">
            {COLOR_THEMES.map((themeOpt) => {
              const active = colorTheme === themeOpt.id;
              const display = getColorThemeDisplay(themeOpt.id, lang);
              return (
                <button
                  key={themeOpt.id}
                  type="button"
                  onClick={() => updateSettings({ colorTheme: themeOpt.id })}
                  className="p-3 rounded-xl border text-left transition-all"
                  style={{
                    background: active ? 'var(--accent-soft)' : 'var(--surface)',
                    borderColor: active ? 'var(--accent)' : 'var(--border)',
                  }}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="w-5 h-5 rounded-full border border-black/15"
                        style={{ background: themeOpt.paperSwatch }}
                      />
                      <span
                        className="w-3.5 h-3.5 rounded-full"
                        style={{ background: themeOpt.accentSwatch }}
                      />
                    </div>
                    {active && (
                      <UiIcon name="check" size={14} strokeWidth={2.4} className="text-[var(--accent)]" />
                    )}
                  </div>
                  <div className="text-xs font-semibold" style={{ color: 'var(--text)' }}>
                    {display.name}
                  </div>
                  <div className="text-[10px] mt-0.5" style={{ color: 'var(--muted)' }}>
                    {display.desc}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. 交互与专注体验 */}
        <div className="ht-card p-4 mb-3 space-y-4">
          <h2 className="text-sm font-bold" style={{ color: 'var(--text)' }}>
            {t('settings.experienceTitle')}
          </h2>

          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-medium" style={{ color: 'var(--text)' }}>{t('settings.soundTitle')}</div>
              <p className="text-[11px] mt-0.5" style={{ color: 'var(--muted)' }}>
                {t('settings.soundDesc')}
              </p>
            </div>
            <ToggleSwitch
              checked={soundEnabled}
              onChange={(next) => updateSettings({ soundEnabled: next })}
              ariaLabel={t('settings.soundTitle')}
            />
          </div>

          <div className="pt-3 border-t border-[var(--border)] flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-medium" style={{ color: 'var(--text)' }}>{t('settings.hapticTitle')}</div>
              <p className="text-[11px] mt-0.5" style={{ color: 'var(--muted)' }}>
                {t('settings.hapticDesc')}
              </p>
            </div>
            <ToggleSwitch
              checked={hapticEnabled}
              onChange={(next) => updateSettings({ hapticEnabled: next })}
              ariaLabel={t('settings.hapticTitle')}
            />
          </div>

          <div className="pt-3 border-t border-[var(--border)] flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-medium" style={{ color: 'var(--text)' }}>
                {t('settings.wakeLockTitle')}
              </div>
              <p className="text-[11px] mt-0.5" style={{ color: 'var(--muted)' }}>
                {wakeLockAvailable
                  ? t('settings.wakeLockDescOk')
                  : t('settings.wakeLockDescUnsupported')}
              </p>
            </div>
            <ToggleSwitch
              checked={keepScreenOn}
              onChange={(next) => updateSettings({ keepScreenOn: next })}
              ariaLabel={t('settings.wakeLockTitle')}
            />
          </div>
        </div>

        {/* 3. 日历与视图 */}
        <div className="ht-card p-4 mb-3 space-y-4">
          <h2 className="text-sm font-bold" style={{ color: 'var(--text)' }}>
            {t('settings.calendarTitle')}
          </h2>

          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-sm font-medium shrink-0" style={{ color: 'var(--text)' }}>
                {t('settings.weekStartLabel')}
              </span>
              <span className="text-[11px] truncate" style={{ color: 'var(--muted)' }}>
                {t('settings.weekStartHint')}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { key: 'monday' as const, label: t('settings.weekStartMon') },
                  { key: 'sunday' as const, label: t('settings.weekStartSun') },
                ]
              ).map((opt) => {
                const active = weekStartsOn === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => updateSettings({ weekStartsOn: opt.key })}
                    className="py-2 rounded-xl text-xs font-semibold border transition-colors"
                    style={
                      active
                        ? { background: 'var(--accent)', color: 'var(--accent-fg)', borderColor: 'var(--accent)' }
                        : { background: 'var(--surface)', color: 'var(--text-2)', borderColor: 'var(--border)' }
                    }
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-3 border-t border-[var(--border)] flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-medium" style={{ color: 'var(--text)' }}>
                {t('settings.groupByTimeTitle')}
              </div>
              <p className="text-[11px] mt-0.5" style={{ color: 'var(--muted)' }}>
                {t('settings.groupByTimeDesc')}
              </p>
            </div>
            <ToggleSwitch
              checked={todayGroupByTime}
              onChange={(next) => updateSettings({ todayGroupByTime: next })}
              ariaLabel={t('settings.groupByTimeTitle')}
            />
          </div>
        </div>

        {/* 4. 语言偏好（实时热切换） */}
        <div className="ht-card p-4 mb-3">
          <h2 className="text-sm font-bold mb-2.5" style={{ color: 'var(--text)' }}>
            {t('settings.languageTitle')}
          </h2>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { key: 'zh-CN' as const, label: '简体中文' },
                { key: 'en' as const, label: 'English' },
              ]
            ).map((opt) => {
              const active = language === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => handleLanguageChange(opt.key)}
                  className="py-2 rounded-xl text-xs font-semibold border transition-colors"
                  style={
                    active
                      ? { background: 'var(--accent)', color: 'var(--accent-fg)', borderColor: 'var(--accent)' }
                      : { background: 'var(--surface)', color: 'var(--text-2)', borderColor: 'var(--border)' }
                  }
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <p className="text-[11px] mt-2 leading-relaxed" style={{ color: 'var(--muted)' }}>
            {t('settings.languageHint')}
          </p>
        </div>

        {/* 5. 常用服务与联动入口 */}
        <div className="ht-card overflow-hidden mb-4">
          {serviceLinks.map((item, idx) => (
            <button
              key={item.to}
              type="button"
              onClick={() => navigate(item.to)}
              className={`w-full flex items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-[var(--surface)] ${
                idx > 0 ? 'border-t border-[var(--border)]' : ''
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                  style={{ background: 'var(--surface)', color: 'var(--text-2)', border: '1px solid var(--border)' }}
                >
                  <UiIcon name={item.icon} size={16} />
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-medium truncate" style={{ color: 'var(--text)' }}>
                    {item.title}
                  </div>
                  <div className="text-[11px] truncate" style={{ color: 'var(--muted)' }}>
                    {item.sub}
                  </div>
                </div>
              </div>
              <UiIcon name="chevron-right" size={16} className="shrink-0 opacity-45" />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
