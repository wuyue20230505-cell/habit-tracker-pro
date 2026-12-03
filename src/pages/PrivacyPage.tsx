import { useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { useI18n } from '../i18n';
import PrivacyPolicyContent, {
  PRIVACY_UPDATED,
  PRIVACY_UPDATED_EN,
  PRIVACY_VERSION,
} from '../components/PrivacyPolicyContent';

export default function PrivacyPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { updateSettings } = useApp();
  const { t, lang, isEn, setLang } = useI18n();
  const toggleLanguage = () => {
    const next = isEn ? 'zh-CN' : 'en';
    setLang(next);
    updateSettings({ language: next });
  };
  const state = location.state as { fromAuth?: boolean; tab?: string } | null;
  const fromAuth = state?.fromAuth === true;

  const handleAgree = () => {
    try {
      localStorage.setItem('habit-privacy-consent', JSON.stringify({ version: PRIVACY_VERSION, agreedAt: Date.now() }));
    } catch { /* 存储失败不阻塞使用 */ }
    if (fromAuth) navigate('/auth', { state: { autoAgree: true, tab: state?.tab } });
    else navigate('/checkin');
  };

  return (
    <div className="min-h-dvh" style={{ background: 'var(--bg)', color: 'var(--text)' }}>
      <div className="max-w-2xl mx-auto px-6 py-12 flex flex-col min-h-dvh">
        <div className="flex items-start justify-between gap-3 mb-2">
          <h1 className="text-2xl font-bold" style={{ color: 'var(--text)' }}>{t('privacy.title')}</h1>
          <button
            type="button"
            onClick={toggleLanguage}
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
            onClick={handleAgree}
            className="w-full py-3 rounded-xl bg-indigo-500 text-white font-bold text-sm hover:bg-indigo-600 transition-all active:scale-[0.98]"
          >
            {t('privacy.agree')}
          </button>
          <button
            onClick={() => { if (window.history.length > 1) navigate(-1); else navigate('/'); }}
            className="w-full py-2.5 rounded-xl text-sm transition-all"
            style={{ background: 'var(--surface)', color: 'var(--text-2)', border: '1px solid var(--border)' }}
          >
            {t('common.back')}
          </button>
        </div>
      </div>
    </div>
  );
}
