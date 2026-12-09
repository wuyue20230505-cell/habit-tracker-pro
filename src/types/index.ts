/** 习惯级提醒：本地 HH:mm，一天最多一次（与小程序字段一致） */
export interface HabitReminder {
  enabled: boolean;
  time: string;
}

/** 习惯时段分组 */
export type TimeOfDay = 'morning' | 'afternoon' | 'evening' | 'anytime';

export interface Habit {
  id: string;
  name: string;
  emoji: string;
  iconImage?: string;       // 小程序：自选本地图标（优先级高于 emoji）
  color: string;
  frequency: Frequency;
  targetWeekdays?: number[]; // 指定星期几（0=周日..6=周六），frequency.type === 'weekdays' 时生效
  timeOfDay?: TimeOfDay;     // 时段分组：早 / 中 / 晚 / 随时
  createdAt: string;
  updatedAt?: string;       // 最后修改时间（ISO），用于跨设备同步冲突合并
  sortOrder?: number;       // 自定义排序序号，跨设备保持一致顺序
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
  | { type: 'weekdays'; days?: number[] }
  | { type: 'weekly'; count: number }
  | { type: 'monthly'; count: number };

export interface Checkin {
  id: string;
  habitId: string;
  date: string;
  note?: string;
  /** 请假/跳过：保护连击不中断，不计入完成打卡次数 */
  skipped?: boolean;
  updatedAt?: string;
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
  /** 计时模式：倒计时番茄钟 / 正计时（默认 pomodoro） */
  mode?: 'pomodoro' | 'stopwatch';
  /** 启动时所在的打卡日期（翻到过去日期启动番茄钟时，完成要记回那一天） */
  date?: string;
}

export interface PomodoroRecord {
  id: string;
  date: string;
  minutes: number;
  habitId?: string;
  mode?: 'pomodoro' | 'stopwatch';
  note?: string;
  legacyId?: string;
  updatedAt?: string;
}

// ====== 目标 ======
export type GoalStatus = 'active' | 'completed' | 'abandoned';
// 底层统一采用稳定英文键；加载/导入旧版中文数据时自动无损映射，导出小程序时再映射回中文兼容。
// 「quit / 戒除」保留只为旧数据仍能显示颜色，新表单不再提供。
export type CanonicalGoalCategory =
  | 'study' | 'health' | 'finance' | 'life'
  | 'smoking' | 'diet' | 'sleep' | 'phone' | 'spending'
  | 'quit' | 'other';

export type LegacyGoalCategory =
  | '学习' | '健康' | '财务' | '生活'
  | '烟酒' | '饮食' | '熬夜' | '手机' | '消费'
  | '戒除' | '其他';

export type GoalCategory = CanonicalGoalCategory | LegacyGoalCategory;

/** 目标模式（与小程序一致，缺省按 build 处理） */
export type GoalMode = 'build' | 'quit-streak' | 'quit-quota';

/** 目标事件：戒除型（破戒/超限，同日最多一条）；养成型（推进记录，含增量 delta 与可选备注） */
export interface GoalEvent {
  id: string;
  date: string;      // YYYY-MM-DD，本地日期
  delta?: number;    // 养成型：本次实际推进量
  note?: string;     // 诱因 / 场景 / 书名备注，可选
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
  updatedAt?: string;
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
  updatedAt?: string;
  legacyId?: string; // 小程序迁移前的原始 ID
}

export type ThemeMode = 'system' | 'light' | 'dark';
export type ColorTheme = 'cream' | 'sage' | 'apricot' | 'mist';
export type WeekStartDay = 'monday' | 'sunday';
export type AppLanguage = 'zh-CN' | 'en';

export interface AppSettings {
  /** 专注时是否让屏幕常亮（默认关，省电） */
  keepScreenOn?: boolean;
  /** 外观模式：跟随系统 / 浅色 / 深色（默认 system） */
  theme?: ThemeMode;
  /** 4 套温润纸感主题：奶油纸 / 鼠尾草绿 / 暖杏米 / 静谧蓝（默认 cream） */
  colorTheme?: ColorTheme;
  /** 点击轻触音效（默认开） */
  soundEnabled?: boolean;
  /** 点击震动反馈（默认开） */
  hapticEnabled?: boolean;
  /** 每周起始日：周一 / 周日（默认 monday） */
  weekStartsOn?: WeekStartDay;
  /** 界面语言偏好（为 Phase 3 双语准备） */
  language?: AppLanguage;
  /** 打卡页是否按早/中/晚时段分组展示 */
  todayGroupByTime?: boolean;
  updatedAt?: string;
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
  deletedHabitIds: string[];     // 已删除习惯的墓碑 id，同步云端防止复活
  deletedCheckinIds: string[];   // 已删除打卡的墓碑 id，防止云端把它拉回来
  deletedGoalIds?: string[];     // 已删除目标的墓碑 id
  deletedCountdownIds?: string[]; // 已删除倒数日的墓碑 id
};

export type AppAction =
  | { type: 'ADD_HABIT'; payload: Habit }
  | { type: 'UPDATE_HABIT'; payload: Habit }
  | { type: 'DELETE_HABIT'; payload: string }
  | { type: 'ARCHIVE_HABIT'; payload: string }
  | { type: 'MOVE_HABIT'; payload: { id: string; dir: -1 | 1 } }
  | { type: 'ADD_CHECKIN'; payload: { habitId: string; date: string; note?: string } }
  | { type: 'REMOVE_CHECKIN'; payload: { habitId: string; date: string } }
  | { type: 'TOGGLE_SKIP_CHECKIN'; payload: { habitId: string; date: string; note?: string } }
  | { type: 'UPDATE_CHECKIN_NOTE'; payload: { habitId: string; date: string; note: string; checkinId?: string } }
  | { type: 'START_POMODORO'; payload: ActivePomodoro }
  | { type: 'STOP_POMODORO' }
  | { type: 'PAUSE_POMODORO' }
  | { type: 'RESUME_POMODORO' }
  | { type: 'START_BREAK'; payload?: { phaseStartedAt?: number } }
  | { type: 'INCREMENT_CYCLE' }
  | { type: 'ADD_POMODORO_RECORD'; payload: PomodoroRecord }
  | { type: 'ADD_GOAL'; payload: Goal }
  | { type: 'UPDATE_GOAL'; payload: Goal }
  | { type: 'INCREMENT_GOAL'; payload: { id: string; delta: number; note?: string; date?: string } }
  | { type: 'REMOVE_GOAL_PROGRESS_EVENT'; payload: { id: string; eventId: string } }
  | { type: 'DELETE_GOAL'; payload: string }
  | { type: 'ADD_COUNTDOWN'; payload: Countdown }
  | { type: 'UPDATE_COUNTDOWN'; payload: Countdown }
  | { type: 'DELETE_COUNTDOWN'; payload: string }
  | { type: 'UPDATE_SETTINGS'; payload: Partial<AppSettings> }
  | { type: 'IMPORT_STATE'; payload: AppState }
  | {
      type: 'CLOUD_SYNC';
      payload: {
        habits: Habit[];
        checkins: Checkin[];
        records: PomodoroRecord[];
        goals: Goal[];
        countdowns: Countdown[];
        settings?: AppSettings;
        deletedHabitIds: string[];
        deletedCheckinIds: string[];
        deletedGoalIds?: string[];
        deletedCountdownIds?: string[];
      };
    };
