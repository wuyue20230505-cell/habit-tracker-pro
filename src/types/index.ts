/** 习惯级提醒：本地 HH:mm，一天最多一次（与小程序字段一致） */
export interface HabitReminder {
  enabled: boolean;
  time: string;
}

export interface Habit {
  id: string;
  name: string;
  emoji: string;
  iconImage?: string;       // 小程序：自选本地图标（优先级高于 emoji）
  color: string;
  frequency: Frequency;
  createdAt: string;
  archived: boolean;
  usePomodoro?: boolean;
  pomodoroMinutes?: number;
  breakMinutes?: number;
  dailyGoal?: number;
  unit?: string;            // 小程序：量化单位（杯 / 分钟 / 页）
  amountPerCheckin?: number; // 小程序：每次打卡计入多少单位，默认 1
  reminder?: HabitReminder;  // 小程序：习惯级提醒
  excludeHolidays?: boolean; // 每天频率：法定节假日跳过打卡
  excludeWeekends?: boolean; // 每天频率：周末休息跳过打卡
  /** 从小程序迁移前的原始 ID；导出回小程序时用它，避免两端新增重复副本 */
  legacyId?: string;
}

export type Frequency =
  | { type: 'daily'; count?: number }
  | { type: 'weekly'; count: number }
  | { type: 'monthly'; count: number };

export interface Checkin {
  id: string;
  habitId: string;
  date: string;
  note?: string;
}

export interface ActivePomodoro {
  habitId: string;
  habitName: string;
  habitEmoji: string;
  workMinutes: number;
  breakMinutes: number;
  startedAt: number;
  totalCycles: number;  // completed work cycles
  isBreak: boolean;
  phaseStartedAt: number;
  /** 暂停时的时间戳；存在时表示当前处于暂停状态 */
  pausedAt?: number;
  goalId?: string;
  /** 启动时所在的打卡日期（翻到过去日期启动番茄钟时，完成要记回那一天） */
  date?: string;
}

export interface PomodoroRecord {
  id: string;
  date: string;
  minutes: number;
  habitId?: string;
  legacyId?: string;
}

// ====== 目标 ======
export type GoalStatus = 'active' | 'completed' | 'abandoned';
// 养成型：学习/健康/财务/生活/其他；限额戒除：烟酒/饮食/熬夜/手机/消费/其他。
// 「戒除」保留只为旧数据仍能显示颜色，新表单不再提供。
export type GoalCategory =
  | '学习' | '健康' | '财务' | '生活'
  | '烟酒' | '饮食' | '熬夜' | '手机' | '消费'
  | '戒除' | '其他';

/** 目标模式（与小程序一致，缺省按 build 处理） */
export type GoalMode = 'build' | 'quit-streak' | 'quit-quota';

/** 戒除型事件：连续型=破戒，限额型=超限。同一天最多一条 */
export interface GoalEvent {
  id: string;
  date: string;      // YYYY-MM-DD，本地日期
  note?: string;     // 诱因 / 场景，可选
}

export interface Goal {
  id: string;
  name: string;
  emoji: string;
  iconImage?: string;
  category: GoalCategory;
  targetValue: number;
  currentValue: number;
  unit: string;
  startDate: string;
  endDate?: string;
  status: GoalStatus;
  createdAt: string;
  completedAt?: string;
  remindEnabled?: boolean;
  mode?: GoalMode;
  events?: GoalEvent[];             // 仅戒除型使用
  outcome?: 'met' | 'exceeded';     // 周期结束时的结论
  legacyId?: string;                // 小程序迁移前的原始 ID
}

// ====== 倒数日 ======
export type CountdownRepeat = 'none' | 'weekly' | 'monthly' | 'yearly';
export type CalendarType = 'solar' | 'lunar';

export interface Countdown {
  id: string;
  name: string;
  color: string;
  targetDate: string;
  calendarType: CalendarType;
  repeat: CountdownRepeat;
  note?: string;
  image?: string;
  borderColor?: string;
  pinned?: boolean;
  remindEnabled?: boolean;
  skipHolidays?: boolean; // 倒数只统计工作日（跳过法定节假日）
  skipWeekends?: boolean; // 倒数只统计工作日（跳过周末休息）
  excludeHolidays?: boolean; // 小程序字段：与 skipHolidays 同义，迁移时双向映射
  createdAt: string;
  legacyId?: string; // 小程序迁移前的原始 ID
}

export interface AppSettings {
  /** 专注时是否让屏幕常亮（默认关，省电） */
  keepScreenOn?: boolean;
}

// ====== 全局状态 ======
export type AppState = {
  version?: number;
  settings?: AppSettings;
  habits: Habit[];
  checkins: Checkin[];
  activePomodoro: ActivePomodoro | null;
  pomodoroRecords: PomodoroRecord[];
  goals: Goal[];
  countdowns: Countdown[];
  deletedHabitIds: string[]; // 已删除习惯的墓碑 id，同步云端防止复活
  deletedCheckinIds: string[]; // 已删除打卡的墓碑 id，防止云端把它拉回来
};

export type AppAction =
  | { type: 'ADD_HABIT'; payload: Habit }
  | { type: 'UPDATE_HABIT'; payload: Habit }
  | { type: 'DELETE_HABIT'; payload: string }
  | { type: 'ARCHIVE_HABIT'; payload: string }
  | { type: 'MOVE_HABIT'; payload: { id: string; dir: -1 | 1 } }
  | { type: 'ADD_CHECKIN'; payload: { habitId: string; date: string } }
  | { type: 'REMOVE_CHECKIN'; payload: { habitId: string; date: string } }
  | { type: 'START_POMODORO'; payload: ActivePomodoro }
  | { type: 'STOP_POMODORO' }
  | { type: 'PAUSE_POMODORO' }
  | { type: 'RESUME_POMODORO' }
  | { type: 'START_BREAK' }
  | { type: 'INCREMENT_CYCLE' }
  | { type: 'ADD_POMODORO_RECORD'; payload: PomodoroRecord }
  | { type: 'ADD_GOAL'; payload: Goal }
  | { type: 'UPDATE_GOAL'; payload: Goal }
  | { type: 'INCREMENT_GOAL'; payload: { id: string; delta: number } }
  | { type: 'DELETE_GOAL'; payload: string }
  | { type: 'ADD_COUNTDOWN'; payload: Countdown }
  | { type: 'UPDATE_COUNTDOWN'; payload: Countdown }
  | { type: 'DELETE_COUNTDOWN'; payload: string }
  | { type: 'IMPORT_STATE'; payload: AppState }
  | { type: 'CLOUD_SYNC'; payload: { habits: Habit[]; checkins: Checkin[]; records: PomodoroRecord[]; goals: Goal[]; countdowns: Countdown[]; deletedHabitIds: string[]; deletedCheckinIds: string[] } };
