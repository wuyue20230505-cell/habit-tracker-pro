import { createContext, useContext, useState, useEffect, useCallback, useRef, type ReactNode } from 'react';
import { getSupabase, type User } from '../lib/supabase';
import { translate } from '../i18n';
import { friendlyCloudError } from '../utils/friendlyError';
import {
  getCachedUserAvatar,
  loadUserAvatar,
  saveUserAvatar,
  setCachedUserAvatar,
} from '../utils/cloudSync';

const CUSTOM_AVATAR_MARKER = 'custom';
const PENDING_AVATAR_KEY = 'habit-pending-avatar';

interface AuthState {
  user: User | null;
  loading: boolean;
  isPasswordRecovery: boolean;
  clearPasswordRecovery: () => void;
  signUpWithEmail: (
    email: string,
    password: string,
    username?: string,
    avatar?: string,
  ) => Promise<{ error?: string; autoConfirmed?: boolean }>;
  signInWithEmail: (email: string, password: string) => Promise<{ error?: string }>;
  resetPassword: (email: string) => Promise<{ error?: string }>;
  updatePassword: (newPassword: string) => Promise<{ error?: string }>;
  updateProfile: (params: { username: string; avatar: string }) => Promise<{ error?: string; warning?: string }>;
  getUsername: () => string;
  getAvatar: () => string;
  signInWithPhone: (phone: string) => Promise<{ error?: string }>;
  verifyOtp: (phone: string, token: string) => Promise<{ error?: string }>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<{ error?: string }>;
}

const AuthContext = createContext<AuthState | null>(null);

const getNotConfigured = () => ({ error: translate('auth.errNotConfigured') });

