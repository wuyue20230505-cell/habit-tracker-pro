import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import { useLocation, useNavigate } from 'react-router-dom';
import { getAppName } from '../config/app';
import { useI18n } from '../i18n';
import { getMascotImagePath } from '../config/focusMascotConfig';
import { fileToAvatarDataUrl } from '../utils/imageIcon';
import { showToast } from '../utils/toast';
import { UiIcon } from '../components/AppIcon';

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

  // Kawaii peeking/eye-closing cat interaction states
  const [emailFocused, setEmailFocused] = useState(false);
  const [pwdFocused, setPwdFocused] = useState(false);
  const [showPwd, setShowPwd] = useState(false);
  const [catTapped, setCatTapped] = useState(false);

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

  useEffect(() => {
    if (!catTapped) return;
    const id = window.setTimeout(() => setCatTapped(false), 1200);
    return () => clearTimeout(id);
  }, [catTapped]);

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

  // Resolve peeking cat visual state from real form focus & password toggle
  const catState = loading || catTapped
    ? 'celebrate'
    : pwdFocused
      ? showPwd
        ? 'suspicious'
        : 'break'
      : 'focused';

  const catBubble = loading || catTapped
    ? t('auth.catCelebrate')
    : pwdFocused
      ? showPwd
        ? t('auth.catPwdPeek')
        : t('auth.catPwdCover')
      : emailFocused
        ? t('auth.catEmail')
        : t('auth.catIdle');

  const emailTiltDeg = emailFocused
    ? Math.max(-4, Math.min(4, (email.length / 22 - 0.4) * 8))
    : 0;

  return (
    <div className="ht-page min-h-dvh flex flex-col items-center justify-center px-4 py-8 relative overflow-hidden">
      <div className="ht-paper-grain" aria-hidden="true" />

      {/* Top-right frosted language toggle */}
      <button
        type="button"
        onClick={toggleLanguage}
        className="ht-floating-nav fixed top-4 right-4 z-20 px-3 py-1 rounded-full text-xs font-medium transition-all"
        style={{ color: 'var(--text-2)' }}
      >
        {isEn ? '中文' : 'EN'}
      </button>

      <div className="w-full max-w-sm relative z-10 flex flex-col items-center">
        {/* Brand Title */}
        <div className="text-center mb-2">
          <h1 className="ht-display text-2xl font-bold tracking-tight" style={{ color: 'var(--text)' }}>
            {getAppName(lang)}
          </h1>
          <p className="text-xs mt-1" style={{ color: 'var(--muted)' }}>
            {t('auth.brandSubtitle')}
          </p>
        </div>

        {/* Original Hand-Drawn Peeking / Eye-Closing Cat perched atop the login card */}
        <div className="relative z-10 flex flex-col items-center -mb-5">
          <div
            className="px-3.5 py-1 rounded-full border text-[11.5px] font-medium mb-1 transition-all duration-300 text-center max-w-[280px]"
            style={
              pwdFocused && !showPwd
                ? {
                    background: 'var(--accent-soft)',
                    borderColor: 'var(--accent-border)',
                    color: 'var(--accent)',
                  }
                : {
                    background: 'var(--card)',
                    borderColor: 'var(--border)',
                    color: 'var(--text-2)',
                    boxShadow: 'var(--shadow-card)',
                  }
            }
          >
            {catBubble}
          </div>

          <button
            type="button"
            onClick={() => setCatTapped(true)}
            className="relative w-28 h-28 flex items-center justify-center cursor-pointer focus:outline-none"
            aria-label={getAppName(lang)}
          >
            <div
              className="pointer-events-none absolute inset-3 rounded-full blur-2xl transition-colors duration-300"
              style={{
                background:
                  pwdFocused && !showPwd
                    ? 'rgba(242, 124, 142, 0.30)'
                    : 'rgba(242, 201, 107, 0.22)',
              }}
            />
            <img
              key={catState}
              src={getMascotImagePath(catState, 'webp')}
              alt=""
              draggable={false}
              className="relative z-[1] w-full h-full object-contain drop-shadow-[0_10px_18px_rgba(31,29,26,0.16)] transition-transform duration-300"
              style={{
                transform: `rotate(${emailTiltDeg}deg) scale(${catTapped ? 1.08 : 1})`,
              }}
            />
          </button>
        </div>

        {/* Frosted Paper Login Card */}
        <div className="ht-card p-6 pt-8 w-full relative z-0">
          {isPasswordRecovery ? (
            <form onSubmit={handleSetNewPassword} className="space-y-4">
              <p className="text-xs text-center" style={{ color: 'var(--text-2)' }}>
                {t('auth.setNewPwdTitle')}
              </p>
              {error && (
                <p
                  className="text-xs text-center py-2 px-3 rounded-xl border"
                  style={{ color: 'var(--red)', background: 'rgba(217, 72, 72, 0.09)', borderColor: 'rgba(217, 72, 72, 0.22)' }}
                >
                  {error}
                </p>
              )}
              <input
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                onFocus={() => setPwdFocused(true)}
                onBlur={() => setPwdFocused(false)}
                placeholder={t('auth.newPwdPlaceholder')}
                type="password"
                autoComplete="new-password"
                className="ht-input"
              />
              <input
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                onFocus={() => setPwdFocused(true)}
                onBlur={() => setPwdFocused(false)}
                placeholder={t('auth.confirmPwdPlaceholder')}
                type="password"
                autoComplete="new-password"
                className="ht-input"
              />
              <button
                type="submit"
                disabled={loading}
                className="ht-btn-primary w-full !py-3 !text-sm disabled:opacity-50"
              >
                {loading ? t('common.saving') : t('auth.confirmPwdBtn')}
              </button>
              <button
                type="button"
                onClick={() => { clearPasswordRecovery(); setTab('login'); setError(''); }}
                className="w-full py-2 text-xs"
                style={{ color: 'var(--muted)' }}
              >
                {t('auth.backToLogin')}
              </button>
            </form>
          ) : (
            <>
              {tab !== 'reset' && (
                <div className="flex rounded-xl p-1 mb-5" style={{ background: 'var(--surface)' }}>
                  {[{ k: 'login' as Tab, l: t('auth.tabLogin') }, { k: 'register' as Tab, l: t('auth.tabRegister') }].map(({ k, l }) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => { setTab(k); setError(''); setMsg(''); }}
                      className="flex-1 py-2 rounded-lg text-sm font-medium transition-all"
                      style={
                        tab === k
                          ? {
                              background: 'var(--card-solid)',
                              color: 'var(--text)',
                              fontWeight: 600,
                              boxShadow: 'var(--shadow-card)',
                            }
                          : { color: 'var(--muted)' }
                      }
                    >
                      {l}
                    </button>
                  ))}
                </div>
              )}

              {error && (
                <p
                  className="text-xs mb-3 text-center py-2 px-3 rounded-xl border"
                  style={{ color: 'var(--red)', background: 'rgba(217, 72, 72, 0.09)', borderColor: 'rgba(217, 72, 72, 0.22)' }}
                >
                  {error}
                </p>
              )}
              {msg && (
                <p
                  className="text-xs mb-3 text-center py-2 px-3 rounded-xl border"
                  style={{ color: 'var(--green)', background: 'rgba(34, 160, 107, 0.10)', borderColor: 'rgba(34, 160, 107, 0.24)' }}
                >
                  {msg}
                </p>
              )}

              {tab === 'reset' ? (
                <form onSubmit={handleResetRequest} className="space-y-4">
                  <p className="text-xs text-center leading-relaxed" style={{ color: 'var(--text-2)' }}>
                    {t('auth.resetHint')}
                  </p>
                  <input
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    onFocus={() => setEmailFocused(true)}
                    onBlur={() => setEmailFocused(false)}
                    placeholder={t('auth.resetEmailPlaceholder')}
                    type="email"
                    autoComplete="email"
                    className="ht-input"
                  />
                  <button
                    type="submit"
                    disabled={loading}
                    className="ht-btn-primary w-full !py-3 !text-sm disabled:opacity-50"
                  >
                    {loading ? t('auth.sending') : t('auth.sendResetBtn')}
                  </button>
                  <button
                    type="button"
                    onClick={() => { setTab('login'); setError(''); setMsg(''); }}
                    className="w-full py-2 text-xs"
                    style={{ color: 'var(--muted)' }}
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
                        className="ht-input"
                      />
                      <div>
                        <p className="text-xs mb-2" style={{ color: 'var(--muted)' }}>{t('auth.chooseAvatar')}</p>
                        <div className="flex items-center gap-2 mb-2">
                          <button
                            type="button"
                            onClick={() => { setCartoonSeed(Math.random().toString(36).slice(2, 8)); setCustomAvatar(null); }}
                            className="ht-btn !text-xs !px-2.5 !py-1"
                          >
                            {t('auth.rollAvatar')}
                          </button>
                          <button
                            type="button"
                            onClick={() => { setCartoonStyle((cartoonStyle + 1) % CARTOON_STYLES.length); setCustomAvatar(null); }}
                            className="ht-btn !text-xs !px-2.5 !py-1"
                          >
                            {t('auth.switchStyle')}
                          </button>
                        </div>
                        <div className="flex gap-3 items-center mb-1">
                          <img
                            src={`https://api.dicebear.com/7.x/${CARTOON_STYLES[cartoonStyle]}/svg?seed=${cartoonSeed}`}
                            alt={t('auth.defaultAvatarAlt')}
                            className="w-13 h-13 rounded-full border-2 cursor-pointer transition-opacity"
                            style={{
                              borderColor: !customAvatar ? 'var(--accent)' : 'transparent',
                              opacity: !customAvatar ? 1 : 0.6,
                            }}
                            onClick={() => {
                              setAvatar(`https://api.dicebear.com/7.x/${CARTOON_STYLES[cartoonStyle]}/svg?seed=${cartoonSeed}`);
                              setCustomAvatar(null);
                            }}
                          />
                          <label
                            className="ht-btn inline-flex items-center gap-1 !text-xs cursor-pointer"
                            style={
                              customAvatar
                                ? { background: 'var(--accent-soft)', borderColor: 'var(--accent-border)', color: 'var(--accent)' }
                                : undefined
                            }
                          >
                            {avatarBusy ? t('common.compressing') : t('auth.uploadAvatar')}
                            <input type="file" accept="image/*" onChange={handleAvatarFile} className="hidden" />
                          </label>
                          {customAvatar && (
                            <img
                              src={customAvatar}
                              alt={t('auth.customAvatarAlt')}
                              className="w-10 h-10 rounded-full object-cover border-2"
                              style={{ borderColor: 'var(--accent)' }}
                            />
                          )}
                        </div>
                      </div>
                    </>
                  )}

                  <input
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    onFocus={() => setEmailFocused(true)}
                    onBlur={() => setEmailFocused(false)}
                    placeholder={t('auth.emailPlaceholder')}
                    type="email"
                    autoComplete="email"
                    className="ht-input"
                  />

                  <div className="relative">
                    <input
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      onFocus={() => setPwdFocused(true)}
                      onBlur={() => setPwdFocused(false)}
                      placeholder={t('auth.pwdPlaceholder')}
                      type={showPwd ? 'text' : 'password'}
                      autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
                      className="ht-input !pr-10"
                    />
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => setShowPwd((v) => !v)}
                      aria-label={showPwd ? t('auth.hidePwdAria') : t('auth.showPwdAria')}
                      className="ht-icon-btn absolute right-1.5 top-1/2 -translate-y-1/2"
                    >
                      <UiIcon name={showPwd ? 'eye-off' : 'eye'} size={16} />
                    </button>
                  </div>

                  {tab === 'login' && (
                    <div className="flex justify-end -mt-1">
                      <button
                        type="button"
                        onClick={() => { setTab('reset'); setError(''); setMsg(''); }}
                        className="text-xs font-medium underline underline-offset-2"
                        style={{ color: 'var(--accent)' }}
                      >
                        {t('auth.forgotPwd')}
                      </button>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading || avatarBusy}
                    className="ht-btn-primary w-full !py-3 !text-sm !rounded-xl disabled:opacity-50"
                  >
                    {loading ? t('auth.processing') : tab === 'login' ? t('auth.tabLogin') : t('auth.tabRegister')}
                  </button>
                </form>
              )}

              <button
                type="button"
                onClick={() => navigate('/checkin')}
                className="ht-btn mt-3 w-full !py-2.5 !text-xs !rounded-xl"
              >
                {t('auth.offlineBtn')}
              </button>

              <div className="mt-4 text-center text-xs space-y-2" style={{ color: 'var(--muted)' }}>
                {tab === 'register' ? (
                  <label className="flex items-center justify-center gap-1.5 cursor-pointer select-none flex-wrap">
                    <input
                      type="checkbox"
                      checked={agreed}
                      onChange={(e) => setAgreed(e.target.checked)}
                      className="w-3.5 h-3.5 shrink-0"
                      style={{ accentColor: 'var(--accent)' }}
                    />
                    <span>{t('auth.agreePrefix')}</span>
                    <button
                      type="button"
                      onClick={() => navigate('/privacy', { state: { fromAuth: true, tab } })}
                      className="underline underline-offset-2"
                      style={{ color: 'var(--accent)' }}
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
                      className="underline underline-offset-2"
                      style={{ color: 'var(--accent)' }}
                    >
                      {t('auth.privacyLink')}
                    </button>
                  </p>
                )}
              </div>

              <p className="text-[11px] text-center mt-3" style={{ color: 'var(--muted-2)' }}>
                {t('auth.footerNote')}
              </p>
            </>
          )}
        </div>

        <button
          onClick={() => navigate('/')}
          className="mt-5 text-xs font-medium transition-opacity hover:opacity-80"
          style={{ color: 'var(--muted)' }}
        >
          {t('common.backHome')}
        </button>
      </div>
    </div>
  );
}
