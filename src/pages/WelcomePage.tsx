import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { APP_EDITION, getAppName } from '../config/app';
import { useApp } from '../context/AppContext';
import { useI18n } from '../i18n';
import { getMascotImagePath } from '../config/focusMascotConfig';
import DownloadModal from '../components/DownloadModal';
import { UiIcon, type UiIconName } from '../components/AppIcon';

export default function WelcomePage() {
  const navigate = useNavigate();
  const { updateSettings } = useApp();
  const { t, lang, isEn, setLang } = useI18n();
  const [showDownload, setShowDownload] = useState(false);
  const [showFeatures, setShowFeatures] = useState(false);

  const toggleLanguage = () => {
    const next = isEn ? 'zh-CN' : 'en';
    setLang(next);
    updateSettings({ language: next });
  };

  const features: { icon: UiIconName; title: string; desc: string; tint: string }[] = [
    { icon: 'checkin', title: t('welcome.feat.habitTitle'), desc: t('welcome.feat.habitDesc'), tint: '#c8553d' },
    { icon: 'focus', title: t('welcome.feat.pomoTitle'), desc: t('welcome.feat.pomoDesc'), tint: '#d97736' },
    { icon: 'stats', title: t('welcome.feat.statsTitle'), desc: t('welcome.feat.statsDesc'), tint: '#2f6f51' },
    {
      icon: 'headphones',
      title: t('welcome.feat.musicTitle'),
      desc: APP_EDITION === 'en' ? t('welcome.feat.musicDescEn') : t('welcome.feat.musicDescCn'),
      tint: '#6366f1',
    },
    { icon: 'cloud', title: t('welcome.feat.syncTitle'), desc: t('welcome.feat.syncDesc'), tint: '#3b82f6' },
    { icon: 'lock', title: t('welcome.feat.privacyTitle'), desc: t('welcome.feat.privacyDesc'), tint: '#e07a5f' },
  ];

  return (
    <div className="ht-page min-h-dvh flex flex-col items-center justify-center px-5 py-12 relative overflow-hidden">
      <div className="ht-paper-grain" aria-hidden="true" />

      {/* Warm diffused ambient aura */}
      <div
        className="pointer-events-none absolute -top-28 left-1/2 -translate-x-1/2 w-[30rem] h-[30rem] rounded-full blur-3xl opacity-80"
        style={{ background: 'var(--accent-soft)' }}
      />

      {/* Top-right frosted language switcher */}
      <button
        type="button"
        onClick={toggleLanguage}
        className="ht-floating-nav fixed top-4 right-4 z-20 px-3 py-1 rounded-full text-xs font-medium transition-all"
        style={{ color: 'var(--text-2)' }}
      >
        {isEn ? '中文' : 'EN'}
      </button>

      {/* Editorial Cover Content */}
      <div className="relative z-10 w-full max-w-xs flex flex-col items-center text-center">
        {/* Soft frosted medallion with original floating study cat */}
        <div
          className="ht-card w-44 h-44 rounded-[2.25rem] flex items-center justify-center p-4 mb-7 relative"
          style={{ background: 'var(--card)' }}
        >
          <div
            className="pointer-events-none absolute inset-5 rounded-full blur-2xl"
            style={{ background: 'rgba(242, 201, 107, 0.24)' }}
          />
          <img
            src={getMascotImagePath('focused', 'webp')}
            alt=""
            draggable={false}
            className="relative z-[1] w-full h-full object-contain ht-soft-float drop-shadow-[0_12px_20px_rgba(31,29,26,0.14)]"
          />
        </div>

        <h1
          className="ht-display text-[30px] font-bold tracking-tight leading-tight"
          style={{ color: 'var(--text)' }}
        >
          {getAppName(lang)}
        </h1>
        <p className="text-xs sm:text-[13px] mt-2 leading-relaxed max-w-[260px]" style={{ color: 'var(--muted)' }}>
          {t('welcome.tagline')}
        </p>

        {/* Action stack */}
        <div className="flex flex-col gap-2.5 w-full mt-8">
          <button
            type="button"
            onClick={() => navigate('/checkin')}
            className="ht-btn-primary w-full !py-3.5 !rounded-2xl !text-sm shadow-sm"
          >
            {t('welcome.start')}
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setShowFeatures(true)}
              className="ht-card !rounded-xl py-2.5 text-xs font-medium transition-colors"
              style={{ color: 'var(--text-2)' }}
            >
              {t('welcome.learnMore')}
            </button>
            <button
              type="button"
              onClick={() => setShowDownload(true)}
              className="ht-card !rounded-xl py-2.5 text-xs font-medium transition-colors"
              style={{ color: 'var(--text-2)' }}
            >
              {t('welcome.installApp')}
            </button>
          </div>

          <button
            type="button"
            onClick={() => navigate('/auth')}
            className="ht-btn w-full !py-2.5 !rounded-xl !text-sm font-medium"
          >
            {t('welcome.loginRegister')}
          </button>
        </div>

        <button
          type="button"
          onClick={() => navigate('/privacy')}
          className="mt-7 text-[11px] transition-opacity hover:opacity-80 underline underline-offset-4"
          style={{ color: 'var(--muted)' }}
        >
          {t('welcome.privacy')}
        </button>
      </div>

      {/* Features Sheet */}
      {showFeatures && (
        <div className="ht-overlay" onClick={() => setShowFeatures(false)}>
          <div className="ht-sheet max-w-sm" onClick={(e) => e.stopPropagation()}>
            <div
              className="w-10 h-1 rounded-full mx-auto mb-3"
              style={{ background: 'var(--border-2)' }}
            />
            <h2
              className="ht-display text-lg font-bold text-center mb-4"
              style={{ color: 'var(--text)' }}
            >
              {t('welcome.featuresTitle')}
            </h2>
            <div className="grid grid-cols-2 gap-2.5">
              {features.map((f) => (
                <div
                  key={f.title}
                  className="rounded-2xl p-3.5 text-center border flex flex-col items-center"
                  style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
                >
                  <div
                    className="w-9 h-9 rounded-xl flex items-center justify-center mb-2"
                    style={{
                      background: `color-mix(in srgb, ${f.tint} 14%, var(--card-solid))`,
                      color: f.tint,
                      border: `1px solid color-mix(in srgb, ${f.tint} 26%, transparent)`,
                    }}
                  >
                    <UiIcon name={f.icon} size={18} />
                  </div>
                  <h3 className="font-semibold text-xs" style={{ color: 'var(--text)' }}>
                    {f.title}
                  </h3>
                  <p className="text-[11px] leading-relaxed mt-1" style={{ color: 'var(--muted)' }}>
                    {f.desc}
                  </p>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setShowFeatures(false)}
              className="ht-btn-primary w-full mt-4 !py-2.5 !rounded-xl !text-sm"
            >
              {t('common.close')}
            </button>
          </div>
        </div>
      )}

      <DownloadModal open={showDownload} onClose={() => setShowDownload(false)} />
    </div>
  );
}
