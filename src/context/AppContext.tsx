import { createContext, useContext, useEffect, useRef, useState, useCallback, type ReactNode } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import type { AppState, AppAction, AppSettings, Habit, Checkin, ActivePomodoro, Goal, GoalEvent, Countdown, PomodoroRecord } from '../types';
import { resolveWeekStartsOn } from '../config/app';
import { getCurrentLanguage, setCurrentLanguage, translate } from '../i18n';
import { generateId, getWeekRange, today } from '../utils/date';
import { evaluateGoal, goalMode, normalizeGoalCategory } from '../utils/goals';
import { syncToLeaderboard } from '../utils/leaderboardSync';
import { applyThemeSettings } from '../utils/theme';
import { setTapFeedbackSettings } from '../utils/feedback';
import { unlockAudio } from '../utils/audio';
import {
  buildCloudRestoreState,
  classifyCloudError,
  mergeCloudAndLocalState,
  pullAll,
  pushAll,
  type CloudPullResult,
  type CloudPushResult,
  type CloudSyncError,
} from '../utils/cloudSync';
import { getSupabase } from '../lib/supabase';
import { importBackup, normalizeAppState, saveAutoBackup } from '../utils/migration';
import { appReducer, initialAppState } from '../utils/appReducer';
import { showToast } from '../utils/toast';

const LOCAL_STORAGE_KEY = 'habit-local';
const BACKUP_META_KEY = 'habit-backup-meta';

function readStateFromStorage(key: string): AppState {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return initialAppState;
    return normalizeAppState({ ...initialAppState, ...JSON.parse(raw) });
  } catch {
    return initialAppState;
  }
}

function writeStateToStorage(key: string, state: AppState): void {
  try {
    localStorage.setItem(key, JSON.stringify(state));
  } catch {
    /* storage full or unavailable */
  }
}

function recordLastCloudSyncTime(ts: number): void {
  try {
    const raw = localStorage.getItem(BACKUP_META_KEY);
    const meta = raw ? JSON.parse(raw) : {};
    localStorage.setItem(BACKUP_META_KEY, JSON.stringify({ ...meta, lastCloudAt: ts }));
  } catch { /* ignore */ }
}

function hasMeaningfulData(state: AppState): boolean {
  return (
    state.habits.length > 0 ||
    state.checkins.length > 0 ||
    state.goals.length > 0 ||
    state.countdowns.length > 0 ||
    state.pomodoroRecords.length > 0
  );
}

function fingerprintState(state: AppState): string {
  return [
    state.habits.map((h) => h.id).join(','),
    state.checkins.length,
    state.goals.map((g) => g.id).join(','),
    state.countdowns.map((c) => c.id).join(','),
    state.pomodoroRecords.length,
  ].join('|');
}

function fingerprintLeaderboardData(state: AppState): string {
  return [
    state.habits.map((h) => `${h.id}:${h.archived ? 1 : 0}`).join(','),
    state.checkins.map((c) => `${c.id}:${c.date}:${c.skipped ? 1 : 0}`).join(','),
    (state.pomodoroRecords || []).map((r) => `${r.id}:${r.date}:${r.minutes}`).join(','),
    state.settings?.weekStartsOn || '',
  ].join('|');
}

/**
 * 决策防抖定时推送到期时的动作：
 * - cloudReady=true → 直接 push；
 * - cloudReady=false（首次启动因网络波动拉取失败）→ 若当前在线且未在冷却期，走 pull-merge-push 自愈，
 *   绝不盲推覆盖云端，也不会永久锁死后续推送。
 */
export function decideScheduledPushAction(params: {
  cloudReady: boolean;
  isOffline: boolean;
  nowMs: number;
  lastHealAttemptMs: number;
  healCooldownMs?: number;
}): 'push' | 'heal-pull-merge-push' | 'defer' {
  if (params.cloudReady) return 'push';
  if (params.isOffline) return 'defer';
  const cooldown = params.healCooldownMs ?? 3_000;
  if (params.nowMs - params.lastHealAttemptMs < cooldown) return 'defer';
  return 'heal-pull-merge-push';
}

export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'error';

