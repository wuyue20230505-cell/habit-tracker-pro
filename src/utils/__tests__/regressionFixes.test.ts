import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  __resetAudioForTests,
  getPlayingState,
  getSoundscapeType,
  playTrack,
  resolvePomodoroPhaseTransition,
  startSoundscape,
  stopSoundscape,
  transitionPomodoroAudio,
} from '../audio';
import { decideScheduledPushAction } from '../../context/AppContext';
import { getPeriodStart, syncToLeaderboard } from '../leaderboardSync';
import { appReducer, initialAppState } from '../appReducer';
import { normalizeAppState, parseBackup, serializeBackup } from '../migration';
import { atTime, normalizeReminderTime, syncReminders } from '../notifications';
import type { AppState, Goal } from '../../types';

// ── Mocks for Capacitor LocalNotifications & Supabase ──
const mockIsNative = vi.hoisted(() => vi.fn(() => false));
const mockCheckPermissions = vi.hoisted(() => vi.fn<(...args: any[]) => Promise<any>>());
const mockRequestPermissions = vi.hoisted(() => vi.fn<(...args: any[]) => Promise<any>>());
const mockCreateChannel = vi.hoisted(() => vi.fn<(...args: any[]) => Promise<void>>(async () => {}));
const mockGetPending = vi.hoisted(() =>
  vi.fn<(...args: any[]) => Promise<{ notifications: { id: number }[] }>>(async () => ({ notifications: [] })),
);
const mockCancel = vi.hoisted(() => vi.fn<(...args: any[]) => Promise<void>>(async () => {}));
const mockSchedule = vi.hoisted(() => vi.fn<(...args: any[]) => Promise<void>>(async () => {}));
const mockCheckExact = vi.hoisted(() =>
  vi.fn<(...args: any[]) => Promise<{ exact_alarm: string }>>(async () => ({ exact_alarm: 'granted' })),
);

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => mockIsNative(),
  },
}));

vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: {
    createChannel: (...args: unknown[]) => mockCreateChannel(...args),
    checkPermissions: (...args: unknown[]) => mockCheckPermissions(...args),
    requestPermissions: (...args: unknown[]) => mockRequestPermissions(...args),
    getPending: (...args: unknown[]) => mockGetPending(...args),
    cancel: (...args: unknown[]) => mockCancel(...args),
    schedule: (...args: unknown[]) => mockSchedule(...args),
    checkExactNotificationSetting: (...args: unknown[]) => mockCheckExact(...args),
    changeExactNotificationSetting: vi.fn(async () => {}),
  },
}));

const mockGetSupabase = vi.hoisted(() => vi.fn());
vi.mock('../../lib/supabase', () => ({
  getSupabase: () => mockGetSupabase(),
  hasSupabaseConfig: () => Boolean(mockGetSupabase()),
}));

