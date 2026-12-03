import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import { useLocation, useNavigate } from 'react-router-dom';
import { getAppName } from '../config/app';
import { useI18n } from '../i18n';
import ImageCarousel from '../components/ImageCarousel';
import { fileToAvatarDataUrl } from '../utils/imageIcon';
import { showToast } from '../utils/toast';

type Tab = 'login' | 'register' | 'reset';

const CARTOON_STYLES = ['thumbs', 'bottts', 'fun-emoji', 'pixel-art', 'lorelei', 'notionists', 'avataaars', 'micah'];

export default function AuthPage() {
  const {
    signInWithEmail,
    signUpWithEmail,
    resetPassword,
    updatePassword,
    isPasswordRecovery,
    clearPasswordRecovery,
  } = useAuth();
  const { updateSettings } = useApp();
  const { t, lang, isEn, setLang } = useI18n();
  const toggleLanguage = () => {
    const next = isEn ? 'zh-CN' : 'en';
    setLang(next);
    updateSettings({ language: next });
  };
  const navigate = useNavigate();
  const location = useLocation();
  const [tab, setTab] = useState<Tab>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [username, setUsername] = useState('');
  const [avatar, setAvatar] = useState('');
  const [customAvatar, setCustomAvatar] = useState<string | null>(null);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [cartoonStyle, setCartoonStyle] = useState(0);
  const [cartoonSeed, setCartoonSeed] = useState(() => Math.random().toString(36).slice(2, 8));
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [loading, setLoading] = useState(false);
  const [agreed, setAgreed] = useState(false);

  const handleAvatarFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    setAvatarBusy(true);
    setError('');
    try {
      const dataUrl = await fileToAvatarDataUrl(file);
      setCustomAvatar(dataUrl);
      setAvatar('');
    } catch (err) {
      setError(err instanceof Error ? err.message : t('auth.errAvatarProcess'));
    } finally {
      setAvatarBusy(false);
    }
  };

  useEffect(() => {
    const s = location.state as { autoAgree?: boolean; tab?: Tab } | null;
    if (s?.autoAgree) {
      setAgreed(true);
      if (s.tab) setTab(s.tab);
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [location.state, navigate, location.pathname]);

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(''); setMsg('');
    if (!email.trim() || !password) { setError(t('auth.errFillEmailPwd')); return; }
    setLoading(true);
    const res = await signInWithEmail(email.trim(), password);
    setLoading(false);
    if (res.error) setError(res.error);
    else navigate('/checkin', { replace: true });
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(''); setMsg('');
    if (!agreed) { setError(t('auth.errAgreePrivacy')); return; }
    if (!username.trim()) { setError(t('auth.errEnterNickname')); return; }
    if (!email.trim() || !password || password.length < 6) { setError(t('auth.errEmailPwdMin6')); return; }
    setLoading(true);
    const finalAvatar = customAvatar || avatar || `https://api.dicebear.com/7.x/${CARTOON_STYLES[cartoonStyle]}/svg?seed=${cartoonSeed}`;
    const res = await signUpWithEmail(email.trim(), password, username.trim(), finalAvatar);
    setLoading(false);
    if (res.error) {
      setError(res.error);
    } else if (res.autoConfirmed) {
      showToast(t('auth.toastRegisterAutoLogin'));
      navigate('/checkin', { replace: true });
    } else {
      setMsg(t('auth.msgCheckEmailConfirm'));
    }
  };

  const handleResetRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(''); setMsg('');
    if (!email.trim()) { setError(t('auth.errEnterResetEmail')); return; }
    setLoading(true);
    const res = await resetPassword(email.trim());
    setLoading(false);
    if (res.error) setError(res.error);
    else setMsg(t('auth.msgResetSent'));
  };

  const handleSetNewPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(''); setMsg('');
    if (!newPassword || newPassword.length < 6) { setError(t('auth.errNewPwdMin6')); return; }
    if (newPassword !== confirmPassword) { setError(t('auth.errPwdMismatch')); return; }
    setLoading(true);
    const res = await updatePassword(newPassword);
    setLoading(false);
    if (res.error) {
      setError(res.error);
    } else {
      showToast(t('auth.toastPwdUpdated'));
      navigate('/checkin', { replace: true });
    }
  };

  const inputClass =
    'w-full px-4 py-3 rounded-xl border border-white/25 bg-black/25 text-white placeholder:text-white/50 text-sm appearance-none focus:outline-none focus:ring-2 focus:ring-indigo-400';

  return (
    <div className="min-h-dvh flex flex-col items-center justify-center px-4 py-8 relative">
      <ImageCarousel images={['/welcome-1.jpg', '/welcome-2.jpg']} interval={5000} />
      <div className="absolute inset-0 bg-black/35 z-[1]" />

      <button
        type="button"
        onClick={toggleLanguage}
        className="fixed top-4 right-4 z-20 px-2.5 py-1 rounded-full bg-black/35 backdrop-blur-md text-white/90 text-xs font-medium border border-white/20 hover:bg-black/50 transition-all"
      >
        {isEn ? '中文' : 'EN'}
      </button>

      <div className="bg-black/35 backdrop-blur-md border border-white/15 rounded-3xl p-7 w-full max-w-sm shadow-xl relative z-10">
        <div className="text-center mb-6">
          <span className="text-4xl">🍅</span>
          <h1 className="text-xl font-bold text-white mt-2 drop-shadow-lg">{getAppName(lang)}</h1>
        </div>

        {isPasswordRecovery ? (
          <form onSubmit={handleSetNewPassword} className="space-y-4">
            <p className="text-xs text-white/80 text-center">{t('auth.setNewPwdTitle')}</p>
            {error && <p className="text-red-200 text-xs text-center bg-red-500/30 py-2 px-3 rounded-lg">{error}</p>}
            <input
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder={t('auth.newPwdPlaceholder')}
              type="password"
              autoComplete="new-password"
              className={inputClass}
            />
            <input
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder={t('auth.confirmPwdPlaceholder')}
              type="password"
              autoComplete="new-password"
              className={inputClass}
            />
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-indigo-500 text-white font-semibold text-sm hover:bg-indigo-600 disabled:opacity-50"
            >
              {loading ? t('common.saving') : t('auth.confirmPwdBtn')}
            </button>
            <button
              type="button"
              onClick={() => { clearPasswordRecovery(); setTab('login'); setError(''); }}
              className="w-full py-2 text-xs text-white/60 hover:text-white"
            >
              {t('auth.backToLogin')}
            </button>
          </form>
        ) : (
          <>
            {tab !== 'reset' && (
              <div className="flex bg-white/10 rounded-xl p-1 mb-5">
                {[{ k: 'login' as Tab, l: t('auth.tabLogin') }, { k: 'register' as Tab, l: t('auth.tabRegister') }].map(({ k, l }) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => { setTab(k); setError(''); setMsg(''); }}
                    className={`flex-1 py-2 rounded-lg text-sm font-medium transition-colors ${
                      tab === k ? 'bg-white/20 shadow-sm text-white' : 'text-white/60'
                    }`}
                  >
                    {l}
                  </button>
                ))}
              </div>
            )}

            {error && <p className="text-red-200 text-xs mb-3 text-center bg-red-500/30 py-2 px-3 rounded-lg">{error}</p>}
            {msg && <p className="text-emerald-200 text-xs mb-3 text-center bg-emerald-500/30 py-2 px-3 rounded-lg">{msg}</p>}

            {tab === 'reset' ? (
              <form onSubmit={handleResetRequest} className="space-y-4">
                <p className="text-xs text-white/75 text-center leading-relaxed">
                  {t('auth.resetHint')}
                </p>
                <input
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={t('auth.resetEmailPlaceholder')}
                  type="email"
                  autoComplete="email"
                  className={inputClass}
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3 rounded-xl bg-indigo-500 text-white font-semibold text-sm hover:bg-indigo-600 disabled:opacity-50"
                >
                  {loading ? t('auth.sending') : t('auth.sendResetBtn')}
                </button>
                <button
                  type="button"
                  onClick={() => { setTab('login'); setError(''); setMsg(''); }}
                  className="w-full py-2 text-xs text-white/70 hover:text-white"
                >
                  {t('common.backLogin')}
                </button>
              </form>
            ) : (
              <form onSubmit={tab === 'login' ? handleEmailLogin : handleRegister} className="space-y-3.5">
                {tab === 'register' && (
                  <>
                    <input
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder={t('auth.nicknamePlaceholder')}
                      maxLength={20}
                      className={inputClass}
                    />
                    <div>
                      <p className="text-xs text-white/60 mb-2">{t('auth.chooseAvatar')}</p>
                      <div className="flex items-center gap-2 mb-2">
                        <button
                          type="button"
                          onClick={() => { setCartoonSeed(Math.random().toString(36).slice(2, 8)); setCustomAvatar(null); }}
                          className="text-xs px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white/80"
                        >
                          {t('auth.rollAvatar')}
                        </button>
                        <button
                          type="button"
                          onClick={() => { setCartoonStyle((cartoonStyle + 1) % CARTOON_STYLES.length); setCustomAvatar(null); }}
                          className="text-xs px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white/80"
                        >
                          {t('auth.switchStyle')}
                        </button>
                      </div>
                      <div className="flex gap-3 items-center mb-2">
                        <img
                          src={`https://api.dicebear.com/7.x/${CARTOON_STYLES[cartoonStyle]}/svg?seed=${cartoonSeed}`}
                          alt={t('auth.defaultAvatarAlt')}
                          className={`w-14 h-14 rounded-full border-2 cursor-pointer ${
                            !customAvatar ? 'border-indigo-400' : 'border-transparent opacity-60'
                          }`}
                          onClick={() => {
                            setAvatar(`https://api.dicebear.com/7.x/${CARTOON_STYLES[cartoonStyle]}/svg?seed=${cartoonSeed}`);
                            setCustomAvatar(null);
                          }}
                        />
                        <label
                          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs cursor-pointer transition-all ${
                            customAvatar ? 'bg-indigo-500/50 ring-2 ring-indigo-300 text-white' : 'bg-white/10 hover:bg-white/20 text-white/80'
                          }`}
                        >
                          {avatarBusy ? t('common.compressing') : t('auth.uploadAvatar')}
                          <input type="file" accept="image/*" onChange={handleAvatarFile} className="hidden" />
                        </label>
                        {customAvatar && (
                          <img src={customAvatar} alt={t('auth.customAvatarAlt')} className="w-10 h-10 rounded-full object-cover ring-2 ring-indigo-300" />
                        )}
                      </div>
                    </div>
                  </>
                )}

                <input
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={t('auth.emailPlaceholder')}
                  type="email"
                  autoComplete="email"
                  className={inputClass}
                />
                <input
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t('auth.pwdPlaceholder')}
                  type="password"
                  autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
                  className={inputClass}
                />

                {tab === 'login' && (
                  <div className="flex justify-end -mt-1">
                    <button
                      type="button"
                      onClick={() => { setTab('reset'); setError(''); setMsg(''); }}
                      className="text-xs text-indigo-200 hover:text-white underline underline-offset-2"
                    >
                      {t('auth.forgotPwd')}
                    </button>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading || avatarBusy}
                  className="w-full py-3 rounded-xl bg-indigo-500 text-white font-semibold text-sm hover:bg-indigo-600 disabled:opacity-50"
                >
                  {loading ? t('auth.processing') : tab === 'login' ? t('auth.tabLogin') : t('auth.tabRegister')}
                </button>
              </form>
            )}

            <button
              type="button"
              onClick={() => navigate('/checkin')}
              className="mt-3 w-full py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white/80 text-xs border border-white/15"
            >
              {t('auth.offlineBtn')}
            </button>

            <div className="mt-4 text-center text-xs text-white/70 space-y-2">
              {tab === 'register' ? (
                <label className="flex items-center justify-center gap-1.5 cursor-pointer select-none flex-wrap">
                  <input
                    type="checkbox"
                    checked={agreed}
                    onChange={(e) => setAgreed(e.target.checked)}
                    className="accent-indigo-500 w-3.5 h-3.5 shrink-0"
                  />
                  <span>{t('auth.agreePrefix')}</span>
                  <button
                    type="button"
                    onClick={() => navigate('/privacy', { state: { fromAuth: true, tab } })}
                    className="text-indigo-200 underline underline-offset-2"
                  >
                    {t('auth.privacyLink')}
                  </button>
                </label>
              ) : (
                <p>
                  {t('auth.loginAgreePrefix')}{' '}
                  <button
                    type="button"
                    onClick={() => navigate('/privacy', { state: { fromAuth: true, tab } })}
                    className="text-indigo-200 underline underline-offset-2"
                  >
                    {t('auth.privacyLink')}
                  </button>
                </p>
              )}
            </div>

            <p className="text-xs text-white/55 text-center mt-3">{t('auth.footerNote')}</p>
          </>
        )}
      </div>
      <button onClick={() => navigate('/')} className="mt-4 text-white/70 hover:text-white text-sm drop-shadow relative z-10">
        {t('common.backHome')}
      </button>
    </div>
  );
}