async function runAuth(
  request: Promise<{ error: { message: string } | null }>,
): Promise<{ error?: string }> {
  try {
    const { error } = await request;
    return error ? { error: friendlyCloudError(error.message) } : {};
  } catch (e) {
    return { error: friendlyCloudError(e instanceof Error ? e.message : String(e)) };
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [customAvatar, setCustomAvatar] = useState<string | null>(null);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false);
  const cleaningJwtUidRef = useRef<string | null>(null);

  /**
   * JWT 瘦身与自定义头像同步：
   * 1. 若旧账号 user_metadata.avatar 存了 Base64 data: 大图，立即迁出至 user_settings.avatar_data
   *    并改写 user_metadata.avatar = 'custom' + 刷新会话，避免每次请求头高达 10KB-20KB 导致 431 / 断连；
   * 2. 若注册时暂存了待上传头像，则在首次登录时补传；
   * 3. 若 user_metadata.avatar === 'custom'，从 user_settings.avatar_data 拉取到本机缓存。
   */
  const syncAvatarAndCleanJwt = useCallback(async (u: User | null) => {
    if (!u) {
      setCustomAvatar(null);
      return;
    }

    const s = getSupabase();
    const metaAvatar = typeof u.user_metadata?.avatar === 'string' ? u.user_metadata.avatar : '';

    // 先读本地缓存实现零闪烁渲染
    const cached = getCachedUserAvatar(u.id);
    if (cached && (metaAvatar === CUSTOM_AVATAR_MARKER || metaAvatar.startsWith('data:'))) {
      setCustomAvatar(cached);
    }

    // 检查是否存在注册阶段暂存的自定义头像
    let pendingAvatar: string | null = null;
    try {
      pendingAvatar = localStorage.getItem(PENDING_AVATAR_KEY);
    } catch { /* ignore */ }

    if (pendingAvatar && pendingAvatar.startsWith('data:')) {
      setCustomAvatar(pendingAvatar);
      try { localStorage.removeItem(PENDING_AVATAR_KEY); } catch { /* ignore */ }
      try {
        await saveUserAvatar(u.id, pendingAvatar);
      } catch { /* 留在本机缓存，不阻塞登录 */ }
    }

    // 关键修复：自动清理老账号 JWT 中的 Base64 大图（带并发防重入守卫）
    if (metaAvatar.startsWith('data:')) {
      setCustomAvatar(metaAvatar);
      if (cleaningJwtUidRef.current === u.id) return;
      cleaningJwtUidRef.current = u.id;
      try {
        try {
          await saveUserAvatar(u.id, metaAvatar);
        } catch {
          setCachedUserAvatar(u.id, metaAvatar);
        }
        if (s) {
          try {
            const { data, error } = await s.auth.updateUser({
              data: { avatar: CUSTOM_AVATAR_MARKER },
            });
            if (!error && data.user) {
              setUser(data.user);
              await s.auth.refreshSession().catch(() => {});
            }
          } catch { /* 下次登录继续尝试清理 */ }
        }
      } finally {
        if (cleaningJwtUidRef.current === u.id) cleaningJwtUidRef.current = null;
      }
      return;
    }

    if (metaAvatar === CUSTOM_AVATAR_MARKER) {
      const remote = await loadUserAvatar(u.id).catch(() => cached);
      if (remote) setCustomAvatar(remote);
    } else {
      setCustomAvatar(null);
    }
  }, []);

  useEffect(() => {
    const s = getSupabase();
    if (!s) {
      setLoading(false);
      return;
    }

    let alive = true;
    s.auth.getSession()
      .then(async ({ data: { session } }) => {
        if (!alive) return;
        const u = session?.user ?? null;
        setUser(u);
        const metaAvatar = typeof u?.user_metadata?.avatar === 'string' ? u.user_metadata.avatar : '';
        if (u && metaAvatar.startsWith('data:')) {
          // 老账号 JWT 仍含 Base64 大图时，在 AppProvider 发起首次 6 表 pullAll 前优先完成瘦身（最多等待 4 秒防离线卡死）
          await Promise.race([
            syncAvatarAndCleanJwt(u).catch(() => {}),
            new Promise<void>((resolve) => setTimeout(resolve, 4000)),
          ]);
        } else {
          void syncAvatarAndCleanJwt(u);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setLoading(false);
      });

    const { data: { subscription } } = s.auth.onAuthStateChange((event, session) => {
      if (!alive) return;
      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecovery(true);
      }
      const u = session?.user ?? null;
      setUser(u);
      if (event === 'SIGNED_IN' || event === 'USER_UPDATED' || event === 'SIGNED_OUT') {
        void syncAvatarAndCleanJwt(u);
      }
    });

    return () => {
      alive = false;
      subscription.unsubscribe();
    };
  }, [syncAvatarAndCleanJwt]);

  const value: AuthState = {
    user,
    loading,
    isPasswordRecovery,
    clearPasswordRecovery: () => setIsPasswordRecovery(false),

    signUpWithEmail: async (email, password, username, avatar) => {
      const s = getSupabase();
      if (!s) return getNotConfigured();
      const isDataUrl = Boolean(avatar && avatar.startsWith('data:'));
      const metaAvatar = isDataUrl ? CUSTOM_AVATAR_MARKER : (avatar || '🏃');
      try {
        const { data, error } = await s.auth.signUp({
          email,
          password,
          options: {
            data: {
              username: username?.trim() || email.split('@')[0],
              avatar: metaAvatar,
            },
          },
        });
        if (error) return { error: friendlyCloudError(error.message) };

        const signedUser = data.session?.user ?? data.user;
        if (isDataUrl && avatar) {
          if (data.session?.user) {
            setCustomAvatar(avatar);
            await saveUserAvatar(data.session.user.id, avatar).catch(() => {});
          } else {
            try { localStorage.setItem(PENDING_AVATAR_KEY, avatar); } catch { /* ignore */ }
          }
        }
        if (data.session?.user) {
          setUser(data.session.user);
        }
        return { autoConfirmed: Boolean(data.session && signedUser) };
      } catch (e) {
        return { error: friendlyCloudError(e instanceof Error ? e.message : String(e)) };
      }
    },

    signInWithEmail: async (email, password) => {
      const s = getSupabase();
      if (!s) return getNotConfigured();
      return runAuth(s.auth.signInWithPassword({ email, password }));
    },

    resetPassword: async (email) => {
      const s = getSupabase();
      if (!s) return getNotConfigured();
      const redirectTo = typeof window !== 'undefined' ? `${window.location.origin}/auth` : undefined;
      return runAuth(s.auth.resetPasswordForEmail(email, redirectTo ? { redirectTo } : undefined));
    },

    updatePassword: async (newPassword) => {
      const s = getSupabase();
      if (!s) return getNotConfigured();
      const res = await runAuth(s.auth.updateUser({ password: newPassword }));
      if (!res.error) setIsPasswordRecovery(false);
      return res;
    },

    updateProfile: async ({ username, avatar }) => {
      const s = getSupabase();
      if (!s || !user) return { error: translate('auth.errLoginFirst') };

      const finalName = username.trim() || user.email?.split('@')[0] || translate('common.user');
      const isDataUrl = avatar.startsWith('data:');
      const metaAvatar = isDataUrl ? CUSTOM_AVATAR_MARKER : (avatar || '🏃');
      const hadBloatedJwt =
        typeof user.user_metadata?.avatar === 'string' && user.user_metadata.avatar.startsWith('data:');
      let warning: string | undefined;

      try {
        if (isDataUrl) {
          const avRes = await saveUserAvatar(user.id, avatar);
          if (avRes.schemaMissing) {
            warning = translate('auth.avatarLocalOnlyWarn');
          }
        }

        const { data, error } = await s.auth.updateUser({
          data: { username: finalName, avatar: metaAvatar },
        });
        if (error) return { error: friendlyCloudError(error.message) };
        if (data.user) setUser(data.user);

        if (isDataUrl) {
          setCustomAvatar(avatar);
        } else {
          // 仅在 updateUser 成功后再清理旧自定义头像，避免失败时误清空原头像
          setCustomAvatar(null);
          await saveUserAvatar(user.id, null).catch(() => {});
        }

        if (hadBloatedJwt) {
          await s.auth.refreshSession().catch(() => {});
        }
        return { warning };
      } catch (e) {
        return { error: friendlyCloudError(e instanceof Error ? e.message : String(e)) };
      }
    },

    signInWithPhone: async (phone) => {
      const s = getSupabase();
      if (!s) return getNotConfigured();
      return runAuth(s.auth.signInWithOtp({ phone }));
    },

    verifyOtp: async (phone, token) => {
      const s = getSupabase();
      if (!s) return getNotConfigured();
      return runAuth(s.auth.verifyOtp({ phone, token, type: 'sms' }));
    },

    getUsername: () => user?.user_metadata?.username || user?.email?.split('@')[0] || translate('common.user'),

    getAvatar: () => {
      const metaAvatar = user?.user_metadata?.avatar;
      if (metaAvatar === CUSTOM_AVATAR_MARKER || (typeof metaAvatar === 'string' && metaAvatar.startsWith('data:'))) {
        if (customAvatar) return customAvatar;
        if (user) {
          const cached = getCachedUserAvatar(user.id);
          if (cached) return cached;
        }
        return '🏃';
      }
      return (typeof metaAvatar === 'string' && metaAvatar) || '🏃';
    },

    signOut: async () => {
      const s = getSupabase();
      if (s) await s.auth.signOut().catch(() => {});
      setUser(null);
      setCustomAvatar(null);
      setIsPasswordRecovery(false);
    },

    deleteAccount: async () => {
      const s = getSupabase();
      if (!s) return { error: translate('auth.errNotConfiguredShort') };
      if (!user) return { error: translate('auth.errLoginFirst') };

      let result: { error?: string } = {};
      for (let attempt = 0; attempt < 2; attempt++) {
        const { error } = await s.functions.invoke('delete-account', { body: { userId: user.id } });
        if (!error) { result = {}; break; }
        const ctx = (error as { context?: { status?: number; data?: { error?: string } } })?.context;
        const status = ctx?.status;
        if (status === 401) { result = { error: translate('auth.errSessionExpired') }; break; }
        if (status === 404) { result = { error: translate('auth.errDeleteNotDeployed') }; break; }
        if (status === 500) {
          result = {
            error: translate('auth.errDeleteFailed', {
              reason: ctx?.data?.error || translate('auth.errDeleteServer'),
            }),
          };
          break;
        }
        result = { error: translate('auth.errDeleteNetwork') };
      }
      if (result.error) return result;

      try {
        Object.keys(localStorage).forEach((k) => {
          if (k.startsWith('habit-')) localStorage.removeItem(k);
        });
      } catch { /* 忽略存储错误 */ }
      await s.auth.signOut().catch(() => {});
      setUser(null);
      setCustomAvatar(null);
      return {};
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth inside AuthProvider');
  return ctx;
}