describe('1. 番茄钟「专注→休息→专注」音乐切换状态机与锁屏恢复', () => {
  const createdAudios: Array<{
    src: string;
    loop: boolean;
    volume: number;
    currentTime: number;
    playCalls: number;
    pauseCalls: number;
    play: () => Promise<void>;
    pause: () => void;
    removeAttribute: (name: string) => void;
  }> = [];
  const revokedUrls: string[] = [];

  beforeEach(() => {
    createdAudios.length = 0;
    revokedUrls.length = 0;
    __resetAudioForTests();

    class FakeAudio {
      src = '';
      loop = false;
      preload = '';
      volume = 1;
      currentTime = 0;
      playCalls = 0;
      pauseCalls = 0;
      constructor(src?: string) {
        if (src) this.src = src;
        createdAudios.push(this);
      }
      play() {
        this.playCalls++;
        return Promise.resolve();
      }
      pause() {
        this.pauseCalls++;
      }
      removeAttribute(name: string) {
        if (name === 'src') this.src = '';
      }
    }

    vi.stubGlobal('Audio', FakeAudio);
    vi.stubGlobal('URL', {
      createObjectURL: () => `blob:mock-${createdAudios.length + 1}`,
      revokeObjectURL: (u: string) => { revokedUrls.push(u); },
    });
  });

  afterEach(() => {
    __resetAudioForTests();
    vi.unstubAllGlobals();
  });

  it('专注播放内置音乐时切休息：干净停旧曲并复用单实例切换到默认休息曲（CN=mariage, EN=weapp-bird）', () => {
    startSoundscape('ocean', { edition: 'cn' });
    expect(getPlayingState()).toBe(true);
    expect(getSoundscapeType()).toBe('ocean');
    expect(createdAudios.length).toBe(1);

    const resCn = transitionPomodoroAudio('focus', 'break', { edition: 'cn' });
    expect(resCn).toEqual({ action: 'play-break', targetType: 'mariage', played: true });
    expect(getPlayingState()).toBe(true);
    expect(getSoundscapeType()).toBe('mariage');
    // 复用同一个已解锁 HTMLAudioElement，绝不新建第二轨造成叠音
    expect(createdAudios.length).toBe(1);
    expect(createdAudios[0].src).toBe('/mariage.mp3');
    expect(createdAudios[0].pauseCalls).toBeGreaterThanOrEqual(1);

    // break → focus 恢复原专注音乐 ocean
    const backRes = transitionPomodoroAudio('break', 'focus', { edition: 'cn' });
    expect(backRes).toEqual({ action: 'play-focus', targetType: 'ocean', played: true });
    expect(getSoundscapeType()).toBe('ocean');
    expect(createdAudios[0].src).toBe('/ocean.mp3');

    // 英文版切休息自动切换到 weapp-bird
    const resEn = transitionPomodoroAudio('focus', 'break', { edition: 'en' });
    expect(resEn).toEqual({ action: 'play-break', targetType: 'weapp-bird', played: true });
    expect(createdAudios[0].src).toBe('/weapp-music/bird.mp3');
  });

  it('专注播放本地上传音乐时切休息：释放 ObjectURL 并切到休息曲', () => {
    const blob = new Blob(['audio'], { type: 'audio/mp3' });
    playTrack('0', '我的专注歌', blob);
    expect(getPlayingState()).toBe(true);
    expect(getSoundscapeType()).toBe('slot0');

    const res = transitionPomodoroAudio('focus', 'break', { edition: 'cn' });
    expect(res.action).toBe('play-break');
    expect(getSoundscapeType()).toBe('mariage');
    expect(revokedUrls.length).toBe(1);
  });

  it('专注阶段设为静音/关闭时切休息：保持静音不强行放歌', () => {
    stopSoundscape({ clearFocusSelection: true });
    expect(getPlayingState()).toBe(false);

    const res = transitionPomodoroAudio('focus', 'break', { edition: 'cn' });
    expect(res).toEqual({ action: 'stop', targetType: 'none', played: false });
    expect(getPlayingState()).toBe(false);
    expect(getSoundscapeType()).toBe('none');
  });

  it('锁屏/切后台回来时间线解析：精准区分未到点、刚好跨进休息与已跨完休息', () => {
    const start = 1_700_000_000_000;
    const base = {
      isBreak: false,
      phaseStartedAt: start,
      workMinutes: 25,
      breakMinutes: 5,
    };

    // 专注未结束
    expect(resolvePomodoroPhaseTransition(base, start + 10 * 60_000)).toEqual({
      outcome: 'stay',
      completedWork: false,
    });

    // 锁屏回来刚好在休息第 2 分钟
    expect(resolvePomodoroPhaseTransition(base, start + 27 * 60_000)).toEqual({
      outcome: 'enter-break',
      breakStartedAt: start + 25 * 60_000,
      completedWork: true,
    });

    // 锁屏太久（40 分钟后），连 5 分钟休息也已结束 → 直接完成不误放休息曲
    expect(resolvePomodoroPhaseTransition(base, start + 40 * 60_000)).toEqual({
      outcome: 'finish-all',
      completedWork: true,
    });

    // 休息阶段到期
    expect(
      resolvePomodoroPhaseTransition({ ...base, isBreak: true }, start + 5 * 60_000),
    ).toEqual({ outcome: 'finish-break', completedWork: false });

    // 正计时与暂停状态绝不误触发倒计时结束
    expect(
      resolvePomodoroPhaseTransition({ ...base, mode: 'stopwatch' }, start + 99 * 60_000),
    ).toEqual({ outcome: 'stay', completedWork: false });
    expect(
      resolvePomodoroPhaseTransition({ ...base, pausedAt: start + 1000 }, start + 99 * 60_000),
    ).toEqual({ outcome: 'stay', completedWork: false });
  });
});