interface AppContextType {
  state: AppState;
  dispatch: React.Dispatch<AppAction>;
  addHabit: (habit: Omit<Habit, 'id' | 'createdAt' | 'archived'>) => void;
  moveHabit: (id: string, dir: -1 | 1) => void;
  addCheckin: (habitId: string, date?: string, note?: string) => void;
  removeCheckin: (habitId: string, date?: string) => void;
  toggleSkipCheckin: (habitId: string, date?: string, note?: string) => void;
  isSkippedOnDate: (habitId: string, date?: string) => boolean;
  updateCheckinNote: (habitId: string, date: string, note: string, checkinId?: string) => void;
  getCheckinNote: (habitId: string, date?: string) => string;
  getCheckinCount: (habitId: string, date?: string) => number;
  isCheckedIn: (habitId: string, date?: string) => boolean;
  startPomodoro: (habit: Habit, date: string, isBreak?: boolean) => void;
  startStopwatch: (opts?: { name?: string; emoji?: string }) => void;
  stopPomodoro: () => void;
  pausePomodoro: () => void;
  resumePomodoro: () => void;
  startBreak: (phaseStartedAt?: number) => void;
  incrementCycle: () => void;
  addPomodoroRecord: (
    minutes: number,
    habitId?: string,
    date?: string,
    opts?: { mode?: 'pomodoro' | 'stopwatch'; note?: string },
  ) => void;
  addGoal: (data: Omit<Goal, 'id' | 'status' | 'currentValue' | 'createdAt'>) => void;
  updateGoal: (id: string, patch: Partial<Goal>) => void;
  incrementGoal: (id: string, delta: number, note?: string) => boolean;
  addGoalEvent: (id: string, date?: string, note?: string) => boolean;
  removeGoalEvent: (id: string, eventId: string) => void;
  removeGoalProgressEvent: (id: string, eventId: string) => void;
  refreshGoals: () => void;
  deleteGoal: (id: string) => void;
  startGoalPomodoro: (goal: Goal) => void;
  addCountdown: (data: Omit<Countdown, 'id' | 'createdAt'>) => void;
  updateCountdown: (id: string, patch: Partial<Countdown>) => void;
  deleteCountdown: (id: string) => void;
  updateSettings: (patch: Partial<AppSettings>) => void;
  /** 导入/覆盖本地状态；replaceCloud 用于「覆盖」模式同步清掉云端旧数据 */
  replaceState: (next: AppState, replaceCloud?: boolean) => void;
  /** 云同步状态与手动操作 */
  syncStatus: SyncStatus;
  lastSyncError: CloudSyncError | null;
  lastSyncWarnings: string[];
  lastSyncedAt: number | null;
  syncNow: (opts?: { replace?: boolean }) => Promise<CloudPushResult>;
  pullFromCloud: () => Promise<CloudPullResult>;
  applyCloudRestore: (cloud: CloudPullResult, mode: 'merge' | 'replace') => Promise<void>;
  pendingLocalMigration: AppState | null;
  resolveLocalMigration: (action: 'merge' | 'skip') => Promise<void>;
}

const AppContext = createContext<AppContextType | null>(null);

