import { useState, useEffect } from 'react';
import type { User } from '../lib/supabase';
import { getAppName } from '../config/app';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../i18n';
import { fileToAvatarDataUrl } from '../utils/imageIcon';
import { showToast } from '../utils/toast';

interface Props {
  user: User | null;
  onClose: () => void;
}

const CARTOON_STYLES = ['thumbs', 'bottts', 'fun-emoji', 'pixel-art', 'lorelei', 'notionists', 'avataaars', 'micah'];

export default function ProfileModal({ user, onClose }: Props) {
  const { signOut, deleteAccount, updateProfile, getAvatar, getUsername } = useAuth();
  const { t, lang, isEn } = useI18n();
  const [nickname, setNickname] = useState('');
  const [avatar, setAvatar] = useState('');
  const [saving, setSaving] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [saved, setSaved] = useState(false);
  const [cartoonStyle, setCartoonStyle] = useState(0);
  const [cartoonSeed, setCartoonSeed] = useState(() => Math.random().toString(36).slice(2, 8));
  const [delStep, setDelStep] = useState<'idle' | 'confirm' | 'deleting' | 'done' | 'error'>('idle');
  const [delInput, setDelInput] = useState('');
  const [delError, setDelError] = useState('');

  const deleteKeyword = t('profile.deleteKeyword');
  const deleteMatches = isEn
    ? delInput.trim().toUpperCase() === deleteKeyword
    : delInput.trim() === deleteKeyword;

  useEffect(() => {
    if (user) {
      setNickname(getUsername());
      const currentAvatar = getAvatar();
      setAvatar(currentAvatar);
      if (currentAvatar.includes('dicebear')) {
        const seed = currentAvatar.split('seed=')[1];
        if (seed) setCartoonSeed(seed);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const handleDelete = async () => {
    setDelStep('deleting');
    setDelError('');
    const res = await deleteAccount();
    if (res.error) {
      setDelError(res.error);
      setDelStep('error');
      return;
    }
    setDelStep('done');
    setTimeout(() => {
      onClose();
      window.location.href = '/';
    }, 1200);
  };

  const handleAvatarFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    setAvatarBusy(true);
    setSaveError('');
    try {
      const dataUrl = await fileToAvatarDataUrl(file);
      setAvatar(dataUrl);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : t('auth.errAvatarProcess'));
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleSave = async () => {
    if (!user || saving) return;
    setSaving(true);
    setSaveError('');
    const res = await updateProfile({
      username: nickname.trim() || user.email?.split('@')[0] || t('common.user'),
      avatar,
    });
    setSaving(false);
    if (res.error) {
      setSaveError(res.error);
      return;
    }
    if (res.warning) {
      showToast(res.warning);
    } else {
      showToast(t('profile.toastUpdated'));
    }
    setSaved(true);
    setTimeout(() => onClose(), 800);
  };

  return (
    <div className="ht-overlay !items-center p-4" onClick={onClose}>
      <div className="ht-sheet !max-w-sm" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-bold text-[var(--text)] mb-4 text-center">{t('profile.title')}</h2>

        {saved ? (
          <p className="text-emerald-600 dark:text-emerald-400 text-center py-8 font-medium">{t('profile.savedBanner')}</p>
        ) : (
          <>
            {user?.email && (
              <p className="text-xs text-[var(--muted)] text-center mb-3 truncate">{user.email}</p>
            )}

            <p className="text-xs text-[var(--muted)] mb-2">{t('profile.cartoonAvatar')}</p>
            <div className="flex items-center gap-2 mb-2">
              <button
                type="button"
                onClick={() => setCartoonSeed(Math.random().toString(36).slice(2, 8))}
                className="text-xs px-2 py-1 rounded-lg bg-[var(--surface)] hover:bg-[var(--surface-2)] text-[var(--text-2)]"
              >
                {t('auth.rollAvatar')}
              </button>
              <button
                type="button"
                onClick={() => setCartoonStyle((cartoonStyle + 1) % CARTOON_STYLES.length)}
                className="text-xs px-2 py-1 rounded-lg bg-[var(--surface)] hover:bg-[var(--surface-2)] text-[var(--text-2)]"
              >
                {t('auth.switchStyle')}
              </button>
            </div>
            <div
              className="flex gap-2 items-center mb-2 cursor-pointer"
              onClick={() => setAvatar(`https://api.dicebear.com/7.x/${CARTOON_STYLES[cartoonStyle]}/svg?seed=${cartoonSeed}`)}
            >
              <img
                src={`https://api.dicebear.com/7.x/${CARTOON_STYLES[cartoonStyle]}/svg?seed=${cartoonSeed}`}
                alt={t('profile.cartoonAlt')}
                className={`w-14 h-14 rounded-full border-2 ${avatar.includes('dicebear') ? 'border-indigo-400' : 'border-transparent'}`}
              />
              <p className="text-[11px] text-[var(--muted)]">{t('profile.tapToSelectCartoon')}</p>
            </div>

            <div className="flex items-center gap-3 mb-3">
              <label className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs cursor-pointer bg-[var(--surface)] hover:bg-[var(--surface-2)] text-[var(--text-2)]">
                {avatarBusy ? t('common.compressing') : t('auth.uploadAvatar')}
                <input type="file" accept="image/*" onChange={handleAvatarFile} className="hidden" />
              </label>
              {(avatar.startsWith('data:') || avatar.startsWith('http')) && (
                <img src={avatar} alt={t('profile.currentAvatarAlt')} className="w-10 h-10 rounded-full ring-2 ring-indigo-400 object-cover" />
              )}
            </div>

            <input
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              placeholder={t('profile.nicknamePlaceholder')}
              maxLength={20}
              className="w-full px-4 py-3 rounded-xl ht-input !text-center mb-3 focus:outline-none focus:ring-2 focus:ring-indigo-400"
            />

            {saveError && (
              <p className="text-red-600 dark:text-red-400 text-xs text-center mb-3 bg-red-500/10 py-2 px-3 rounded-lg">
                {saveError}
              </p>
            )}

            <button
              onClick={handleSave}
              disabled={saving || avatarBusy}
              className="w-full py-2.5 rounded-xl bg-indigo-500 text-white font-semibold text-sm hover:bg-indigo-600 disabled:opacity-50 mb-2"
            >
              {saving ? t('common.saving') : t('common.save')}
            </button>
            <button
              onClick={onClose}
              className="w-full py-2.5 rounded-xl bg-[var(--surface)] text-[var(--text-2)] text-sm"
            >
              {t('common.cancel')}
            </button>
            <button
              onClick={() => { signOut(); onClose(); }}
              className="w-full py-2 mt-2 rounded-xl text-red-500 dark:text-red-400 text-xs font-medium hover:underline"
            >
              {t('profile.signOut')}
            </button>
            {delStep === 'idle' && (
              <button
                onClick={() => setDelStep('confirm')}
                className="w-full py-2 mt-1 rounded-xl text-red-500/75 dark:text-red-400/75 text-xs hover:text-red-600 dark:hover:text-red-300"
              >
                {t('profile.deleteAccount')}
              </button>
            )}

            {delStep !== 'idle' && (
              <div className="mt-3 pt-3 border-t border-[var(--border)] space-y-3">
                {(delStep === 'confirm' || delStep === 'deleting') && (
                  <>
                    <p className="text-xs text-red-600 dark:text-red-400 leading-relaxed">
                      {t('profile.deleteWarnPrefix')}
                      <strong className="font-bold">{t('profile.deleteWarnStrong')}</strong>
                      {t('profile.deleteWarnSuffix')}
                    </p>
                    <input
                      value={delInput}
                      onChange={(e) => setDelInput(e.target.value)}
                      placeholder={t('profile.deletePlaceholder')}
                      className="w-full px-3 py-2.5 rounded-xl ht-input !text-center focus:outline-none focus:ring-2 focus:ring-red-400"
                    />
                    {delError && <p className="text-red-600 dark:text-red-400 text-xs text-center">{delError}</p>}
                    <div className="flex gap-2">
                      <button
                        onClick={() => { setDelStep('idle'); setDelInput(''); setDelError(''); }}
                        className="flex-1 py-2.5 rounded-xl bg-[var(--surface)] text-[var(--text-2)] text-xs"
                      >
                        {t('common.cancel')}
                      </button>
                      <button
                        onClick={handleDelete}
                        disabled={!deleteMatches || delStep === 'deleting'}
                        className="flex-1 py-2.5 rounded-xl bg-red-500 text-white text-xs font-bold disabled:opacity-40"
                      >
                        {delStep === 'deleting' ? t('common.deleting') : t('profile.confirmDelete')}
                      </button>
                    </div>
                  </>
                )}
                {delStep === 'done' && (
                  <p className="text-emerald-600 dark:text-emerald-400 text-center text-sm py-4">
                    {t('profile.deletedDone', { appName: getAppName(lang) })}
                  </p>
                )}
                {delStep === 'error' && (
                  <>
                    <p className="text-red-600 dark:text-red-400 text-xs text-center">{delError}</p>
                    <button
                      onClick={() => { setDelStep('confirm'); setDelError(''); }}
                      className="w-full py-2.5 rounded-xl bg-[var(--surface)] text-[var(--text-2)] text-xs"
                    >
                      {t('common.retry')}
                    </button>
                  </>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