describe('2. 云同步断网防锁死决策（cloudReady=false 自愈）', () => {
  it('cloudReady=false 时离线延迟，恢复在线后走 heal-pull-merge-push 而非永久锁死', () => {
    expect(
      decideScheduledPushAction({
        cloudReady: false,
        isOffline: true,
        nowMs: 10_000,
        lastHealAttemptMs: 0,
      }),
    ).toBe('defer');

    expect(
      decideScheduledPushAction({
        cloudReady: false,
        isOffline: false,
        nowMs: 10_000,
        lastHealAttemptMs: 0,
      }),
    ).toBe('heal-pull-merge-push');

    // 冷却期内防高频重试
    expect(
      decideScheduledPushAction({
        cloudReady: false,
        isOffline: false,
        nowMs: 11_000,
        lastHealAttemptMs: 10_000,
        healCooldownMs: 3_000,
      }),
    ).toBe('defer');

    // cloudReady=true 直接 push
    expect(
      decideScheduledPushAction({
        cloudReady: true,
        isOffline: false,
        nowMs: 11_000,
        lastHealAttemptMs: 10_000,
      }),
    ).toBe('push');
  });
});

describe('3. 排行榜时区 ISO UTC 过滤与 weekStartsOn', () => {
  afterEach(() => {
    mockGetSupabase.mockReset();
  });

  it('getPeriodStart 返回完整 ISO UTC 时间戳，准确对应本地 00:00:00（防 UTC+8 凌晨漏榜）', () => {
    // 2026-12-06 是周日，凌晨 01:30 本地时间
    const localEarlySunday = new Date(2026, 11, 6, 1, 30, 0, 0);

    const dailyIso = getPeriodStart('daily_pomodoro', 'monday', localEarlySunday);
    expect(dailyIso).toBe(new Date(2026, 11, 6, 0, 0, 0, 0).toISOString());
    expect(dailyIso).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    // 01:30 本地时间必定 >= 当日起始 UTC 时间戳
    expect(localEarlySunday.toISOString() >= dailyIso!).toBe(true);

    // 周一起始：2026-12-06（周日）所在周起始为 2026-11-30（周一）00:00:00
    const weeklyMonIso = getPeriodStart('weekly_pomodoro', 'monday', localEarlySunday);
    expect(weeklyMonIso).toBe(new Date(2026, 10, 30, 0, 0, 0, 0).toISOString());

    // 周日起始：2026-12-06（周日）所在周起始就是 2026-12-06（周日）00:00:00
    const weeklySunIso = getPeriodStart('weekly_pomodoro', 'sunday', localEarlySunday);
    expect(weeklySunIso).toBe(new Date(2026, 11, 6, 0, 0, 0, 0).toISOString());

    // 月榜起始为本月 1 日 00:00:00
    const monthlyIso = getPeriodStart('monthly_pomodoro', 'monday', localEarlySunday);
    expect(monthlyIso).toBe(new Date(2026, 11, 1, 0, 0, 0, 0).toISOString());

    // 总榜不按时间过滤
    expect(getPeriodStart('total_pomodoro', 'monday', localEarlySunday)).toBeNull();
  });

  it('syncToLeaderboard 按 weekStartsOn 计算 weekly_checkins 与 weekly_pomodoro', async () => {
    vi.useFakeTimers();
    // 设定当前为 2026-12-06（周日）中午 12:00
    vi.setSystemTime(new Date(2026, 11, 6, 12, 0, 0, 0));

    const upsertPayloads: Record<string, unknown>[] = [];
    mockGetSupabase.mockReturnValue({
      auth: {
        getSession: async () => ({
          data: { session: { user: { id: 'u-1', email: 'a@b.com', user_metadata: {} } } },
        }),
      },
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: { longest_streak: 0 } }),
          }),
        }),
        upsert: async (payload: Record<string, unknown>) => {
          upsertPayloads.push(payload);
          return { error: null };
        },
      }),
    });

    const checkins = [
      { id: 'c1', habitId: 'h1', date: '2026-12-05' }, // 周六
      { id: 'c2', habitId: 'h1', date: '2026-12-06' }, // 周日
    ];
    const records = [
      { date: '2026-12-05', minutes: 25 },
      { date: '2026-12-06', minutes: 30 },
    ];

    await syncToLeaderboard([], checkins, records, 'Tester', 'monday');
    await syncToLeaderboard([], checkins, records, 'Tester', 'sunday');

    expect(upsertPayloads[0].weekly_checkins).toBe(2);
    expect(upsertPayloads[0].weekly_pomodoro).toBe(55);
    expect(upsertPayloads[1].weekly_checkins).toBe(1);
    expect(upsertPayloads[1].weekly_pomodoro).toBe(30);

    vi.useRealTimers();
  });
});

