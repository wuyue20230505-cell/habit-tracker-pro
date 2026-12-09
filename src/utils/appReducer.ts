import type { AppAction, AppState, Checkin, Countdown, Goal, GoalEvent, Habit } from '../types';
import { generateId, today } from './date';
import { normalizeAppState, STATE_VERSION } from './migration';

export const initialAppState: AppState = {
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
  deletedGoalIds: [],
  deletedCountdownIds: [],
};

export function appReducer(state: AppState, action: AppAction): AppState {
  const nowIso = new Date().toISOString();
  switch (action.type) {
    case 'ADD_HABIT': {
      const maxOrder = state.habits.reduce((m, h, idx) => Math.max(m, h.sortOrder ?? idx), -1);
      const habit: Habit = {
        ...action.payload,
        updatedAt: action.payload.updatedAt || nowIso,
        sortOrder: action.payload.sortOrder ?? maxOrder + 1,
      };
      return {
        ...state,
        habits: [...state.habits, habit],
        deletedHabitIds: state.deletedHabitIds.filter((id) => id !== habit.id),
      };
    }

    case 'UPDATE_HABIT':
      return {
        ...state,
        habits: state.habits.map((h) =>
          h.id === action.payload.id ? { ...action.payload, updatedAt: nowIso } : h,
        ),
      };

    case 'DELETE_HABIT': {
      const removedCheckins = state.checkins.filter((c) => c.habitId === action.payload);
      return {
        ...state,
        habits: state.habits.filter((h) => h.id !== action.payload),
        checkins: state.checkins.filter((c) => c.habitId !== action.payload),
        activePomodoro: state.activePomodoro?.habitId === action.payload ? null : state.activePomodoro,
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
          h.id === action.payload ? { ...h, archived: !h.archived, updatedAt: nowIso } : h,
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
      // 重建连续 sortOrder 并更新被移动条目的 updatedAt，让跨设备保持相同顺序
      const reindexed = arr.map((h, idx) =>
        idx === i || idx === j || h.sortOrder !== idx
          ? { ...h, sortOrder: idx, updatedAt: nowIso }
          : h,
      );
      return { ...state, habits: reindexed };
    }

    case 'ADD_CHECKIN': {
      const { habitId, date, note } = action.payload;
      // 若当天曾标记请假，真正打卡时自动清除请假记录并记入墓碑，防止云端复活冲突
      const skippedOnDay = state.checkins.filter(
        (c) => c.habitId === habitId && c.date === date && c.skipped,
      );
      const trimmedNote = note?.trim();
      const newCheckin: Checkin = {
        id: generateId(),
        habitId,
        date,
        ...(trimmedNote ? { note: trimmedNote } : {}),
        updatedAt: nowIso,
      };
      const baseCheckins =
        skippedOnDay.length > 0
          ? state.checkins.filter((c) => !(c.habitId === habitId && c.date === date && c.skipped))
          : state.checkins;
      return {
        ...state,
        checkins: [...baseCheckins, newCheckin],
        deletedCheckinIds:
          skippedOnDay.length > 0
            ? Array.from(new Set([...state.deletedCheckinIds, ...skippedOnDay.map((c) => c.id)]))
            : state.deletedCheckinIds,
      };
    }

    case 'REMOVE_CHECKIN': {
      const { habitId, date } = action.payload;
      // 仅撤销真实打卡（!c.skipped），不误删请假记录
      const idx = [...state.checkins].reverse().findIndex(
        (c) => c.habitId === habitId && c.date === date && !c.skipped,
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

    case 'TOGGLE_SKIP_CHECKIN': {
      const { habitId, date, note } = action.payload;
      const existingSkipped = state.checkins.filter(
        (c) => c.habitId === habitId && c.date === date && c.skipped,
      );
      if (existingSkipped.length > 0) {
        return {
          ...state,
          checkins: state.checkins.filter(
            (c) => !(c.habitId === habitId && c.date === date && c.skipped),
          ),
          deletedCheckinIds: Array.from(
            new Set([...state.deletedCheckinIds, ...existingSkipped.map((c) => c.id)]),
          ),
        };
      }
      // 标记请假护连击：清理当日已有记录（记入墓碑）并写入一条 skipped=true 记录，保证语义互斥清晰
      const existingOnDay = state.checkins.filter(
        (c) => c.habitId === habitId && c.date === date,
      );
      const trimmedNote = note?.trim();
      const skipRecord: Checkin = {
        id: generateId(),
        habitId,
        date,
        skipped: true,
        ...(trimmedNote ? { note: trimmedNote } : {}),
        updatedAt: nowIso,
      };
      return {
        ...state,
        checkins: [
          ...state.checkins.filter((c) => !(c.habitId === habitId && c.date === date)),
          skipRecord,
        ],
        deletedCheckinIds:
          existingOnDay.length > 0
            ? Array.from(new Set([...state.deletedCheckinIds, ...existingOnDay.map((c) => c.id)]))
            : state.deletedCheckinIds,
      };
    }

    case 'UPDATE_CHECKIN_NOTE': {
      const { habitId, date, note, checkinId } = action.payload;
      const trimmed = note.trim();

      if (checkinId) {
        const targetIdx = state.checkins.findIndex((c) => c.id === checkinId);
        if (targetIdx === -1) return state;
        return {
          ...state,
          checkins: state.checkins.map((c, idx) => {
            if (idx !== targetIdx) return c;
            const next: Checkin = { ...c, updatedAt: nowIso };
            if (trimmed) next.note = trimmed;
            else delete next.note;
            return next;
          }),
        };
      }

      // 按天更新/清空笔记：
      // - 清空时：清掉当天所有记录的 note，避免多次打卡时清不掉较早一条的残留笔记；
      // - 写入时：优先更新当天最后一条已有笔记的记录（与 getCheckinNote 读取口径一致），
      //   若当天均无笔记则写到当天最后一条记录，同时清掉同日其他记录上的旧笔记避免时间轴重复。
      if (!trimmed) {
        let changed = false;
        const nextCheckins = state.checkins.map((c) => {
          if (c.habitId === habitId && c.date === date && c.note !== undefined) {
            changed = true;
            const next: Checkin = { ...c, updatedAt: nowIso };
            delete next.note;
            return next;
          }
          return c;
        });
        return changed ? { ...state, checkins: nextCheckins } : state;
      }

      let targetIdx = -1;
      for (let i = state.checkins.length - 1; i >= 0; i--) {
        const c = state.checkins[i];
        if (c.habitId === habitId && c.date === date && c.note?.trim()) {
          targetIdx = i;
          break;
        }
      }
      if (targetIdx === -1) {
        for (let i = state.checkins.length - 1; i >= 0; i--) {
          const c = state.checkins[i];
          if (c.habitId === habitId && c.date === date) {
            targetIdx = i;
            break;
          }
        }
      }
      if (targetIdx === -1) return state;

      return {
        ...state,
        checkins: state.checkins.map((c, idx) => {
          if (idx === targetIdx) {
            return { ...c, note: trimmed, updatedAt: nowIso };
          }
          if (c.habitId === habitId && c.date === date && c.note !== undefined) {
            const next: Checkin = { ...c, updatedAt: nowIso };
            delete next.note;
            return next;
          }
          return c;
        }),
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
          phaseStartedAt: action.payload?.phaseStartedAt ?? Date.now(),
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
      return {
        ...state,
        pomodoroRecords: [
          ...(state.pomodoroRecords || []),
          { ...action.payload, updatedAt: action.payload.updatedAt || nowIso },
        ],
      };

    case 'ADD_GOAL': {
      const goal: Goal = { ...action.payload, updatedAt: action.payload.updatedAt || nowIso };
      return {
        ...state,
        goals: [...state.goals, goal],
        deletedGoalIds: (state.deletedGoalIds || []).filter((id) => id !== goal.id),
      };
    }

    case 'UPDATE_GOAL':
      return {
        ...state,
        goals: state.goals.map((g) =>
          g.id === action.payload.id ? { ...action.payload, updatedAt: nowIso } : g,
        ),
      };

    case 'INCREMENT_GOAL': {
      const { id, delta, note, date } = action.payload;
      if (!Number.isFinite(delta) || delta <= 0) return state;
      return {
        ...state,
        goals: state.goals.map((g) => {
          if (g.id !== id || g.status !== 'active') return g;
          if ((g.mode ?? 'build') !== 'build') return g;
          const nextVal = Math.min(g.targetValue, g.currentValue + delta);
          const actualDelta = nextVal - g.currentValue;
          if (actualDelta <= 0) return g;
          const completed = nextVal >= g.targetValue;
          const trimmedNote = note?.trim();
          const event: GoalEvent = {
            id: generateId(),
            date: date || today(),
            delta: actualDelta,
            ...(trimmedNote ? { note: trimmedNote } : {}),
          };
          return {
            ...g,
            currentValue: nextVal,
            events: [...(g.events ?? []), event],
            status: completed ? ('completed' as const) : g.status,
            completedAt: completed ? nowIso : g.completedAt,
            updatedAt: nowIso,
          };
        }),
      };
    }

    case 'REMOVE_GOAL_PROGRESS_EVENT': {
      const { id, eventId } = action.payload;
      return {
        ...state,
        goals: state.goals.map((g) => {
          if (g.id !== id) return g;
          if ((g.mode ?? 'build') !== 'build') return g;
          const target = (g.events ?? []).find((e) => e.id === eventId);
          if (!target) return g;
          const events = (g.events ?? []).filter((e) => e.id !== eventId);
          const deduct = typeof target.delta === 'number' && Number.isFinite(target.delta) && target.delta > 0
            ? target.delta
            : 0;
          const nextVal = Math.max(0, g.currentValue - deduct);
          const stillCompleted = nextVal >= g.targetValue;
          const nextStatus =
            g.status === 'abandoned'
              ? 'abandoned'
              : stillCompleted
                ? ('completed' as const)
                : ('active' as const);
          const nextGoal: Goal = {
            ...g,
            currentValue: nextVal,
            events,
            status: nextStatus,
            updatedAt: nowIso,
          };
          if (nextStatus !== 'completed') {
            delete nextGoal.completedAt;
          }
          return nextGoal;
        }),
      };
    }

    case 'DELETE_GOAL': {
      const activeMatchesGoal =
        state.activePomodoro?.goalId === action.payload ||
        state.activePomodoro?.habitId === action.payload;
      return {
        ...state,
        goals: state.goals.filter((g) => g.id !== action.payload),
        activePomodoro: activeMatchesGoal ? null : state.activePomodoro,
        deletedGoalIds: Array.from(new Set([...(state.deletedGoalIds || []), action.payload])),
      };
    }

    case 'ADD_COUNTDOWN': {
      const cd: Countdown = { ...action.payload, updatedAt: action.payload.updatedAt || nowIso };
      return {
        ...state,
        countdowns: [...state.countdowns, cd],
        deletedCountdownIds: (state.deletedCountdownIds || []).filter((id) => id !== cd.id),
      };
    }

    case 'UPDATE_COUNTDOWN':
      return {
        ...state,
        countdowns: state.countdowns.map((c) =>
          c.id === action.payload.id ? { ...action.payload, updatedAt: nowIso } : c,
        ),
      };

    case 'DELETE_COUNTDOWN':
      return {
        ...state,
        countdowns: state.countdowns.filter((c) => c.id !== action.payload),
        deletedCountdownIds: Array.from(new Set([...(state.deletedCountdownIds || []), action.payload])),
      };

    case 'UPDATE_SETTINGS':
      return {
        ...state,
        settings: {
          ...state.settings,
          ...action.payload,
          updatedAt: nowIso,
        },
      };

    case 'IMPORT_STATE':
      return normalizeAppState(action.payload);

    case 'CLOUD_SYNC':
      return {
        ...state,
        version: STATE_VERSION,
        settings: action.payload.settings ?? state.settings,
        habits: action.payload.habits,
        checkins: action.payload.checkins,
        pomodoroRecords: action.payload.records,
        goals: action.payload.goals || [],
        countdowns: action.payload.countdowns || [],
        deletedHabitIds: action.payload.deletedHabitIds || [],
        deletedCheckinIds: action.payload.deletedCheckinIds || [],
        deletedGoalIds: action.payload.deletedGoalIds || [],
        deletedCountdownIds: action.payload.deletedCountdownIds || [],
      };

    default:
      return state;
  }
}
