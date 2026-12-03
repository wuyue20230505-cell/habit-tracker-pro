import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { AppState } from '../../types';
import {
  buildCloudRestoreState,
  checkCloudHealth,
  classifyCloudError,
  CloudSyncError,
  getCachedUserAvatar,
  loadUserAvatar,
  mergeCloudAndLocalState,
  pullAll,
  pushAll,
  setCachedUserAvatar,
  type CloudPullResult,
} from '../cloudSync';
import { safeLeaderboardAvatar } from '../leaderboardSync';
import { ensureUuid, isUuid, normalizeAppState } from '../migration';

interface MockError {
  message: string;
  code?: string;
  status?: number;
  details?: string;
}

interface MockTableState {
  rows: Record<string, unknown>[];
  selectError?: MockError;
  upsertError?: MockError;
  upsertFirstError?: MockError;
  insertError?: MockError;
  deleteError?: MockError;
}

function createMockSupabase(opts: {
  session?: { user: { id: string; user_metadata?: Record<string, unknown> }; access_token?: string; expires_at?: number } | null;
  sessionError?: MockError;
  refreshError?: MockError;
  tables?: Record<string, MockTableState>;
}) {
  const tables: Record<string, MockTableState> = opts.tables || {};
  const upsertedPayloads: Record<string, Record<string, unknown>[]> = {};
  const deletedTables: string[] = [];
  const deletedInCalls: { table: string; ids: string[] }[] = [];

  const getTable = (name: string): MockTableState => {
    if (!tables[name]) tables[name] = { rows: [] };
    return tables[name];
  };

  const client = {
    auth: {
      getSession: vi.fn(async () => ({
        data: { session: opts.session ?? null },
        error: opts.sessionError ?? null,
      })),
      refreshSession: vi.fn(async () => ({
        data: { session: opts.refreshError ? null : opts.session ?? null },
        error: opts.refreshError ?? null,
      })),
    },
    from: vi.fn((table: string) => {
      const t = getTable(table);
      return {
        select: vi.fn(() => {
          const query = {
            eq: vi.fn(() => query),
            range: vi.fn(async (from: number, to: number) => {
              if (t.selectError) return { data: null, error: t.selectError };
              return { data: t.rows.slice(from, to + 1), error: null };
            }),
            limit: vi.fn(async (n: number) => {
              if (t.selectError) return { data: null, error: t.selectError };
              return { data: t.rows.slice(0, n), error: null };
            }),
            maybeSingle: vi.fn(async () => {
              if (t.selectError) return { data: null, error: t.selectError };
              return { data: t.rows[0] ?? null, error: null };
            }),
          };
          return query;
        }),
        upsert: vi.fn(async (payload: Record<string, unknown> | Record<string, unknown>[]) => {
          const arr = Array.isArray(payload) ? payload : [payload];
          if (t.upsertFirstError) {
            const err = t.upsertFirstError;
            t.upsertFirstError = undefined;
            return { data: null, error: err };
          }
          if (t.upsertError) return { data: null, error: t.upsertError };
          upsertedPayloads[table] = [...(upsertedPayloads[table] || []), ...arr];
          // 同步写入模拟表，供后续 pullAll 验证闭环
          for (const row of arr) {
            const key = table === 'user_settings' ? 'user_id' : 'id';
            const idx = t.rows.findIndex((r) => r[key] === row[key]);
            if (idx >= 0) t.rows[idx] = { ...t.rows[idx], ...row };
            else t.rows.push(row);
          }
          return { data: arr, error: null };
        }),
        insert: vi.fn(async (payload: Record<string, unknown>[]) => {
          if (t.insertError) return { data: null, error: t.insertError };
          upsertedPayloads[table] = [...(upsertedPayloads[table] || []), ...payload];
          t.rows.push(...payload);
          return { data: payload, error: null };
        }),
        delete: vi.fn(() => ({
          eq: vi.fn(() => {
            const res = {
              in: vi.fn(async (_col: string, ids: string[]) => {
                if (t.deleteError) return { data: null, error: t.deleteError };
                deletedInCalls.push({ table, ids });
                t.rows = t.rows.filter((r) => !ids.includes(String(r.id)));
                return { data: null, error: null };
              }),
              then: (resolve: (v: { data: null; error: MockError | null }) => void) => {
                if (t.deleteError) {
                  resolve({ data: null, error: t.deleteError });
                  return;
                }
                deletedTables.push(table);
                t.rows = [];
                resolve({ data: null, error: null });
              },
            };
            return res;
          }),
        })),
      };
    }),
  };

  return {
    client: client as unknown as SupabaseClient,
    upsertedPayloads,
    deletedTables,
    deletedInCalls,
    tables,
  };
}