describe('4. 本地提醒稳定性（atTime 补零 / 串行互斥 / prompt-with-rationale / 超限降级）', () => {
  beforeEach(() => {
    mockIsNative.mockReturnValue(true);
    mockCreateChannel.mockClear();
    mockCheckPermissions.mockReset();
    mockRequestPermissions.mockReset();
    mockGetPending.mockReset().mockResolvedValue({ notifications: [] });
    mockCancel.mockReset().mockResolvedValue(undefined);
    mockSchedule.mockReset().mockResolvedValue(undefined);
    mockCheckExact.mockReset().mockResolvedValue({ exact_alarm: 'granted' });
  });

  afterEach(() => {
    mockIsNative.mockReturnValue(false);
  });

  it('normalizeReminderTime 与 atTime 对单位数小时与异常字符串安全兜底', () => {
    expect(normalizeReminderTime('8:5')).toBe('08:05');
    expect(normalizeReminderTime('9:30')).toBe('09:30');
    expect(normalizeReminderTime('29:75')).toBe('23:59');
    expect(normalizeReminderTime('bad')).toBe('20:00');

    const d = atTime('2026-12-10', '8:5');
    expect(Number.isNaN(d.getTime())).toBe(false);
    expect(d.getHours()).toBe(8);
    expect(d.getMinutes()).toBe(5);
  });

  it('权限为 prompt-with-rationale 且 requestPermission=true 时放行申请并正常排期', async () => {
    mockCheckPermissions.mockResolvedValue({ display: 'prompt-with-rationale' });
    mockRequestPermissions.mockResolvedValue({ display: 'granted' });

    const state: AppState = {
      ...initialAppState,
      habits: [
        {
          id: 'h1',
          name: '早起喝水',
          emoji: '💧',
          color: '#6366f1',
          frequency: { type: 'daily' },
          createdAt: '2026-12-01T00:00:00Z',
          archived: false,
          reminder: { enabled: true, time: '8:5' },
        },
      ],
    };

    const res = await syncReminders(state, () => false, { requestPermission: true });
    expect(mockRequestPermissions).toHaveBeenCalledTimes(1);
    expect(res.permission).toBe('granted');
    expect(res.scheduled).toBeGreaterThan(0);
  });

  it('并发触发 syncReminders 时串行互斥执行，绝不交叉执行 cancel/schedule', async () => {
    mockCheckPermissions.mockResolvedValue({ display: 'granted' });
    const events: string[] = [];
    let releaseFirstCancel!: () => void;
    let cancelCount = 0;

    mockGetPending.mockResolvedValue({ notifications: [{ id: 100_000 }] });
    mockCancel.mockImplementation(async () => {
      cancelCount++;
      const idx = cancelCount;
      events.push(`cancel-start-${idx}`);
      if (idx === 1) {
        await new Promise<void>((r) => { releaseFirstCancel = r; });
      }
      events.push(`cancel-end-${idx}`);
    });
    mockSchedule.mockImplementation(async () => {
      events.push(`schedule-${cancelCount}`);
    });

    const state: AppState = {
      ...initialAppState,
      habits: [
        {
          id: 'h1',
          name: '背单词',
          emoji: '📖',
          color: '#6366f1',
          frequency: { type: 'daily' },
          createdAt: '2026-12-01T00:00:00Z',
          archived: false,
          reminder: { enabled: true, time: '23:55' },
        },
      ],
    };

    const p1 = syncReminders(state, () => false);
    const p2 = syncReminders(state, () => false);

    // 等待第一轮卡在 cancel 处
    await new Promise((r) => setTimeout(r, 20));
    expect(events).toEqual(['cancel-start-1']);

    releaseFirstCancel();
    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1.scheduled).toBeGreaterThan(0);
    expect(r2.scheduled).toBeGreaterThan(0);
    // 严格串行：第一轮 schedule-1 完成后，第二轮 cancel-start-2 才开始
    expect(events).toEqual([
      'cancel-start-1',
      'cancel-end-1',
      'schedule-1',
      'cancel-start-2',
      'cancel-end-2',
      'schedule-2',
    ]);
  });

  it('LocalNotifications.schedule 数量超限失败时截断保留最近批次重试，不会全量丢失', async () => {
    mockCheckPermissions.mockResolvedValue({ display: 'granted' });
    // 模拟设备上限仅允许 16 条：超过 16 条就报错
    mockSchedule.mockImplementation(async ({ notifications }: { notifications: unknown[] }) => {
      if (notifications.length > 16) {
        throw new Error('Alarm limit exceeded');
      }
    });

    const habits = Array.from({ length: 5 }, (_, i) => ({
      id: `h-${i}`,
      name: `习惯${i}`,
      emoji: '✅',
      color: '#6366f1',
      frequency: { type: 'daily' as const },
      createdAt: '2026-12-01T00:00:00Z',
      archived: false,
      reminder: { enabled: true, time: '23:50' },
    }));

    const res = await syncReminders({ ...initialAppState, habits }, () => false);
    expect(res.scheduled).toBe(16);
  });
});

