import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { APP_EDITION, getAppName } from '../config/app';
import { useApp } from '../context/AppContext';
import { useI18n } from '../i18n';
import ImageCarousel from '../components/ImageCarousel';
import DownloadModal from '../components/DownloadModal';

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

  const features = [
    { icon: '✅', title: t('welcome.feat.habitTitle'), desc: t('welcome.feat.habitDesc'), color: 'from-indigo-500 to-blue-500' },
    { icon: '🍅', title: t('welcome.feat.pomoTitle'), desc: t('welcome.feat.pomoDesc'), color: 'from-orange-500 to-red-500' },
    { icon: '📊', title: t('welcome.feat.statsTitle'), desc: t('welcome.feat.statsDesc'), color: 'from-emerald-500 to-teal-500' },
    {
      icon: '🎵',
      title: t('welcome.feat.musicTitle'),
      desc: APP_EDITION === 'en' ? t('welcome.feat.musicDescEn') : t('welcome.feat.musicDescCn'),
      color: 'from-violet-500 to-purple-500',
    },
    { icon: '☁️', title: t('welcome.feat.syncTitle'), desc: t('welcome.feat.syncDesc'), color: 'from-cyan-500 to-blue-500' },
    { icon: '🔒', title: t('welcome.feat.privacyTitle'), desc: t('welcome.feat.privacyDesc'), color: 'from-rose-500 to-pink-500' },
  ];

  return (
    <div style={{ minHeight: '100dvh' }}>
      {/* 固定背景 */}
      <div className="fixed inset-0">
        <ImageCarousel images={['/welcome-1.jpg', '/welcome-2.jpg']} interval={6000} />
        <div className="absolute inset-0 bg-black/25" />
      </div>

      {/* 右上角快捷语言切换 */}
      <button
        type="button"
        onClick={toggleLanguage}
        className="fixed top-4 right-4 z-20 px-2.5 py-1 rounded-full bg-black/35 backdrop-blur-md text-white/90 text-xs font-medium border border-white/20 hover:bg-black/50 transition-all"
      >
        {isEn ? '中文' : 'EN'}
      </button>

      {/* 可滚动内容 — 独立滚动 */}
      <div className="relative z-10 h-dvh overflow-y-auto flex flex-col items-center">
        <div className="text-center px-5 pt-12 mt-auto">
          <h1 className="text-xl font-bold text-white tracking-tight drop-shadow-lg">{getAppName(lang)}</h1>
          <p className="text-xs text-white/75 mt-1 drop-shadow">{t('welcome.tagline')}</p>
        </div>

        <div className="flex flex-col gap-2 w-full max-w-[240px] mx-auto px-5 mt-4">
          <button
            onClick={() => navigate('/checkin')}
            className="w-full py-3 rounded-2xl bg-indigo-500 text-white font-bold text-sm shadow-lg shadow-indigo-500/25 hover:bg-indigo-600 transition-all active:scale-95"
          >
            {t('welcome.start')}
          </button>
          <div className="flex gap-2">
            <button
              onClick={() => setShowFeatures(true)}
              className="flex-1 py-2 rounded-xl bg-white/15 backdrop-blur-sm text-white/85 text-xs border border-white/20 hover:bg-white/20 transition-all"
            >
              {t('welcome.learnMore')}
            </button>
            <button
              onClick={() => setShowDownload(true)}
              className="flex-1 py-2 rounded-xl bg-white/15 backdrop-blur-sm text-white/85 text-xs border border-white/20 hover:bg-white/20 transition-all"
            >
              {t('welcome.installApp')}
            </button>
          </div>
          <button
            onClick={() => navigate('/auth')}
            className="py-2.5 rounded-xl bg-white/15 backdrop-blur-sm text-white/90 text-sm font-medium border border-white/20 hover:bg-white/20 transition-all"
          >
            {t('welcome.loginRegister')}
          </button>
        </div>

        <button
          onClick={() => navigate('/privacy')}
          className="mt-6 text-[11px] text-white/60 hover:text-white/90 transition-all"
        >
          {t('welcome.privacy')}
        </button>
        <div className="h-16" />
      </div>

      {/* 了解更多弹窗 */}
      {showFeatures && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setShowFeatures(false)}>
          <div className="bg-black/55 backdrop-blur-xl border border-white/15 rounded-3xl p-6 max-w-sm w-full max-h-[80vh] overflow-y-auto shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-base font-bold text-center text-white mb-4 drop-shadow-lg">{t('welcome.featuresTitle')}</h2>
            <div className="grid grid-cols-2 gap-2">
              {features.map((f) => (
                <div key={f.title} className="bg-white/10 backdrop-blur-sm rounded-2xl p-3 text-center">
                  <div className={`w-8 h-8 rounded-xl bg-gradient-to-br ${f.color} flex items-center justify-center text-sm mx-auto mb-1.5`}>
                    {f.icon}
                  </div>
                  <h3 className="font-semibold text-white text-[11px] drop-shadow">{f.title}</h3>
                  <p className="text-[10px] text-white/70 leading-relaxed mt-1">{f.desc}</p>
                </div>
              ))}
            </div>
            <button
              onClick={() => setShowFeatures(false)}
              className="w-full mt-4 py-2.5 rounded-xl bg-white/15 text-white/85 text-sm hover:bg-white/25 transition-all"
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
