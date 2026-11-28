import { createContext, useContext, useReducer, useEffect, useRef, type ReactNode } from 'react';
import type { AppState, AppAction, Habit, Checkin, ActivePomodoro, Goal, GoalEvent, Countdown } from '../types';
import { formatLocalDate, generateId, today } from '../utils/date';
import { evaluateGoal, goalMode } from '../utils/goals';
import { useLocalStorage } from '../hooks/useLocalStorage';
import { syncToLeaderboard } from '../utils/leaderboardSync';
import { pushAll, pullAll } from '../utils/cloudSync';
import { supabase } from '../lib/supabase';
import { normalizeAppState, saveAutoBackup, STATE_VERSION } from '../utils/migration';

const initialState: AppState = {
  version: STATE_VERSION,
  settings: {},
  habits: [],
  checkins: [],
  activePomodoro: null,
  pomodoroRecords: [],
  goals: [],
  countdowns: [],
  deletedHabitIds: [],
  deletedCheckinIds: [],
};

function reducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case 'ADD_HABIT':
      return { ...state, habits: [...state.habits, action.payload] };

    case 'UPDATE_HABIT':
      return {
        ...state,
        habits: state.habits.map((h) =>
          h.id === action.payload.id ? action.payload : h
        ),
      };

    case 'DELETE_HABIT': {
      const removedCheckins = state.checkins.filter((c) => c.habitId === action.payload);
      return {
        ...state,
        habits: state.habits.filter((h) => h.id !== action.payload),
        checkins: state.checkins.filter((c) => c.habitId !== action.payload),
        activePomodoro: state.activePomodoro?.habitId === action.payload ? null : state.activePomodoro,
        // 墓碑：记录已删除 id，随 push 同步云端，防止其他设备把它推回来
        deletedHabitIds: state.deletedHabitIds.includes(action.payload)
          ? state.deletedHabitIds
          : [...state.deletedHabitIds, action.payload],
        deletedCheckinIds: Array.from(new Set([
          ...state.deletedCheckinIds,
          ...removedCheckins.map((c) => c.id),
        ])),
      };
    }

    case 'ARCHIVE_HABIT': {
      const target = state.habits.find((h) => h.id === action.payload);
      const willArchive = target ? !target.archived : false;
      return {
        ...state,
        habits: state.habits.map((h) =>
          h.id === action.payload ? { ...h, archived: !h.archived } : h
        ),
        activePomodoro: willArchive && state.activePomodoro?.habitId === action.payload ? null : state.activePomodoro,
      };
    }

    case 'MOVE_HABIT': {
      const { id, dir } = action.payload;
      const arr = [...state.habits];
      const i = arr.findIndex((h) => h.id === id);
      if (i < 0) return state;
      let j = i + dir;
      while (j >= 0 && j < arr.length && arr[j].archived !== arr[i].archived) j += dir;
      if (j < 0 || j >= arr.length) return state;
      [arr[i], arr[j]] = [arr[j], arr[i]];
      return { ...state, habits: arr };
    }

    case 'ADD_CHECKIN': {
      const { habitId, date } = action.payload;
      const newCheckin: Checkin = { id: generateId(), habitId, date };
      return { ...state, checkins: [...state.checkins, newCheckin] };
    }

    case 'REMOVE_CHECKIN': {
      const { habitId, date } = action.payload;
      const idx = [...state.checkins].reverse().findIndex(
        (c) => c.habitId === habitId && c.date === date
      );
      if (idx === -1) return state;
      const realIdx = state.checkins.length - 1 - idx;
      const removed = state.checkins[realIdx];
      return {
        ...state,
        checkins: state.checkins.filter((_, i) => i !== realIdx),
        deletedCheckinIds: Array.from(new Set([...state.deletedCheckinIds, removed.id])),
      };
    }

    case 'START_POMODORO':
      return { ...state, activePomodoro: action.payload };

    case 'STOP_POMODORO':
      return { ...state, activePomodoro: null };

    case 'PAUSE_POMODORO':
      if (!state.activePomodoro || state.activePomodoro.pausedAt) return state;
      return {
        ...state,
        activePomodoro: {
          ...state.activePomodoro,
          pausedAt: Date.now(),
        },
      };

    case 'RESUME_POMODORO': {
      if (!state.activePomodoro || !state.activePomodoro.pausedAt) return state;
      const pausedDuration = Math.max(0, Date.now() - state.activePomodoro.pausedAt);
      const { pausedAt: _pausedAt, ...rest } = state.activePomodoro;
      return {
        ...state,
        activePomodoro: {
          ...rest,
          phaseStartedAt: rest.phaseStartedAt + pausedDuration,
        },
      };
    }

    case 'START_BREAK': {
      if (!state.activePomodoro) return state;
      const { pausedAt: _pausedAt, ...rest } = state.activePomodoro;
      return {
        ...state,
        activePomodoro: {
          ...rest,
          isBreak: true,
          phaseStartedAt: Date.now(),
        },
      };
    }

    case 'INCREMENT_CYCLE':
      if (!state.activePomodoro) return state;
      return {
        ...state,
        activePomodoro: {
          ...state.activePomodoro,
          totalCycles: state.activePomodoro.totalCycles + 1,
          isBreak: false,
          phaseStartedAt: Date.now(),
        },
      };

    case 'ADD_POMODORO_RECORD':
      return { ...state, pomodoroRecords: [...(state.pomodoroRecords || []), action.payload] };

    case 'ADD_GOAL':
      return { ...state, goals: [...state.goals, action.payload] };

    case 'UPDATE_GOAL':
      return {
        ...state,
        goals: state.goals.map((g) =>
          g.id === action.payload.id ? action.payload : g
        ),
      };

    case 'INCREMENT_GOAL': {
      const { id, delta } = action.payload;
      return {
        ...state,
        goals: state.goals.map((g) => {
          if (g.id !== id || g.status !== 'active') return g;
          const nextVal = Math.min(g.targetValue, g.currentValue + delta);
          const completed = nextVal >= g.targetValue;
          return {
            ...g,
            currentValue: nextVal,
            status: completed ? 'completed' as const : g.status,
            completedAt: completed ? new Date().toISOString() : g.completedAt,
          };
        }),
      };
    }

    case 'DELETE_GOAL':
      return {
        ...state,
        goals: state.goals.filter((g) => g.id !== action.payload),
      };

    case 'ADD_COUNTDOWN':
      return { ...state, countdowns: [...state.countdowns, action.payload] };

    case 'UPDATE_COUNTDOWN':
      return {
        ...state,
        countdowns: state.countdowns.map((c) =>
          c.id === action.payload.id ? action.payload : c
        ),
      };

    case 'DELETE_COUNTDOWN':
      return {
        ...state,
        countdowns: state.countdowns.filter((c) => c.id !== action.payload),
      };

    case 'IMPORT_STATE':
      return action.payload;

    case 'CLOUD_SYNC':
      return {
        ...state,
        version: STATE_VERSION,
        habits: action.payload.habits,
        checkins: action.payload.checkins,
        pomodoroRecords: action.payload.records,
        goals: action.payload.goals || [],
        countdowns: action.payload.countdowns || [],
        deletedHabitIds: action.payload.deletedHabitIds || [],
        deletedCheckinIds: action.payload.deletedCheckinIds || [],
      };

    default:
      return state;
  }
}