describe('5. 养成型目标 GoalEvent 推进备注、删除扣减与备份兼容', () => {
  const baseGoal: Goal = {
    id: 'goal-read-10',
    name: '读完 10 本书',
    emoji: '📚',
    category: 'study',
    targetValue: 10,
    currentValue: 0,
    unit: '本',
    startDate: '2026-01-01',
    status: 'active',
    createdAt: '2026-01-01T00:00:00Z',
    mode: 'build',
    events: [],
  };

  it('incrementGoal 写入含 date/delta/note 的 GoalEvent，支持同日多次推进与超额截断记实值', () => {
    let st: AppState = { ...initialAppState, goals: [baseGoal] };

    st = appReducer(st, {
      type: 'INCREMENT_GOAL',
      payload: { id: baseGoal.id, delta: 3, note: '《原则》《三体》《人类简史》', date: '2026-12-06' },
    });
    st = appReducer(st, {
      type: 'INCREMENT_GOAL',
      payload: { id: baseGoal.id, delta: 5, note: '第二批书单', date: '2026-12-06' },
    });

    const gMid = st.goals[0];
    expect(gMid.currentValue).toBe(8);
    expect(gMid.status).toBe('active');
    expect(gMid.events?.length).toBe(2);
    expect(gMid.events?.[0]).toMatchObject({ date: '2026-12-06', delta: 3, note: '《原则》《三体》《人类简史》' });
    expect(gMid.events?.[1]).toMatchObject({ date: '2026-12-06', delta: 5, note: '第二批书单' });

    // 超额推进（当前 8，目标 10，输入 +5）：实际增量应记 2，并触发完成
    st = appReducer(st, {
      type: 'INCREMENT_GOAL',
      payload: { id: baseGoal.id, delta: 5, note: '最后两本', date: '2026-12-06' },
    });
    const gDone = st.goals[0];
    expect(gDone.currentValue).toBe(10);
    expect(gDone.status).toBe('completed');
    expect(gDone.completedAt).toBeTruthy();
    expect(gDone.events?.[2]?.delta).toBe(2);

    // 已完成状态下删除最后一条推进记录：精确扣减 2 回到 8，并恢复为 active 且清掉 completedAt
    const lastEventId = gDone.events![2].id;
    st = appReducer(st, {
      type: 'REMOVE_GOAL_PROGRESS_EVENT',
      payload: { id: baseGoal.id, eventId: lastEventId },
    });
    const gReverted = st.goals[0];
    expect(gReverted.currentValue).toBe(8);
    expect(gReverted.status).toBe('active');
    expect(gReverted.completedAt).toBeUndefined();
    expect(gReverted.events?.length).toBe(2);
  });

  it('migration 序列化与反序列化完整保留 GoalEvent.delta 与 note', () => {
    let st: AppState = { ...initialAppState, goals: [baseGoal] };
    st = appReducer(st, {
      type: 'INCREMENT_GOAL',
      payload: { id: baseGoal.id, delta: 2, note: '《思考，快与慢》', date: '2026-12-06' },
    });

    const json = serializeBackup(st);
    const parsed = parseBackup(json);
    const normalized = normalizeAppState(parsed.state);
    expect(normalized.goals[0].events?.[0]).toMatchObject({
      date: '2026-12-06',
      delta: 2,
      note: '《思考，快与慢》',
    });
  });
});