const USER_ID = '11111111-1111-4111-8111-111111111111';
const VALID_SESSION = {
  user: { id: USER_ID, user_metadata: { username: 'Alice', avatar: '🏃' } },
  access_token: 'short-jwt-token',
  expires_at: Math.floor(Date.now() / 1000) + 3600,
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('cloudSync error classification & strict failure reporting', () => {
  it('throws not_configured when Supabase client is null', async () => {
    await expect(pushAll(normalizeAppState({}), { client: null })).rejects.toMatchObject({
      name: 'CloudSyncError',
      code: 'not_configured',
    });
    await expect(pullAll({ client: null })).rejects.toMatchObject({
      name: 'CloudSyncError',
      code: 'not_configured',
    });
  });

  it('throws auth error instead of silently succeeding when not logged in', async () => {
    const { client } = createMockSupabase({ session: null });
    await expect(pushAll(normalizeAppState({}), { client })).rejects.toMatchObject({
      code: 'auth',
    });
    await expect(pullAll({ client })).rejects.toMatchObject({
      code: 'auth',
    });
  });

  it('throws network error when offline or fetch fails', async () => {
    const originalNav = globalThis.navigator;
    Object.defineProperty(globalThis, 'navigator', {
      value: { onLine: false },
      configurable: true,
    });
    try {
      const { client } = createMockSupabase({ session: VALID_SESSION });
      await expect(pushAll(normalizeAppState({}), { client })).rejects.toMatchObject({
        code: 'network',
      });
    } finally {
      Object.defineProperty(globalThis, 'navigator', {
        value: originalNav,
        configurable: true,
      });
    }

    const { client } = createMockSupabase({
      session: VALID_SESSION,
      tables: {
        user_habits: { rows: [], selectError: { message: 'TypeError: Failed to fetch' } },
      },
    });
    await expect(pullAll({ client })).rejects.toMatchObject({ code: 'network' });
  });

  it('classifies HTTP 431 / 413 as payload_too_large and 23505 as composite PK server error', () => {
    const e431 = classifyCloudError({ status: 431, message: 'Request Header Fields Too Large' });
    expect(e431).toBeInstanceOf(CloudSyncError);
    expect(e431.code).toBe('payload_too_large');

    const e23505 = classifyCloudError({ code: '23505', message: 'duplicate key value violates unique constraint' });
    expect(e23505.code).toBe('server');
    expect(e23505.message).toContain('004_full_cloud_sync.sql');
  });
});

describe('cloudSync 6-table push/pull and graceful degradation', () => {
  it('pushes and pulls all 6 tables end-to-end with UUID sanitization and zero warnings', async () => {
    const { client, upsertedPayloads } = createMockSupabase({ session: VALID_SESSION });
    const state: AppState = normalizeAppState({
      settings: { keepScreenOn: true, updatedAt: '2026-06-01T10:00:00.000Z' },
      habits: [
        {
          id: 'legacy-habit-1',
          name: '晨跑',
          emoji: '🏃',
          color: '#6366f1',
          frequency: { type: 'daily' },
          createdAt: '2026-06-01T08:00:00.000Z',
          updatedAt: '2026-06-01T09:00:00.000Z',
          sortOrder: 0,
          archived: false,
        },
      ],
      checkins: [
        { id: 'legacy-checkin-1', habitId: 'legacy-habit-1', date: '2026-06-01', updatedAt: '2026-06-01T09:05:00.000Z' },
      ],
      pomodoroRecords: [
        { id: 'legacy-pomo-1', date: '2026-06-01', minutes: 25, habitId: 'legacy-habit-1', updatedAt: '2026-06-01T09:30:00.000Z' },
      ],
      goals: [
        {
          id: 'legacy-goal-1',
          name: '戒奶茶',
          emoji: '🧋',
          category: '饮食',
          mode: 'quit-quota',
          targetValue: 0,
          currentValue: 0,
          unit: '次',
          startDate: '2026-06-01',
          endDate: '2026-09-01',
          status: 'active',
          createdAt: '2026-06-01T08:00:00.000Z',
          updatedAt: '2026-06-01T09:00:00.000Z',
          events: [],
        },
      ],
      countdowns: [
        {
          id: 'legacy-cd-1',
          name: '春节',
          color: '#FF8C5A',
          targetDate: '2027-02-06',
          calendarType: 'lunar',
          repeat: 'yearly',
          createdAt: '2026-06-01T08:00:00.000Z',
          updatedAt: '2026-06-01T09:00:00.000Z',
        },
      ],
      deletedGoalIds: ['legacy-deleted-goal'],
      deletedCountdownIds: ['legacy-deleted-cd'],
    });

    const pushRes = await pushAll(state, { client });
    expect(pushRes.schemaMissingTables).toEqual([]);
    expect(pushRes.warnings).toEqual([]);

    // 写入 DB 的全部 ID 均为合法 UUID
    expect(isUuid(String(upsertedPayloads.user_habits[0].id))).toBe(true);
    expect(isUuid(String(upsertedPayloads.user_checkins[0].id))).toBe(true);
    expect(isUuid(String(upsertedPayloads.user_pomodoro[0].id))).toBe(true);
    expect(isUuid(String(upsertedPayloads.user_goals[0].id))).toBe(true);
    expect(isUuid(String(upsertedPayloads.user_countdowns[0].id))).toBe(true);

    // 模拟新手机全量拉取
    const pulled = await pullAll({ client });
    expect(pulled.schemaMissingTables).toEqual([]);
    expect(pulled.habits).toHaveLength(1);
    expect(pulled.habits[0].name).toBe('晨跑');
    expect(pulled.checkins).toHaveLength(1);
    expect(pulled.records).toHaveLength(1);
    expect(pulled.goals).toHaveLength(1);
    expect(pulled.goals[0].targetValue).toBe(0);
    expect(pulled.countdowns).toHaveLength(1);
    expect(pulled.countdowns[0].calendarType).toBe('lunar');
    expect(pulled.settings?.keepScreenOn).toBe(true);
    expect(pulled.deletedGoalIds).toHaveLength(1);
    expect(pulled.deletedCountdownIds).toHaveLength(1);
  });

  it('gracefully degrades when remote DB has not executed 004_full_cloud_sync.sql yet', async () => {
    const missingTableErr: MockError = { code: 'PGRST205', message: 'Could not find the table in schema cache' };
    const missingUpdatedAtErr: MockError = { code: 'PGRST204', message: "Could not find the 'updated_at' column of 'user_checkins'" };

    const { client, upsertedPayloads } = createMockSupabase({
      session: VALID_SESSION,
      tables: {
        user_habits: { rows: [] },
        user_checkins: { rows: [], upsertFirstError: missingUpdatedAtErr },
        user_pomodoro: { rows: [] },
        user_goals: { rows: [], upsertError: missingTableErr, selectError: missingTableErr },
        user_countdowns: { rows: [], upsertError: missingTableErr, selectError: missingTableErr },
        user_settings: { rows: [], upsertError: missingTableErr, selectError: missingTableErr },
      },
    });

    const state = normalizeAppState({
      habits: [{ id: '22222222-2222-4222-8222-222222222222', name: '背单词', emoji: '📖', color: '#6366f1', frequency: { type: 'daily' }, createdAt: '2026-06-01T00:00:00.000Z', archived: false }],
      checkins: [{ id: '33333333-3333-4333-8333-333333333333', habitId: '22222222-2222-4222-8222-222222222222', date: '2026-06-01' }],
      goals: [{ id: '44444444-4444-4444-8444-444444444444', name: '目标', emoji: '🎯', category: '学习', targetValue: 10, currentValue: 1, unit: '本', startDate: '2026-06-01', status: 'active', createdAt: '2026-06-01T00:00:00.000Z' }],
      countdowns: [{ id: '55555555-5555-4555-8555-555555555555', name: '考试', color: '#FF8C5A', targetDate: '2026-12-01', calendarType: 'solar', repeat: 'none', createdAt: '2026-06-01T00:00:00.000Z' }],
    });

    const pushRes = await pushAll(state, { client });
    // 核心习惯和打卡（自动去掉 updated_at 列重试后）成功写入
    expect(upsertedPayloads.user_habits).toHaveLength(1);
    expect(upsertedPayloads.user_checkins).toHaveLength(1);
    expect('updated_at' in upsertedPayloads.user_checkins[0]).toBe(false);
    // 明确报告缺失的 3 张新表
    expect(pushRes.schemaMissingTables.sort()).toEqual(['user_countdowns', 'user_goals', 'user_settings']);
    expect(pushRes.warnings.length).toBeGreaterThan(0);

    const pullRes = await pullAll({ client });
    expect(pullRes.habits).toHaveLength(1);
    expect(pullRes.checkins).toHaveLength(1);
    expect(pullRes.schemaMissingTables.sort()).toEqual(['user_countdowns', 'user_goals', 'user_settings']);
  });

  it('replace mode clears user rows first and pullAll cleans up legacy mismatched DB IDs without extra SELECTs', async () => {
    const legacyDbRowId = '99999999-9999-4999-8999-999999999999';
    const businessHabitId = '88888888-8888-4888-8888-888888888888';
    const { client, deletedTables, deletedInCalls } = createMockSupabase({
      session: VALID_SESSION,
      tables: {
        user_habits: {
          rows: [
            {
              id: legacyDbRowId,
              user_id: USER_ID,
              habit_data: {
                id: businessHabitId,
                name: '旧版错位行习惯',
                emoji: '🔥',
                color: '#6366f1',
                frequency: { type: 'daily' },
                createdAt: '2026-01-01T00:00:00.000Z',
                archived: false,
              },
            },
          ],
        },
      },
    });

    const pulled = await pullAll({ client });
    expect(pulled.habits).toHaveLength(1);
    expect(pulled.habits[0].id).toBe(businessHabitId);
    // pullAll 发现 DB id ≠ 业务 id 后异步触发定点删除，不额外全表 SELECT
    await new Promise((r) => setTimeout(r, 10));
    expect(deletedInCalls).toContainEqual({ table: 'user_habits', ids: [legacyDbRowId] });

    // replace 模式会清空原有用户行再写新数据
    await pushAll(normalizeAppState({}), { client, replace: true });
    expect(deletedTables).toContain('user_habits');
    expect(deletedTables).toContain('user_checkins');
    expect(deletedTables).toContain('user_pomodoro');
    expect(deletedTables).toContain('user_goals');
    expect(deletedTables).toContain('user_countdowns');
  });
});

describe('mergeCloudAndLocalState conflict resolution', () => {
  const hId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const h2Id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const delId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

  it('resolves conflicts by newest updatedAt (newer cloud wins over stale local, newer local wins over stale cloud)', () => {
    const local = normalizeAppState({
      habits: [
        { id: hId, name: '旧手机名称', emoji: '💪', color: '#6366f1', frequency: { type: 'daily' }, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-06-01T08:00:00.000Z', sortOrder: 1, archived: false },
        { id: h2Id, name: '本机最新修改', emoji: '📖', color: '#10b981', frequency: { type: 'daily' }, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-06-01T12:00:00.000Z', sortOrder: 0, archived: false },
        { id: delId, name: '已被另一台设备删除', emoji: '❌', color: '#ef4444', frequency: { type: 'daily' }, createdAt: '2026-01-01T00:00:00.000Z', archived: false },
      ],
      checkins: [
        { id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', habitId: delId, date: '2026-06-01' },
      ],
      activePomodoro: {
        habitId: h2Id,
        habitName: '本机最新修改',
        habitEmoji: '📖',
        workMinutes: 25,
        breakMinutes: 5,
        startedAt: 1000,
        totalCycles: 0,
        isBreak: false,
        phaseStartedAt: 1000,
      },
    });

    const cloud: CloudPullResult = {
      habits: [
        { id: hId, name: '新手机修改后的名字', emoji: '🏃', color: '#6366f1', frequency: { type: 'daily' }, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-06-01T10:00:00.000Z', sortOrder: 1, archived: false },
        { id: h2Id, name: '云端较旧名字', emoji: '📖', color: '#10b981', frequency: { type: 'daily' }, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-06-01T09:00:00.000Z', sortOrder: 0, archived: false },
      ],
      checkins: [],
      records: [],
      goals: [],
      countdowns: [],
      deletedHabitIds: [delId],
      deletedCheckinIds: [],
      deletedGoalIds: [],
      deletedCountdownIds: [],
      schemaMissingTables: [],
      warnings: [],
    };

    const { state, needsPush } = mergeCloudAndLocalState(local, cloud);
    expect(needsPush).toBe(true); // h2 本机更新需要推上云
    expect(state.habits.map((h) => h.id)).toEqual([h2Id, hId]); // 保留 sortOrder 顺序且剔除墓碑 delId
    expect(state.habits.find((h) => h.id === hId)?.name).toBe('新手机修改后的名字');
    expect(state.habits.find((h) => h.id === h2Id)?.name).toBe('本机最新修改');
    expect(state.checkins).toHaveLength(0); // 已删习惯的打卡被联动清理
    expect(state.activePomodoro?.habitId).toBe(h2Id); // 不清掉本机正在跑的番茄钟
  });

  it('sets needsPush = false when a fresh device pulls cloud data into empty local state', () => {
    const emptyLocal = normalizeAppState({});
    const cloud: CloudPullResult = {
      habits: [
        { id: hId, name: '云端习惯', emoji: '✅', color: '#6366f1', frequency: { type: 'daily' }, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-06-01T10:00:00.000Z', archived: false },
      ],
      checkins: [],
      records: [],
      goals: [],
      countdowns: [],
      settings: { keepScreenOn: true, updatedAt: '2026-06-01T10:00:00.000Z' },
      deletedHabitIds: [],
      deletedCheckinIds: [],
      deletedGoalIds: [],
      deletedCountdownIds: [],
      schemaMissingTables: [],
      warnings: [],
    };

    const { state, needsPush } = mergeCloudAndLocalState(emptyLocal, cloud);
    expect(state.habits).toHaveLength(1);
    expect(state.settings?.keepScreenOn).toBe(true);
    expect(needsPush).toBe(false);
  });

  it('canonicalizes legacy non-UUID local IDs and tombstones so they never duplicate or resurrect cloud UUID rows', () => {
    const legacyHabitUuid = ensureUuid('habit', 'wx_legacy_1');
    const legacyDeletedUuid = ensureUuid('habit', 'wx_deleted_1');
    const local = normalizeAppState({
      habits: [
        {
          id: 'wx_legacy_1',
          name: '早起（本地旧版）',
          emoji: '🌅',
          color: '#6366f1',
          frequency: { type: 'daily' },
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-06-01T08:00:00.000Z',
          archived: false,
        },
      ],
      deletedHabitIds: ['wx_deleted_1'],
    });
    const cloud: CloudPullResult = {
      habits: [
        {
          id: legacyHabitUuid,
          name: '早起（云端新版）',
          emoji: '🌅',
          color: '#6366f1',
          frequency: { type: 'daily' },
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-06-01T10:00:00.000Z',
          archived: false,
        },
        {
          id: legacyDeletedUuid,
          name: '本地已删旧习惯',
          emoji: '🗑️',
          color: '#ef4444',
          frequency: { type: 'daily' },
          createdAt: '2026-01-01T00:00:00.000Z',
          archived: false,
        },
      ],
      checkins: [],
      records: [],
      goals: [],
      countdowns: [],
      deletedHabitIds: [],
      deletedCheckinIds: [],
      deletedGoalIds: [],
      deletedCountdownIds: [],
      schemaMissingTables: [],
      warnings: [],
    };

    const { state, needsPush } = mergeCloudAndLocalState(local, cloud);
    expect(state.habits).toHaveLength(1);
    expect(state.habits[0].id).toBe(legacyHabitUuid);
    expect(state.habits[0].name).toBe('早起（云端新版）');
    expect(state.deletedHabitIds).toContain(legacyDeletedUuid);
    expect(needsPush).toBe(true); // 本地新墓碑需要推上云
  });

  it('buildCloudRestoreState preserves local goals/countdowns in replace mode when 004 tables are missing', () => {
    const localGoalId = '44444444-4444-4444-8444-444444444444';
    const localCdId = '55555555-5555-4555-8555-555555555555';
    const local = normalizeAppState({
      settings: { keepScreenOn: true, updatedAt: '2026-06-01T10:00:00.000Z' },
      habits: [
        { id: h2Id, name: '本地独有习惯', emoji: '📝', color: '#10b981', frequency: { type: 'daily' }, createdAt: '2026-06-01T00:00:00.000Z', archived: false },
      ],
      goals: [
        { id: localGoalId, name: '本地目标', emoji: '🎯', category: '学习', targetValue: 10, currentValue: 3, unit: '本', startDate: '2026-06-01', status: 'active', createdAt: '2026-06-01T00:00:00.000Z' },
      ],
      countdowns: [
        { id: localCdId, name: '本地倒数日', color: '#FF8C5A', targetDate: '2026-12-31', calendarType: 'solar', repeat: 'none', createdAt: '2026-06-01T00:00:00.000Z' },
      ],
    });
    const cloudMissing004: CloudPullResult = {
      habits: [
        { id: hId, name: '云端习惯', emoji: '✅', color: '#6366f1', frequency: { type: 'daily' }, createdAt: '2026-01-01T00:00:00.000Z', archived: false },
      ],
      checkins: [],
      records: [],
      goals: [],
      countdowns: [],
      deletedHabitIds: [],
      deletedCheckinIds: [],
      deletedGoalIds: [],
      deletedCountdownIds: [],
      schemaMissingTables: ['user_goals', 'user_countdowns', 'user_settings'],
      warnings: [],
    };

    const replaced = buildCloudRestoreState(local, cloudMissing004, 'replace');
    expect(replaced.state.habits.map((h) => h.id)).toEqual([hId]);
    expect(replaced.state.goals).toHaveLength(1);
    expect(replaced.state.goals[0].id).toBe(localGoalId);
    expect(replaced.state.countdowns).toHaveLength(1);
    expect(replaced.state.countdowns[0].id).toBe(localCdId);
    expect(replaced.state.settings?.keepScreenOn).toBe(true);

    // merge 模式发现本地独有习惯时 needsPush 必须为 true，以便回推云端
    const merged = buildCloudRestoreState(local, cloudMissing004, 'merge');
    expect(merged.state.habits).toHaveLength(2);
    expect(merged.needsPush).toBe(true);
  });
});

describe('checkCloudHealth, avatar cache clearing & leaderboard avatar safety', () => {
  it('detects bloated Base64 JWT avatar and missing 004 tables', async () => {
    const missingTableErr: MockError = { code: 'PGRST205', message: 'table missing' };
    const { client } = createMockSupabase({
      session: {
        user: { id: USER_ID, user_metadata: { avatar: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==' } },
        access_token: 'x'.repeat(12000),
        expires_at: Math.floor(Date.now() / 1000) + 3600,
      },
      tables: {
        user_habits: { rows: [] },
        user_goals: { rows: [], selectError: missingTableErr },
        user_countdowns: { rows: [], selectError: missingTableErr },
        user_settings: { rows: [], selectError: missingTableErr },
      },
    });

    const report = await checkCloudHealth({ client });
    expect(report.ok).toBe(true);
    expect(report.hasBloatedJwtAvatar).toBe(true);
    expect(report.jwtBytes).toBe(12000);
    expect(report.schemaReady).toBe(false);
    expect(report.missingTables.sort()).toEqual(['user_countdowns', 'user_goals', 'user_settings']);
  });

  it('reports ok=false in checkCloudHealth when optional table probe hits non-schema error', async () => {
    const { client } = createMockSupabase({
      session: VALID_SESSION,
      tables: {
        user_habits: { rows: [] },
        user_goals: { rows: [], selectError: { status: 500, message: 'internal server error' } },
      },
    });
    const report = await checkCloudHealth({ client });
    expect(report.ok).toBe(false);
    expect(report.error?.table).toBe('user_goals');
  });

  it('clears stale cached avatar when cloud explicitly returns avatar_data: null, and does not stamp empty settings_data with updated_at', async () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
      removeItem: (k: string) => { store.delete(k); },
    });
    try {
      setCachedUserAvatar(USER_ID, 'data:image/webp;base64,OLD_AVATAR');
      expect(getCachedUserAvatar(USER_ID)).toBe('data:image/webp;base64,OLD_AVATAR');

      const { client } = createMockSupabase({
        session: VALID_SESSION,
        tables: {
          user_settings: {
            rows: [{ user_id: USER_ID, settings_data: {}, avatar_data: null, updated_at: '2026-12-01T00:00:00.000Z' }],
          },
        },
      });

      const loaded = await loadUserAvatar(USER_ID, { client });
      expect(loaded).toBeNull();
      expect(getCachedUserAvatar(USER_ID)).toBeNull();

      // 空 settings_data 不应因为仅更新头像导致的 updated_at 而伪造设置时间戳
      const pulled = await pullAll({ client });
      expect(pulled.settings?.updatedAt).toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('never leaks Base64 data URLs into public leaderboard avatar_emoji', () => {
    const safe1 = safeLeaderboardAvatar(USER_ID, 'data:image/jpeg;base64,HUGE_IMAGE');
    expect(safe1.startsWith('data:')).toBe(false);
    expect(safe1.startsWith('https://api.dicebear.com/')).toBe(true);

    const safe2 = safeLeaderboardAvatar(USER_ID, 'custom');
    expect(safe2.startsWith('https://api.dicebear.com/')).toBe(true);

    expect(safeLeaderboardAvatar(USER_ID, '🏃')).toBe('🏃');
  });
});
