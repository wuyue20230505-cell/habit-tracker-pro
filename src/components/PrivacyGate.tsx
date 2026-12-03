import { useEffect, useState, type ReactNode } from 'react';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { isStandalonePrivacyPath } from '../config/app';
import { useI18n } from '../i18n';
import PrivacyConsentModal from './PrivacyConsentModal';
import PrivacyPolicyContent, {
  PRIVACY_UPDATED,
  PRIVACY_UPDATED_EN,
  PRIVACY_VERSION,
} from './PrivacyPolicyContent';

// 首次启动隐私同意门禁
// 未同意前不渲染任何业务内容 → 配合惰性 getSupabase()，保证同意前零外部请求
// 若用户/商店审核直接访问 /privacy 路由，直接展示完整隐私政策（仍保持零外部请求）
const CONSENT_KEY = 'habit-privacy-consent';

type Status = 'checking' | 'need-consent' | 'agreed' | 'refused';

export default function PrivacyGate({ children }: { children: ReactNode }) {
  const { t, lang, isEn, setLang } = useI18n();
  const [status, setStatus] = useState<Status>('checking');
  const standalonePrivacy = isStandalonePrivacyPath();

  useEffect(() => {
    try {
      const raw = localStorage.getItem(CONSENT_KEY);
      if (raw) {
        const consent = JSON.parse(raw);
        if (consent && consent.version === PRIVACY_VERSION) {
          setStatus('agreed');
          return;
        }
      }
    } catch { /* 数据损坏则重新要求同意 */ }
    setStatus('need-consent');
  }, []);

  const handleAgree = () => {
    try {
      localStorage.setItem(CONSENT_KEY, JSON.stringify({ version: PRIVACY_VERSION, agreedAt: Date.now() }));
    } catch { /* 存储失败不阻塞使用 */ }
    setStatus('agreed');
  };

  const handleDisagree = () => {
    if (Capacitor.isNativePlatform()) {
      App.exitApp();
    } else {
      setStatus('refused');
    }
  };

  if (status === 'checking' && !standalonePrivacy) {
    return <div className="min-h-dvh" style={{ background: 'var(--bg)' }} />;
  }

  if (status !== 'agreed' && standalonePrivacy) {
    return (
      <div className="min-h-dvh" style={{ background: 'var(--bg)', color: 'var(--text)' }}>
        <div className="max-w-2xl mx-auto px-6 py-12 flex flex-col min-h-dvh">
          <div className="flex items-start justify-between gap-3 mb-2">
            <h1 className="text-2xl font-bold" style={{ color: 'var(--text)' }}>{t('privacy.title')}</h1>
            <button
              type="button"
              onClick={() => setLang(isEn ? 'zh-CN' : 'en')}
              className="text-xs px-2.5 py-1 rounded-full border shrink-0"
              style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text-2)' }}
            >
              {isEn ? '简体中文' : 'English'}
            </button>
          </div>
          <p className="text-sm mb-8" style={{ color: 'var(--muted)' }}>
            {t('privacy.updated', { date: lang === 'en' ? PRIVACY_UPDATED_EN : PRIVACY_UPDATED })}
          </p>
          <div className="flex-1">
            <PrivacyPolicyContent />
          </div>
          <div className="space-y-2.5 mt-8 max-w-xs mx-auto w-full">
            <button
              type="button"
              onClick={handleAgree}
              className="w-full py-3 rounded-xl bg-indigo-500 text-white font-bold text-sm hover:bg-indigo-600 transition-all active:scale-[0.98]"
            >
              {t('privacy.agree')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (status === 'need-consent') {
    return <PrivacyConsentModal onAgree={handleAgree} onDisagree={handleDisagree} />;
  }

  if (status === 'refused') {
    return (
      <div
        className="min-h-dvh flex flex-col items-center justify-center px-8 text-center"
        style={{ background: 'var(--bg)', color: 'var(--text)' }}
      >
        <span className="text-5xl mb-4">🛡️</span>
        <h1 className="text-lg font-bold mb-2" style={{ color: 'var(--text)' }}>{t('privacy.refusedTitle')}</h1>
        <p className="text-sm mb-8 leading-relaxed" style={{ color: 'var(--text-2)' }}>
          {t('privacy.refusedDesc')}
        </p>
        <div className="w-full max-w-xs space-y-2.5">
          <button
            onClick={handleAgree}
            className="w-full py-3 rounded-xl bg-indigo-500 text-white font-bold text-sm hover:bg-indigo-600 transition-all active:scale-[0.98]"
          >
            {t('privacy.agree')}
          </button>
          <button
            onClick={() => setStatus('need-consent')}
            className="w-full py-2.5 rounded-xl text-sm transition-all"
            style={{ background: 'var(--surface)', color: 'var(--text-2)', border: '1px solid var(--border)' }}
          >
            {t('common.back')}
          </button>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