export function AppProvider({ children, uid }: { children: ReactNode; uid?: string }) {
  const storageKey = `habit-${uid || 'local'}`;
  const [stateSnapshot, setStateSnapshot] = useState<AppState>(() => readStateFromStorage(storageKey));
  const latestState = useRef(stateSnapshot);
  const cloudReady = useRef(false);
  const pushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasPendingPushRef = useRef(false);
  const pullInFlightRef = useRef<Promise<void> | null>(null);
  const lastForegroundSyncRef = useRef(0);
  const lastHealAttemptRef = useRef(0);

  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [lastSyncError, setLastSyncError] = useState<CloudSyncError | null>(null);
  const [lastSyncWarnings, setLastSyncWarnings] = useState<string[]>([]);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [pendingLocalMigration, setPendingLocalMigration] = useState<AppState | null>(null);

  const cancelPendingPushTimer = useCallback(() => {
    if (pushTimerRef.current) {
      clearTimeout(pushTimerRef.current);
      pushTimerRef.current = null;
    }
    hasPendingPushRef.current = false;
  }, []);

  // 自动备份：每次数据变化 1.5s 后覆盖写一份本机快照
  useEffect(() => {
    const t = setTimeout(() => saveAutoBackup(stateSnapshot), 1500);
    return () => clearTimeout(t);
  }, [stateSnapshot]);

  // 实时将用户偏好同步到运行时主题、语言与触感/音效引擎（云同步拉回新设置时也会自动生效）
  const prefTheme = stateSnapshot.settings?.theme;
  const prefColorTheme = stateSnapshot.settings?.colorTheme;
  const prefSoundEnabled = stateSnapshot.settings?.soundEnabled;
  const prefHapticEnabled = stateSnapshot.settings?.hapticEnabled;
  const prefLanguage = stateSnapshot.settings?.language;
  useEffect(() => {
    applyThemeSettings(prefTheme, prefColorTheme);
    setTapFeedbackSettings({
      soundEnabled: prefSoundEnabled !== false,
      hapticEnabled: prefHapticEnabled !== false,
    });
    if (prefLanguage === 'zh-CN' || prefLanguage === 'en') {
      setCurrentLanguage(prefLanguage);
    }
  }, [prefTheme, prefColorTheme, prefSoundEnabled, prefHapticEnabled, prefLanguage]);

  const syncLeaderboardNow = useCallback((stateForLb: AppState) => {
    if (!uid) return;
    const weekStartsOn = resolveWeekStartsOn(stateForLb.settings?.weekStartsOn, getCurrentLanguage());
    syncToLeaderboard(
      stateForLb.habits,
      stateForLb.checkins,
      stateForLb.pomodoroRecords || [],
      undefined,
      weekStartsOn,
    ).catch(() => {});
  }, [uid]);

  // 核心双向同步：先 Pull → 按 updatedAt + 墓碑合并 → 仅当本地有新改动时 Push
  // 通过 pullInFlightRef 合并并发触发（例如 Android 切回前台同时触发 visibilitychange 与 appStateChange）
  const runPullMergePush = useCallback((isCancelled?: () => boolean): Promise<void> => {
    if (!uid || !getSupabase()) return Promise.resolve();
    if (pullInFlightRef.current) return pullInFlightRef.current;

    lastHealAttemptRef.current = Date.now();
    const task = (async () => {
      setSyncStatus('syncing');
      try {
        const cloud = await pullAll();
        if (isCancelled?.()) return;

        // 关键：在 await 后重新读取 latestState.current，防止拉取期间用户的本地点击被覆盖丢失
        const prevSnap = latestState.current;
        const prevLbFp = fingerprintLeaderboardData(prevSnap);
        const { state: merged, needsPush } = mergeCloudAndLocalState(prevSnap, cloud);
        latestState.current = merged;
        writeStateToStorage(storageKey, merged);
        setStateSnapshot(merged);

        cloudReady.current = true;
        let warnings = [...cloud.warnings];

        if (needsPush || hasPendingPushRef.current) {
          cancelPendingPushTimer();
          const pushRes = await pushAll(merged);
          if (isCancelled?.()) return;
          warnings = Array.from(new Set([...warnings, ...pushRes.warnings]));
        }

        const nextLbFp = fingerprintLeaderboardData(merged);
        if (nextLbFp !== prevLbFp || needsPush) {
          syncLeaderboardNow(merged);
        }

        const now = Date.now();
        lastForegroundSyncRef.current = now;
        setLastSyncedAt(now);
        setLastSyncWarnings(warnings);
        setLastSyncError(null);
        setSyncStatus('synced');
        recordLastCloudSyncTime(now);
      } catch (e) {
        if (isCancelled?.()) return;
        setLastSyncError(classifyCloudError(e));
        setSyncStatus('error');
      } finally {
        pullInFlightRef.current = null;
      }
    })();

    pullInFlightRef.current = task;
    return task;
  }, [uid, storageKey, cancelPendingPushTimer, syncLeaderboardNow]);

  // 立即把待推送队列刷上云（切后台 / 关闭页前调用）
  const flushPendingPush = useCallback(() => {
    if (!uid || !getSupabase() || !hasPendingPushRef.current) return;
    if (!cloudReady.current) {
      const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
      if (!offline) {
        void runPullMergePush();
      }
      return;
    }
    cancelPendingPushTimer();
    const snap = latestState.current;
    pushAll(snap)
      .then((res) => {
        setLastSyncedAt(res.syncedAt);
        setLastSyncWarnings(res.warnings);
        setLastSyncError(null);
        setSyncStatus('synced');
        recordLastCloudSyncTime(res.syncedAt);
      })
      .catch((e) => {
        // 推送失败时保留待重试标记，待网络恢复时自动补推
        hasPendingPushRef.current = true;
        setLastSyncError(classifyCloudError(e));
        setSyncStatus('error');
      });
  }, [uid, cancelPendingPushTimer, runPullMergePush]);

  // ── 登录后检测离线数据迁移 + 首次 Pull→Merge→Push + 网络恢复自愈 + 切后台 flush ──
  useEffect(() => {
    // 未登录严格本地模式，绝不触发任何云端同步
    if (!uid || !getSupabase()) {
      cloudReady.current = false;
      return;
    }

    let cancelled = false;

    // 1. 检测是否存在未迁移的本机离线数据 (habit-local)
    try {
      const localRaw = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (localRaw) {
        const parsed = normalizeAppState(JSON.parse(localRaw));
        if (hasMeaningfulData(parsed)) {
          const fp = fingerprintState(parsed);
          const dismissed = localStorage.getItem(`habit-local-dismissed-${uid}`);
          if (dismissed !== fp) {
            setPendingLocalMigration(parsed);
          }
        }
      }
    } catch { /* ignore */ }

    // 2. 启动同步
    void runPullMergePush(() => cancelled);

    // 3. 网络恢复 / 切回前台自愈 + 切后台前强制 flush 防抖队列
    const onOnline = () => {
      if (cancelled) return;
      // 断网恢复后优先先拉后合并再推，避免盲推覆盖另一台设备在断网期间的新改动
      if (!cloudReady.current || hasPendingPushRef.current) {
        void runPullMergePush(() => cancelled);
      }
    };

    const onVisibilityChange = () => {
      if (cancelled) return;
      if (document.visibilityState === 'hidden') {
        flushPendingPush();
      } else if (document.visibilityState === 'visible') {
        const now = Date.now();
        if (!cloudReady.current || now - lastForegroundSyncRef.current > 15_000) {
          void runPullMergePush(() => cancelled);
        }
      }
    };

    const onPageHide = () => {
      if (!cancelled) flushPendingPush();
    };

    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);

    let capHandle: { remove: () => void } | undefined;
    if (Capacitor.isNativePlatform()) {
      CapacitorApp.addListener('appStateChange', ({ isActive }) => {
        if (cancelled) return;
        if (!isActive) {
          flushPendingPush();
        } else {
          const now = Date.now();
          if (!cloudReady.current || now - lastForegroundSyncRef.current > 15_000) {
            void runPullMergePush(() => cancelled);
          }
        }
      }).then((h) => { capHandle = h; }).catch(() => {});
    }

    return () => {
      cancelled = true;
      cancelPendingPushTimer();
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
      capHandle?.remove();
    };
  }, [uid, runPullMergePush, flushPendingPush, cancelPendingPushTimer]);

  const scheduleCloudPush = useCallback(() => {
    if (!uid || !getSupabase()) return;
    if (pushTimerRef.current) clearTimeout(pushTimerRef.current);
    hasPendingPushRef.current = true;
    pushTimerRef.current = setTimeout(() => {
      pushTimerRef.current = null;
      const decision = decideScheduledPushAction({
        cloudReady: cloudReady.current,
        isOffline: typeof navigator !== 'undefined' && navigator.onLine === false,
        nowMs: Date.now(),
        lastHealAttemptMs: lastHealAttemptRef.current,
      });
      if (decision === 'defer') return;
      if (decision === 'heal-pull-merge-push') {
        // 首次启动拉取因网络抖动失败时，绝不永久锁死后续推送：
        // 保持 hasPendingPushRef=true，并先拉取合并再自动补推（不盲推覆盖云端）。
        void runPullMergePush();
        return;
      }
      hasPendingPushRef.current = false;
      const snap = latestState.current;
      pushAll(snap)
        .then((res) => {
          setLastSyncedAt(res.syncedAt);
          setLastSyncWarnings(res.warnings);
          setLastSyncError(null);
          setSyncStatus('synced');
          recordLastCloudSyncTime(res.syncedAt);
        })
        .catch((e) => {
          // 推送失败保留待重试标记，避免网络恢复后漏推
          hasPendingPushRef.current = true;
          setLastSyncError(classifyCloudError(e));
          setSyncStatus('error');
        });
    }, 2000);
  }, [uid, runPullMergePush]);

  const persistDispatch = useCallback((action: AppAction, options?: { skipAutoPush?: boolean }) => {
    // 单次执行 appReducer 并将同一份快照同步到 ref、localStorage 与 React 状态，
    // 彻底避免 useReducer 二次执行导致 Checkin.id / updatedAt 在 UI 与云端分裂。
    const prevState = latestState.current;
    const newState = appReducer(prevState, action);
    latestState.current = newState;
    writeStateToStorage(storageKey, newState);
    setStateSnapshot(newState);
    if (!options?.skipAutoPush) {
      scheduleCloudPush();
    }
    const shouldSyncLb =
      action.type === 'ADD_HABIT' ||
      action.type === 'UPDATE_HABIT' ||
      action.type === 'DELETE_HABIT' ||
      action.type === 'ARCHIVE_HABIT' ||
      (action.type === 'UPDATE_SETTINGS' &&
        action.payload.weekStartsOn !== undefined &&
        action.payload.weekStartsOn !== prevState.settings?.weekStartsOn);
    if (shouldSyncLb) {
      syncLeaderboardNow(newState);
    }
  }, [storageKey, scheduleCloudPush, syncLeaderboardNow]);

  const addHabit = (data: Omit<Habit, 'id' | 'createdAt' | 'archived'>) => {
    const nowIso = new Date().toISOString();
    const habit: Habit = {
      ...data,
      id: generateId(),
      createdAt: nowIso,
      updatedAt: nowIso,
      archived: false,
    };
    persistDispatch({ type: 'ADD_HABIT', payload: habit });
  };

  const moveHabit = (id: string, dir: -1 | 1) => {
    persistDispatch({ type: 'MOVE_HABIT', payload: { id, dir } });
  };

  const syncLB = (habits: Habit[], checkins: Checkin[]) => {
    if (!uid) return;
    const weekStartsOn = resolveWeekStartsOn(latestState.current.settings?.weekStartsOn, getCurrentLanguage());
    syncToLeaderboard(
      habits,
      checkins,
      latestState.current.pomodoroRecords || [],
      undefined,
      weekStartsOn,
    ).catch(() => {});
  };

  const addCheckin = (habitId: string, date?: string, note?: string) => {
    const cur = latestState.current;
    const d = date || today();
    if (d > today()) return;
    const habit = cur.habits.find((h) => h.id === habitId);
    if (!habit) return;
    const cap = habit.dailyGoal ?? 1;
    const existingCount = cur.checkins.filter(
      (c) => c.habitId === habitId && c.date === d && !c.skipped,
    ).length;
    if (existingCount >= cap) return;
    persistDispatch({
      type: 'ADD_CHECKIN',
      payload: { habitId, date: d, ...(note?.trim() ? { note: note.trim() } : {}) },
    });
    const next = latestState.current;
    syncLB(next.habits, next.checkins);
  };

  const removeCheckin = (habitId: string, date?: string) => {
    persistDispatch({
      type: 'REMOVE_CHECKIN',
      payload: { habitId, date: date || today() },
    });
    syncLB(latestState.current.habits, latestState.current.checkins);
  };

  const toggleSkipCheckin = (habitId: string, date?: string, note?: string) => {
    const d = date || today();
    if (d > today()) return;
    const habit = latestState.current.habits.find((h) => h.id === habitId);
    if (!habit) return;
    persistDispatch({
      type: 'TOGGLE_SKIP_CHECKIN',
      payload: { habitId, date: d, ...(note?.trim() ? { note: note.trim() } : {}) },
    });
    syncLB(latestState.current.habits, latestState.current.checkins);
  };

  const isSkippedOnDate = (habitId: string, date?: string): boolean => {
    const d = date || today();
    return stateSnapshot.checkins.some(
      (c) => c.habitId === habitId && c.date === d && c.skipped === true,
    );
  };

  const updateCheckinNote = (habitId: string, date: string, note: string, checkinId?: string) => {
    persistDispatch({
      type: 'UPDATE_CHECKIN_NOTE',
      payload: { habitId, date, note, checkinId },
    });
  };

  const getCheckinNote = (habitId: string, date?: string): string => {
    const d = date || today();
    const matches = stateSnapshot.checkins.filter((c) => c.habitId === habitId && c.date === d);
    for (let i = matches.length - 1; i >= 0; i--) {
      if (matches[i].note?.trim()) return matches[i].note!.trim();
    }
    return '';
  };

  const getCheckinCount = (habitId: string, date?: string): number => {
    const d = date || today();
    return stateSnapshot.checkins.filter(
      (c) => c.habitId === habitId && c.date === d && !c.skipped,
    ).length;
  };

  const isCheckedIn = (habitId: string, date?: string): boolean => {
    const habit = stateSnapshot.habits.find((h) => h.id === habitId);
    if (!habit) return false;
    const d = date || today();
    const goal = habit.dailyGoal ?? 1;

    if (habit.frequency.type === 'daily' || habit.frequency.type === 'weekdays') {
      return getCheckinCount(habitId, d) >= goal;
    }

    const byDate = new Map<string, number>();
    stateSnapshot.checkins
      .filter((c) => c.habitId === habitId && !c.skipped)
      .forEach((c) => byDate.set(c.date, (byDate.get(c.date) || 0) + 1));

    if (habit.frequency.type === 'weekly') {
      const weekStartsOn = resolveWeekStartsOn(stateSnapshot.settings?.weekStartsOn, getCurrentLanguage());
      const { start: weekStartStr, end: weekEndStr } = getWeekRange(d, weekStartsOn);
      const validDays = [...byDate.entries()]
        .filter(([ds, n]) => ds >= weekStartStr && ds <= weekEndStr && n >= goal)
        .length;
      return validDays >= habit.frequency.count;
    }

    if (habit.frequency.type === 'monthly') {
      const monthPrefix = d.slice(0, 7);
      const validDays = [...byDate.entries()]
        .filter(([ds, n]) => ds.startsWith(monthPrefix) && n >= goal)
        .length;
      return validDays >= habit.frequency.count;
    }

    return false;
  };

  const startPomodoro = (habit: Habit, date: string, isBreak = false) => {
    unlockAudio();
    const payload: ActivePomodoro = {
      habitId: habit.id,
      habitName: habit.name,
      habitEmoji: habit.emoji,
      workMinutes: habit.pomodoroMinutes ?? 25,
      breakMinutes: habit.breakMinutes ?? 5,
      startedAt: Date.now(),
      totalCycles: 0,
      isBreak,
      phaseStartedAt: Date.now(),
      mode: 'pomodoro',
      date,
    };
    persistDispatch({ type: 'START_POMODORO', payload }, { skipAutoPush: true });
  };

  const startStopwatch = (opts?: { name?: string; emoji?: string }) => {
    unlockAudio();
    const now = Date.now();
    const payload: ActivePomodoro = {
      habitId: 'free-focus',
      habitName: opts?.name?.trim() || translate('pomo.defaultStopwatchName'),
      habitEmoji: opts?.emoji || '⏱️',
      workMinutes: 0,
      breakMinutes: 0,
      startedAt: now,
      totalCycles: 0,
      isBreak: false,
      phaseStartedAt: now,
      mode: 'stopwatch',
      date: today(),
    };
    persistDispatch({ type: 'START_POMODORO', payload }, { skipAutoPush: true });
  };

  const stopPomodoro = () => {
    persistDispatch({ type: 'STOP_POMODORO' }, { skipAutoPush: true });
  };

  const pausePomodoro = () => {
    persistDispatch({ type: 'PAUSE_POMODORO' }, { skipAutoPush: true });
  };

  const resumePomodoro = () => {
    persistDispatch({ type: 'RESUME_POMODORO' }, { skipAutoPush: true });
  };

  const startBreak = (phaseStartedAt?: number) => {
    persistDispatch(
      { type: 'START_BREAK', ...(phaseStartedAt !== undefined ? { payload: { phaseStartedAt } } : {}) },
      { skipAutoPush: true },
    );
  };

  const incrementCycle = () => {
    persistDispatch({ type: 'INCREMENT_CYCLE' }, { skipAutoPush: true });
  };

  const addPomodoroRecord = (
    minutes: number,
    habitId?: string,
    date?: string,
    opts?: { mode?: 'pomodoro' | 'stopwatch'; note?: string },
  ) => {
    const record: PomodoroRecord = {
      id: generateId(),
      date: date || today(),
      minutes,
      ...(habitId ? { habitId } : {}),
      ...(opts?.mode ? { mode: opts.mode } : {}),
      ...(opts?.note?.trim() ? { note: opts.note.trim() } : {}),
      updatedAt: new Date().toISOString(),
    };
    persistDispatch({ type: 'ADD_POMODORO_RECORD', payload: record });
    syncLeaderboardNow(latestState.current);
  };

  // ── 目标操作 ────────────────────────────
  const addGoal = (data: Omit<Goal, 'id' | 'status' | 'currentValue' | 'createdAt'>) => {
    const mode = data.mode ?? 'build';
    const nowIso = new Date().toISOString();
    const goal: Goal = {
      ...data,
      category: normalizeGoalCategory(data.category),
      id: generateId(),
      status: 'active',
      currentValue: 0,
      mode,
      events: data.events ?? [],
      unit: mode === 'quit-streak' ? translate('common.days') : mode === 'quit-quota' ? translate('common.times') : data.unit,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    persistDispatch({ type: 'ADD_GOAL', payload: goal });
  };

  const updateGoal = (id: string, patch: Partial<Goal>) => {
    const cur = latestState.current.goals.find((g) => g.id === id);
    if (!cur) return;
    persistDispatch({ type: 'UPDATE_GOAL', payload: { ...cur, ...patch } });
  };

  const incrementGoal = (id: string, delta: number, note?: string): boolean => {
    const goal = latestState.current.goals.find((g) => g.id === id);
    if (!goal || goal.status !== 'active') return false;
    if (goalMode(goal) !== 'build') return false;
    if (!Number.isFinite(delta) || delta <= 0) return false;
    const nextVal = Math.min(goal.targetValue, goal.currentValue + delta);
    const trimmedNote = note?.trim();
    persistDispatch({
      type: 'INCREMENT_GOAL',
      payload: {
        id,
        delta,
        ...(trimmedNote ? { note: trimmedNote } : {}),
      },
    });
    return nextVal >= goal.targetValue;
  };

  const addGoalEvent = (id: string, date?: string, note?: string): boolean => {
    const goal = latestState.current.goals.find((g) => g.id === id);
    if (!goal || goal.status !== 'active') return false;
    if (goalMode(goal) === 'build') return false;
    const d = date || today();
    if (d > today() || d < goal.startDate) return false;
    if (goal.endDate && d > goal.endDate) return false;
    if ((goal.events ?? []).some((e) => e.date === d)) return false;
    const event: GoalEvent = { id: generateId(), date: d, ...(note?.trim() ? { note: note.trim() } : {}) };
    const events = [...(goal.events ?? []), event].sort((a, b) => a.date.localeCompare(b.date));
    const next = evaluateGoal({ ...goal, events });
    persistDispatch({ type: 'UPDATE_GOAL', payload: next });
    return true;
  };

  const removeGoalProgressEvent = (id: string, eventId: string) => {
    persistDispatch({ type: 'REMOVE_GOAL_PROGRESS_EVENT', payload: { id, eventId } });
  };

  const removeGoalEvent = (id: string, eventId: string) => {
    const goal = latestState.current.goals.find((g) => g.id === id);
    if (!goal) return;
    if (goalMode(goal) === 'build') {
      removeGoalProgressEvent(id, eventId);
      return;
    }
    const events = (goal.events ?? []).filter((e) => e.id !== eventId);
    const next = evaluateGoal({ ...goal, events });
    persistDispatch({ type: 'UPDATE_GOAL', payload: next });
  };

  const refreshGoals = useCallback(() => {
    for (const goal of latestState.current.goals) {
      const next = evaluateGoal(goal);
      if (next !== goal) {
        persistDispatch({ type: 'UPDATE_GOAL', payload: next });
      }
    }
  }, [persistDispatch]);

  const deleteGoal = (id: string) => {
    persistDispatch({ type: 'DELETE_GOAL', payload: id });
  };

  const startGoalPomodoro = (goal: Goal) => {
    if (latestState.current.activePomodoro) return;
    unlockAudio();
    const payload: ActivePomodoro = {
      habitId: goal.id,
      goalId: goal.id,
      habitName: goal.name,
      habitEmoji: goal.emoji,
      workMinutes: 25,
      breakMinutes: 5,
      startedAt: Date.now(),
      totalCycles: 0,
      isBreak: false,
      phaseStartedAt: Date.now(),
      date: today(),
    };
    persistDispatch({ type: 'START_POMODORO', payload }, { skipAutoPush: true });
  };

  // ── 倒数日操作 ──────────────────────────
  const addCountdown = (data: Omit<Countdown, 'id' | 'createdAt'>) => {
    const nowIso = new Date().toISOString();
    const cd: Countdown = {
      ...data,
      id: generateId(),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    persistDispatch({ type: 'ADD_COUNTDOWN', payload: cd });
  };

  const updateCountdown = (id: string, patch: Partial<Countdown>) => {
    const cur = latestState.current.countdowns.find((c) => c.id === id);
    if (!cur) return;
    persistDispatch({ type: 'UPDATE_COUNTDOWN', payload: { ...cur, ...patch } });
  };

  const deleteCountdown = (id: string) => {
    persistDispatch({ type: 'DELETE_COUNTDOWN', payload: id });
  };

  const updateSettings = (patch: Partial<AppSettings>) => {
    persistDispatch({ type: 'UPDATE_SETTINGS', payload: patch });
  };

  // ── 导入 / 手动云备份 / 云端恢复 / 离线数据迁移 ─────────────────
  const replaceState = (next: AppState, replaceCloud = false) => {
    // 取消待执行的 2s 防抖定时器，杜绝双倍写库
    cancelPendingPushTimer();
    persistDispatch({ type: 'IMPORT_STATE', payload: next }, { skipAutoPush: true });

    if (!uid || !getSupabase()) return;

    setSyncStatus('syncing');
    pushAll(latestState.current, { replace: replaceCloud })
      .then((res) => {
        cloudReady.current = true;
        setLastSyncedAt(res.syncedAt);
        setLastSyncWarnings(res.warnings);
        setLastSyncError(null);
        setSyncStatus('synced');
        recordLastCloudSyncTime(res.syncedAt);
      })
      .catch((e) => {
        setLastSyncError(classifyCloudError(e));
        setSyncStatus('error');
      });
  };

  const syncNow = async (opts?: { replace?: boolean }): Promise<CloudPushResult> => {
    cancelPendingPushTimer();
    setSyncStatus('syncing');
    try {
      const res = await pushAll(latestState.current, { replace: opts?.replace });
      // 修复 cloudReady 死锁：手动备份成功后自愈开启自动同步
      cloudReady.current = true;
      setLastSyncedAt(res.syncedAt);
      setLastSyncWarnings(res.warnings);
      setLastSyncError(null);
      setSyncStatus('synced');
      recordLastCloudSyncTime(res.syncedAt);
      return res;
    } catch (e) {
      const ce = classifyCloudError(e);
      setLastSyncError(ce);
      setSyncStatus('error');
      throw ce;
    }
  };

  const pullFromCloud = async (): Promise<CloudPullResult> => {
    setSyncStatus('syncing');
    try {
      const res = await pullAll();
      setLastSyncWarnings(res.warnings);
      setLastSyncError(null);
      // 恢复预览被用户取消时，避免 syncStatus 永久卡在 'syncing'
      setSyncStatus(cloudReady.current ? 'synced' : 'idle');
      return res;
    } catch (e) {
      const ce = classifyCloudError(e);
      setLastSyncError(ce);
      setSyncStatus('error');
      throw ce;
    }
  };

  const applyCloudRestore = async (cloud: CloudPullResult, mode: 'merge' | 'replace'): Promise<void> => {
    saveAutoBackup(latestState.current);
    cancelPendingPushTimer();

    // replace 模式会按 schemaMissingTables 保留本机缺失表的数据；merge 模式直接原生合并并返回 needsPush
    const { state: nextState, needsPush } = buildCloudRestoreState(latestState.current, cloud, mode);

    persistDispatch({ type: 'IMPORT_STATE', payload: nextState }, { skipAutoPush: true });
    cloudReady.current = true;
    let warnings = [...cloud.warnings];

    if (mode === 'merge' && needsPush && uid && getSupabase()) {
      setSyncStatus('syncing');
      try {
        const pushRes = await pushAll(latestState.current);
        warnings = Array.from(new Set([...warnings, ...pushRes.warnings]));
      } catch (e) {
        hasPendingPushRef.current = true;
        const ce = classifyCloudError(e);
        setLastSyncError(ce);
        setLastSyncWarnings(warnings);
        setSyncStatus('error');
        showToast(translate('localMigration.toastRestorePushFail', { message: ce.message }));
        return;
      }
    }

    const now = Date.now();
    lastForegroundSyncRef.current = now;
    setLastSyncedAt(now);
    setLastSyncWarnings(warnings);
    setLastSyncError(null);
    setSyncStatus('synced');
    recordLastCloudSyncTime(now);
  };

  const resolveLocalMigration = async (action: 'merge' | 'skip'): Promise<void> => {
    if (!pendingLocalMigration || !uid) {
      setPendingLocalMigration(null);
      return;
    }

    if (action === 'skip') {
      try {
        localStorage.setItem(`habit-local-dismissed-${uid}`, fingerprintState(pendingLocalMigration));
      } catch { /* ignore */ }
      setPendingLocalMigration(null);
      return;
    }

    // 等待首次云端拉取完成再合并，防止用户点击过快在云端数据尚未落盘时覆盖空状态
    if (pullInFlightRef.current) {
      await pullInFlightRef.current.catch(() => {});
    }

    saveAutoBackup(latestState.current);
    const merged = importBackup(
      { state: pendingLocalMigration, source: 'app' },
      latestState.current,
      'merge',
    ).state;

    cancelPendingPushTimer();
    persistDispatch({ type: 'IMPORT_STATE', payload: merged }, { skipAutoPush: true });

    try {
      localStorage.removeItem(LOCAL_STORAGE_KEY);
      localStorage.removeItem(`habit-local-dismissed-${uid}`);
    } catch { /* ignore */ }
    setPendingLocalMigration(null);

    try {
      const res = await pushAll(latestState.current);
      cloudReady.current = true;
      setLastSyncedAt(res.syncedAt);
      setLastSyncWarnings(res.warnings);
      setLastSyncError(null);
      setSyncStatus('synced');
      recordLastCloudSyncTime(res.syncedAt);
      showToast(translate('localMigration.toastMerged'));
    } catch (e) {
      hasPendingPushRef.current = true;
      const ce = classifyCloudError(e);
      setLastSyncError(ce);
      setSyncStatus('error');
      showToast(translate('localMigration.toastMergedPushFail', { message: ce.message }));
    }
  };

  return (
    <AppContext.Provider
      value={{
        state: stateSnapshot,
        dispatch: persistDispatch,
        addHabit,
        moveHabit,
        addCheckin,
        removeCheckin,
        toggleSkipCheckin,
        isSkippedOnDate,
        updateCheckinNote,
        getCheckinNote,
        getCheckinCount,
        isCheckedIn,
        startPomodoro,
        startStopwatch,
        stopPomodoro,
        pausePomodoro,
        resumePomodoro,
        startBreak,
        incrementCycle,
        addPomodoroRecord,
        addGoal,
        updateGoal,
        incrementGoal,
        addGoalEvent,
        removeGoalEvent,
        removeGoalProgressEvent,
        refreshGoals,
        deleteGoal,
        startGoalPomodoro,
        addCountdown,
        updateCountdown,
        deleteCountdown,
        updateSettings,
        replaceState,
        syncStatus,
        lastSyncError,
        lastSyncWarnings,
        lastSyncedAt,
        syncNow,
        pullFromCloud,
        applyCloudRestore,
        pendingLocalMigration,
        resolveLocalMigration,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be inside AppProvider');
  return ctx;
}