interface AppContextType {
  state: AppState;
  dispatch: React.Dispatch<AppAction>;
  addHabit: (habit: Omit<Habit, 'id' | 'createdAt' | 'archived'>) => void;
  moveHabit: (id: string, dir: -1 | 1) => void;
  addCheckin: (habitId: string, date?: string) => void;
  removeCheckin: (habitId: string, date?: string) => void;
  getCheckinCount: (habitId: string, date?: string) => number;
  isCheckedIn: (habitId: string, date?: string) => boolean;
  startPomodoro: (habit: Habit, date: string, isBreak?: boolean) => void;
  stopPomodoro: () => void;
  pausePomodoro: () => void;
  resumePomodoro: () => void;
  startBreak: () => void;
  incrementCycle: () => void;
  addPomodoroRecord: (minutes: number, habitId?: string, date?: string) => void;
  addGoal: (data: Omit<Goal, 'id' | 'status' | 'currentValue' | 'createdAt'>) => void;
  updateGoal: (id: string, patch: Partial<Goal>) => void;
  incrementGoal: (id: string, delta: number) => boolean;
  addGoalEvent: (id: string, date?: string, note?: string) => boolean;
  removeGoalEvent: (id: string, eventId: string) => void;
  refreshGoals: () => void;
  deleteGoal: (id: string) => void;
  startGoalPomodoro: (goal: Goal) => void;
  addCountdown: (data: Omit<Countdown, 'id' | 'createdAt'>) => void;
  updateCountdown: (id: string, patch: Partial<Countdown>) => void;
  deleteCountdown: (id: string) => void;
  /** 导入/覆盖本地状态；replaceCloud 用于「覆盖」模式同步清掉云端旧数据 */
  replaceState: (next: AppState, replaceCloud?: boolean) => void;
}

