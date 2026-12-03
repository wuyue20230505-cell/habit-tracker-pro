import { useState } from 'react';
import { getAppName } from '../config/app';
import { useI18n } from '../i18n';
import PrivacyPolicyContent from './PrivacyPolicyContent';

interface Props {
  onAgree: () => void;
  onDisagree: () => void;
}

/**
 * 首次启动隐私政策同意弹窗
 * 用户未同意前不初始化任何外部请求（Supabase 客户端惰性创建 + 外层 PrivacyGate 拦截）
 */
export default function PrivacyConsentModal({ onAgree, onDisagree }: Props) {
  const { t, lang, isEn, setLang } = useI18n();
  const [showFull, setShowFull] = useState(false);

  const keyPoints: [string, string][] = [
    ['🔐', t('privacy.kp1')],
    ['🛡️', t('privacy.kp2')],
    ['🗑️', t('privacy.kp3')],
  ];

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4">
      <div
        className="relative rounded-3xl p-6 max-w-sm w-full shadow-2xl flex flex-col max-h-[85dvh] max-h-[85vh]"
        style={{ background: 'var(--card)', border: '1px solid var(--border)', color: 'var(--text)' }}
      >
        <button
          type="button"
          onClick={() => setLang(isEn ? 'zh-CN' : 'en')}
          className="absolute top-4 right-4 text-[11px] px-2 py-0.5 rounded-full border"
          style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--muted)' }}
        >
          {isEn ? '中文' : 'EN'}
        </button>

        <div className="text-center mb-4 shrink-0">
          <span className="text-4xl block mb-2">🛡️</span>
          <h1 className="text-lg font-bold" style={{ color: 'var(--text)' }}>{t('privacy.modalTitle')}</h1>
        </div>

        {!showFull ? (
          <>
            <div className="text-center text-xs mb-4" style={{ color: 'var(--muted)' }}>
              {t('privacy.modalIntro', { appName: getAppName(lang) })}
            </div>
            <ul className="space-y-2.5 mb-5">
              {keyPoints.map(([icon, text]) => (
                <li key={text} className="flex items-start gap-2 text-xs leading-relaxed" style={{ color: 'var(--text-2)' }}>
                  <span className="shrink-0">{icon}</span>
                  <span>{text}</span>
                </li>
              ))}
            </ul>
            <button
              onClick={() => setShowFull(true)}
              className="text-xs underline underline-offset-4 mb-5 text-center w-full"
              style={{ color: 'var(--accent)' }}
            >
              {t('privacy.viewFull')}
            </button>
            <div className="space-y-2 shrink-0">
              <button
                onClick={onAgree}
                className="w-full py-3 rounded-xl bg-indigo-500 text-white font-bold text-sm hover:bg-indigo-600 transition-all active:scale-[0.98]"
              >
                {t('privacy.agree')}
              </button>
              <button
                onClick={onDisagree}
                className="w-full py-2.5 rounded-xl text-sm transition-all"
                style={{ background: 'var(--surface)', color: 'var(--text-2)', border: '1px solid var(--border)' }}
              >
                {t('privacy.disagree')}
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="overflow-y-auto flex-1 pr-1 mb-4 -mx-1 px-1">
              <PrivacyPolicyContent />
            </div>
            <div className="space-y-2 shrink-0">
              <button
                onClick={onAgree}
                className="w-full py-3 rounded-xl bg-indigo-500 text-white font-bold text-sm hover:bg-indigo-600 transition-all active:scale-[0.98]"
              >
                {t('privacy.agree')}
              </button>
              <button
                onClick={onDisagree}
                className="w-full py-2.5 rounded-xl text-sm transition-all"
                style={{ background: 'var(--surface)', color: 'var(--text-2)', border: '1px solid var(--border)' }}
              >
                {t('privacy.disagree')}
              </button>
              <button
                onClick={() => setShowFull(false)}
                className="w-full py-2 text-xs transition-all"
                style={{ color: 'var(--muted)' }}
              >
                {t('privacy.backSummary')}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