const AppContext = createContext<AppContextType | null>(null);

export function AppProvider({ children, uid }: { children: ReactNode; uid?: string }) {
  const storageKey = `habit-${uid || 'local'}`;
  const [rawState, setState] = useLocalStorage<AppState>(storageKey, initialState);
  const state: AppState = normalizeAppState({ ...initialState, ...rawState });
  const [stateSnapshot, dispatch] = useReducer(reducer, state);
  const cloudSynced = useRef(false);
  const cloudReady = useRef(false); // pullAll 完成后才允许 push
  const pushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 最新状态 ref：连续 dispatch（如番茄钟完成时 打卡+记录+切休息 连发）时，
  // React 批量更新只保留最后一次 setState 直接值，会丢中间状态，
  // 必须用 ref 同步推进派生，确保每次 action 都基于最新状态
  const latestState = useRef(stateSnapshot);

  // 自动备份：每次数据变化 1.5s 后覆盖写一份，导入/误删后可恢复
  useEffect(() => {
    const t = setTimeout(() => saveAutoBackup(stateSnapshot), 1500);
    return () => clearTimeout(t);
  }, [stateSnapshot]);

  // ── 登录后同步云端数据 ──
  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!session?.user) return;
      cloudSynced.current = true;
      cloudReady.current = false;

      // 先推送本地状态到云端，确保本地删除同步上去
      // 使用 latestState.current 而非闭包中的 state（后者在 effect 里是过时的）
      const local = latestState.current;
      pushAll(local.habits, local.checkins, local.pomodoroRecords || [], local.deletedHabitIds || [], local.deletedCheckinIds || [])
        .catch(() => {}) // 网络失败不阻塞后续流程
        .then(() => pullAll())
        .then((cloud) => {
          cloudReady.current = true;

          // 合并：本地优先覆盖云端同名 id，新增的取并集
          const mergeArr = <T extends { id: string }>(cloud: T[], local: T[]) => {
            const map = new Map<string, T>();
            // 云端先加入 → 本地后加入覆盖同名 → 本地胜
            [...cloud, ...local].forEach((x) => map.set(x.id, x));
            return [...map.values()];
          };
          // 墓碑并集：本地已删 + 云端已删，合并结果一律剔除
          const deletedHabitIds = Array.from(new Set([
            ...(local.deletedHabitIds || []),
            ...(cloud.deletedHabitIds || []),
          ]));
          const deletedCheckinIds = Array.from(new Set([
            ...(local.deletedCheckinIds || []),
            ...(cloud.deletedCheckinIds || []),
          ]));
          const habits = mergeArr(cloud.habits, local.habits).filter((h) => !deletedHabitIds.includes(h.id));
          const checkins = mergeArr(cloud.checkins, local.checkins).filter(
            (c) => !deletedHabitIds.includes(c.habitId) && !deletedCheckinIds.includes(c.id),
          );
          const records = mergeArr(cloud.records, local.pomodoroRecords || []);
          const goals = mergeArr((cloud as any).goals || [], local.goals || []);
          const countdowns = mergeArr((cloud as any).countdowns || [], local.countdowns || []);

          const newState: AppState = {
            version: STATE_VERSION,
            settings: latestState.current.settings,
            habits,
            checkins,
            // 云端同步不该把正在跑的番茄钟清掉（旧实现写成 null，刷新就丢计时）
            activePomodoro: latestState.current.activePomodoro,
            pomodoroRecords: records,
            goals,
            countdowns,
            deletedHabitIds,
            deletedCheckinIds,
          };
          setState(newState);
          latestState.current = newState;
          dispatch({ type: 'CLOUD_SYNC', payload: { habits, checkins, records, goals, countdowns, deletedHabitIds, deletedCheckinIds } });
        })
        // 云端拉取失败时保持 cloudReady=false：本地照常读写，等下次登录再同步
        .catch(() => { cloudReady.current = false; });
    }).catch(() => {});
  }, []);

  const persistDispatch = (action: AppAction) => {
    // 从 latestState 派生（同步推进），连续 dispatch 不丢中间状态
    const newState = reducer(latestState.current, action);
    latestState.current = newState;
    dispatch(action);
    setState(newState);
    // 登录后自动推送云端（用 ref 真正防抖，避免每次渲染重建函数导致失效）
    if (supabase && cloudSynced.current) {
      if (pushTimerRef.current) clearTimeout(pushTimerRef.current);
      pushTimerRef.current = setTimeout(() => {
        pushTimerRef.current = null;
        if (cloudReady.current) {
          const snap = latestState.current;
          // 后台同步失败不打扰用户；本地数据已由 useLocalStorage 落盘
          pushAll(snap.habits, snap.checkins, snap.pomodoroRecords || [], snap.deletedHabitIds || [], snap.deletedCheckinIds || []).catch(() => {});
        }
      }, 2000);
    }
  };

  const addHabit = (data: Omit<Habit, 'id' | 'createdAt' | 'archived'>) => {
    const habit: Habit = {
      ...data,
      id: generateId(),
      createdAt: new Date().toISOString(),
      archived: false,
    };
    persistDispatch({ type: 'ADD_HABIT', payload: habit });
  };

  const moveHabit = (id: string, dir: -1 | 1) => {
    persistDispatch({ type: 'MOVE_HABIT', payload: { id, dir } });
  };

  // ── 同步排行榜 ────────────────────────────
  const syncLB = (habits: Habit[], checkins: Checkin[]) => {
    // 排行榜是锦上添花：网络失败静默跳过，不影响打卡
    syncToLeaderboard(habits, checkins, latestState.current.pomodoroRecords || []).catch(() => {});
  };

  const addCheckin = (habitId: string, date?: string) => {
    const cur = latestState.current;
    const d = date || today();
    // 数据层不变量（对齐小程序）：禁止未来日期、禁止不存在的习惯 ID（如目标/自由专注）、禁止超过每日上限
    if (d > today()) return;
    const habit = cur.habits.find((h) => h.id === habitId);
    if (!habit) return;
    const cap = habit.dailyGoal ?? 1;
    const existingCount = cur.checkins.filter((c) => c.habitId === habitId && c.date === d).length;
    if (existingCount >= cap) return;
    persistDispatch({
      type: 'ADD_CHECKIN',
      payload: { habitId, date: d },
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

  const getCheckinCount = (habitId: string, date?: string): number => {
    const d = date || today();
    return stateSnapshot.checkins.filter(
      (c) => c.habitId === habitId && c.date === d
    ).length;
  };

  const isCheckedIn = (habitId: string, date?: string): boolean => {
    const habit = stateSnapshot.habits.find((h) => h.id === habitId);
    if (!habit) return false;
    const d = date || today();
    const goal = habit.dailyGoal ?? 1;

    // 每天习惯：当天打满 dailyGoal 才算完成
    if (habit.frequency.type === 'daily') {
      return getCheckinCount(habitId, d) >= goal;
    }

    // 周/月习惯：周期内「打满 dailyGoal 的天数」达到目标即完成
    // 与小程序 utils/frequency.ts 的 countValidDays 同一口径：
    // 1) 只数每天次数 >= dailyGoal 的日期；
    // 2) 不要求今天已经打卡（本周/本月目标可能前几天就完成了）。
    const byDate = new Map<string, number>();
    stateSnapshot.checkins
      .filter((c) => c.habitId === habitId)
      .forEach((c) => byDate.set(c.date, (byDate.get(c.date) || 0) + 1));

    if (habit.frequency.type === 'weekly') {
      const dt = new Date(d + 'T00:00:00');
      const day = dt.getDay();
      const monday = new Date(dt);
      monday.setDate(dt.getDate() - (day === 0 ? 6 : day - 1));
      const sunday = new Date(monday);
      sunday.setDate(monday.getDate() + 6);
      // 必须按本地时区格式化：toISOString 在东八区会把周一/周日各自退回前一天
      const mondayStr = formatLocalDate(monday);
      const sundayStr = formatLocalDate(sunday);
      const validDays = [...byDate.entries()]
        .filter(([ds, n]) => ds >= mondayStr && ds <= sundayStr && n >= goal)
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
      date,
    };
    persistDispatch({ type: 'START_POMODORO', payload });
  };

  const stopPomodoro = () => {
    persistDispatch({ type: 'STOP_POMODORO' });
  };

  const pausePomodoro = () => {
    persistDispatch({ type: 'PAUSE_POMODORO' });
  };

  const resumePomodoro = () => {
    persistDispatch({ type: 'RESUME_POMODORO' });
  };

  const startBreak = () => {
    persistDispatch({ type: 'START_BREAK' });
  };

  const incrementCycle = () => {
    persistDispatch({ type: 'INCREMENT_CYCLE' });
  };

  const addPomodoroRecord = (minutes: number, habitId?: string, date?: string) => {
    const record = {
      id: generateId(),
      date: date || today(),
      minutes,
      habitId,
    };
    persistDispatch({ type: 'ADD_POMODORO_RECORD', payload: record });
    // 用最新状态同步排行榜（persistDispatch 已同步推进 latestState）
    syncToLeaderboard(
      latestState.current.habits,
      latestState.current.checkins,
      latestState.current.pomodoroRecords || [],
    ).catch(() => {});
  };

  // ── 目标操作 ────────────────────────────
  const addGoal = (data: Omit<Goal, 'id' | 'status' | 'currentValue' | 'createdAt'>) => {
    const mode = data.mode ?? 'build';
    const goal: Goal = {
      ...data,
      id: generateId(),
      status: 'active',
      currentValue: 0,
      mode,
      events: data.events ?? [],
      unit: mode === 'quit-streak' ? '天' : mode === 'quit-quota' ? '次' : data.unit,
      createdAt: new Date().toISOString(),
    };
    persistDispatch({ type: 'ADD_GOAL', payload: goal });
  };

  const updateGoal = (id: string, patch: Partial<Goal>) => {
    const cur = latestState.current.goals.find((g) => g.id === id);
    if (!cur) return;
    persistDispatch({ type: 'UPDATE_GOAL', payload: { ...cur, ...patch } });
  };

  const incrementGoal = (id: string, delta: number): boolean => {
    const goal = latestState.current.goals.find((g) => g.id === id);
    if (!goal || goal.status !== 'active') return false;
    // 戒除型不走手动累加：连续型靠事件，限额型靠周期内次数
    if (goalMode(goal) !== 'build') return false;
    const nextVal = Math.min(goal.targetValue, goal.currentValue + delta);
    persistDispatch({ type: 'INCREMENT_GOAL', payload: { id, delta } });
    return nextVal >= goal.targetValue;
  };

  /** 记一笔破戒/超限。同一天只能记一次（幂等，防误点） */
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

  const removeGoalEvent = (id: string, eventId: string) => {
    const goal = latestState.current.goals.find((g) => g.id === id);
    if (!goal) return;
    const events = (goal.events ?? []).filter((e) => e.id !== eventId);
    const next = evaluateGoal({ ...goal, events });
    persistDispatch({ type: 'UPDATE_GOAL', payload: next });
  };

  /** 惰性重算（跨天/回到目标页时调用），不依赖定时器 */
  const refreshGoals = () => {
    for (const goal of latestState.current.goals) {
      const next = evaluateGoal(goal);
      if (next !== goal) {
        persistDispatch({ type: 'UPDATE_GOAL', payload: next });
      }
    }
  };

  const deleteGoal = (id: string) => {
    persistDispatch({ type: 'DELETE_GOAL', payload: id });
  };

  const startGoalPomodoro = (goal: Goal) => {
    if (latestState.current.activePomodoro) return;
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
    persistDispatch({ type: 'START_POMODORO', payload });
  };

  // ── 倒数日操作 ──────────────────────────
  const addCountdown = (data: Omit<Countdown, 'id' | 'createdAt'>) => {
    const cd: Countdown = {
      ...data,
      id: generateId(),
      createdAt: new Date().toISOString(),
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

  const replaceState = (next: AppState, replaceCloud = false) => {
    persistDispatch({ type: 'IMPORT_STATE', payload: next });
    if (replaceCloud && supabase && cloudSynced.current) {
      // 「覆盖」是用户明确选择：云端也清空重写，避免旧数据下次登录又合并回来
      pushAll(
        next.habits,
        next.checkins,
        next.pomodoroRecords || [],
        next.deletedHabitIds || [],
        next.deletedCheckinIds || [],
        { replace: true },
      ).catch(() => {});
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
        getCheckinCount,
        isCheckedIn,
        startPomodoro,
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
        refreshGoals,
        deleteGoal,
        startGoalPomodoro,
        addCountdown,
        updateCountdown,
        deleteCountdown,
        replaceState,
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
