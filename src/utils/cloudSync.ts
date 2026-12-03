import { getSupabase, hasSupabaseConfig, type SupabaseClient } from '../lib/supabase';
import { getCurrentLanguage, translate } from '../i18n';
import type {
  AppSettings,
  AppState,
  Checkin,
  Countdown,
  Goal,
  Habit,
  PomodoroRecord,
} from '../types';
import { isNetworkError } from './friendlyError';
import { shrinkDataUrlIfNeeded } from './imageIcon';
import { dedupeById, ensureUuid, normalizeAppState, STATE_VERSION } from './migration';

// 全量云同步引擎（6 张表：user_habits / user_checkins / user_pomodoro / user_goals / user_countdowns / user_settings）
// 核心保证：
// 1. 绝不假成功：断网 / 会话失效 / 配置缺失 / 服务端错误一律抛出带分类的 CloudSyncError；
// 2. 全量 UUID 规整 + 按 id 去重 + 图片超限二次压缩 + 体积自适应分片（防 21000 / 22P02 / 413）；
// 3. 优雅降级：若远端尚未执行 004_full_cloud_sync.sql，核心三表照常同步并明确返回缺失表告警；
// 4. 省免费版 5GB 流量：取消每次 push 的全表 SELECT 清理，仅在 pull 时顺带发现并删除旧版错位行。

const PAGE_SIZE = 1000;
const MAX_CHUNK_ROWS = 200;
const MAX_CHUNK_BYTES = 180_000; // 单批 ~180KB，远离网关限制
const ICON_MAX_CHARS = 24_000;
const COVER_MAX_CHARS = 80_000;

export type CloudSyncErrorCode =
  | 'not_configured'
  | 'network'
  | 'auth'
  | 'schema_missing'
  | 'payload_too_large'
  | 'server';

export class CloudSyncError extends Error {
  code: CloudSyncErrorCode;
  status?: number;
  rawCode?: string;
  detail?: string;
  table?: string;

  constructor(
    code: CloudSyncErrorCode,
    message: string,
    opts?: { status?: number; rawCode?: string; detail?: string; table?: string },
  ) {
    super(message);
    this.name = 'CloudSyncError';
    this.code = code;
    this.status = opts?.status;
    this.rawCode = opts?.rawCode;
    this.detail = opts?.detail;
    this.table = opts?.table;
  }
}

export interface CloudPushResult {
  syncedAt: number;
  schemaMissingTables: string[];
  warnings: string[];
}

export interface CloudPullResult {
  habits: Habit[];
  checkins: Checkin[];
  records: PomodoroRecord[];
  goals: Goal[];
  countdowns: Countdown[];
  settings?: AppSettings;
  avatarData?: string | null;
  deletedHabitIds: string[];
  deletedCheckinIds: string[];
  deletedGoalIds: string[];
  deletedCountdownIds: string[];
  schemaMissingTables: string[];
  warnings: string[];
}

export interface CloudHealthReport {
  ok: boolean;
  configured: boolean;
  online: boolean;
  authenticated: boolean;
  jwtBytes: number;
  hasBloatedJwtAvatar: boolean;
  schemaReady: boolean;
  missingTables: string[];
  error?: CloudSyncError;
}

let pushQueue: Promise<unknown> = Promise.resolve();

/** 串行化 push：避免连续操作时多个并发写互相踩踏 */
function enqueue<T>(fn: () => Promise<T>): Promise<T> {
  const next = pushQueue.then(fn, fn);
  pushQueue = next.catch(() => undefined);
  return next;
}

function isOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

function extractRawError(err: unknown): {
  message: string;
  status?: number;
  rawCode?: string;
  detail?: string;
} {
  if (err instanceof CloudSyncError) {
    return {
      message: err.message,
      status: err.status,
      rawCode: err.rawCode,
      detail: err.detail,
    };
  }
  if (err && typeof err === 'object') {
    const o = err as Record<string, unknown>;
    const msg = typeof o.message === 'string' ? o.message : String(err);
    const status = typeof o.status === 'number' ? o.status : undefined;
    const rawCode = typeof o.code === 'string' ? o.code : undefined;
    const parts = [
      typeof o.details === 'string' ? o.details : '',
      typeof o.hint === 'string' ? o.hint : '',
    ].filter(Boolean);
    return {
      message: msg,
      status,
      rawCode,
      detail: parts.length > 0 ? parts.join(' | ') : msg,
    };
  }
  const msg = String(err ?? 'Unknown error');
  return { message: msg, detail: msg };
}

export function isSchemaMissingError(err: unknown): boolean {
  const raw = extractRawError(err);
  return (
    raw.rawCode === 'PGRST205' ||
    raw.rawCode === '42P01' ||
    /could not find the table|relation .* does not exist/i.test(raw.message)
  );
}

function isMissingColumnError(err: unknown, col: string): boolean {
  const raw = extractRawError(err);
  const full = `${raw.message} ${raw.detail || ''}`;
  return (
    (raw.rawCode === 'PGRST204' || raw.rawCode === '42703') &&
    full.toLowerCase().includes(col.toLowerCase())
  );
}

export function classifyCloudError(err: unknown, table?: string): CloudSyncError {
  if (err instanceof CloudSyncError) {
    if (table && !err.table) {
      return new CloudSyncError(err.code, err.message, {
        status: err.status,
        rawCode: err.rawCode,
        detail: err.detail,
        table,
      });
    }
    return err;
  }

  const raw = extractRawError(err);
  const combined = `${raw.message} ${raw.detail || ''}`;

  if (isOffline()) {
    return new CloudSyncError('network', translate('cloud.offline'), {
      ...raw,
      table,
    });
  }

  if (
    raw.status === 413 ||
    raw.status === 431 ||
    /413|431|payload too large|request header fields too large|header.*too large/i.test(combined)
  ) {
    return new CloudSyncError(
      'payload_too_large',
      translate('cloud.payloadTooLarge'),
      { ...raw, table },
    );
  }

  if (isSchemaMissingError(err)) {
    return new CloudSyncError(
      'schema_missing',
      translate('cloud.schemaMissing'),
      { ...raw, table },
    );
  }

  if (
    raw.status === 401 ||
    raw.status === 403 ||
    raw.rawCode === '42501' ||
    /jwt|not authenticated|auth session missing|invalid refresh token|session_not_found|unauthorized|invalid claim/i.test(
      combined,
    )
  ) {
    return new CloudSyncError('auth', translate('cloud.authError'), {
      ...raw,
      table,
    });
  }

  if (raw.rawCode === '23505') {
    return new CloudSyncError(
      'server',
      translate('cloud.pkConflict'),
      { ...raw, table },
    );
  }

  if (isNetworkError(combined)) {
    return new CloudSyncError(
      'network',
      translate('cloud.networkUnreachable'),
      { ...raw, table },
    );
  }

  const lang = getCurrentLanguage();
  const tablePart = table ? (lang === 'en' ? ` (${table})` : `（${table}）`) : '';
  return new CloudSyncError(
    'server',
    translate('cloud.serverError', {
      tablePart,
      reason: raw.message || translate('error.generic'),
    }),
    { ...raw, table },
  );
}

export function formatCloudDiagnostic(err: unknown): string {
  const ce = classifyCloudError(err);
  return [
    `code=${ce.code}`,
    ce.status ? `status=${ce.status}` : '',
    ce.rawCode ? `rawCode=${ce.rawCode}` : '',
    ce.table ? `table=${ce.table}` : '',
    `online=${typeof navigator !== 'undefined' ? navigator.onLine : 'unknown'}`,
    `message=${ce.message}`,
    ce.detail && ce.detail !== ce.message ? `detail=${ce.detail}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

function getClientOrThrow(override?: SupabaseClient | null): SupabaseClient {
  const client = override !== undefined ? override : getSupabase();
  if (!client) {
    throw new CloudSyncError(
      'not_configured',
      translate('cloud.notConfigured'),
    );
  }
  return client;
}

async function requireSessionUser(client: SupabaseClient): Promise<{ id: string; accessToken: string }> {
  if (isOffline()) {
    throw new CloudSyncError('network', translate('cloud.offline'));
  }

  const { data, error } = await client.auth.getSession();
  if (error) throw classifyCloudError(error);
  let session = data?.session;

  if (!session?.user) {
    throw new CloudSyncError('auth', translate('cloud.notLoggedIn'));
  }

  // 若 access_token 将在 30 秒内过期，主动刷新并显式检查错误
  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof session.expires_at === 'number' && session.expires_at - nowSec < 30) {
    const refreshed = await client.auth.refreshSession();
    if (refreshed.error) throw classifyCloudError(refreshed.error);
    if (!refreshed.data?.session?.user) {
      throw new CloudSyncError('auth', translate('cloud.sessionExpired'));
    }
    session = refreshed.data.session;
  }

  return { id: session.user.id, accessToken: session.access_token || '' };
}

/** 按行数和体积双上限切分批次，防止单请求 413 */
function buildAdaptiveChunks<T>(rows: T[]): T[][] {
  const chunks: T[][] = [];
  let current: T[] = [];
  let currentBytes = 2;

  for (const row of rows) {
    const rowBytes = JSON.stringify(row).length + 1;
    if (
      current.length > 0 &&
      (current.length >= MAX_CHUNK_ROWS || currentBytes + rowBytes > MAX_CHUNK_BYTES)
    ) {
      chunks.push(current);
      current = [];
      currentBytes = 2;
    }
    current.push(row);
    currentBytes += rowBytes;
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}

async function fetchAllRows(
  client: SupabaseClient,
  table: string,
  select: string,
  userId: string,
): Promise<Record<string, unknown>[]> {
  const rows: Record<string, unknown>[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await client
      .from(table)
      .select(select)
      .eq('user_id', userId)
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw classifyCloudError(error, table);
    if (!data || data.length === 0) break;
    rows.push(...(data as unknown as Record<string, unknown>[]));
    if (data.length < PAGE_SIZE) break;
  }
  return rows;
}

async function insertChunks(
  client: SupabaseClient,
  table: string,
  rows: Record<string, unknown>[],
): Promise<void> {
  const chunks = buildAdaptiveChunks(rows);
  for (const chunk of chunks) {
    const { error } = await client.from(table).insert(chunk);
    if (error) throw classifyCloudError(error, table);
  }
}

async function upsertChunks(
  client: SupabaseClient,
  table: string,
  rows: Record<string, unknown>[],
  onConflict: string,
): Promise<void> {
  const chunks = buildAdaptiveChunks(rows);
  for (const chunk of chunks) {
    const { error } = await client.from(table).upsert(chunk, { onConflict });
    if (error) throw classifyCloudError(error, table);
  }
}

function stripColumn(rows: Record<string, unknown>[], col: string): Record<string, unknown>[] {
  return rows.map((row) => {
    const copy = { ...row };
    delete copy[col];
    return copy;
  });
}

async function writeTableRows(
  client: SupabaseClient,
  table: string,
  userId: string,
  rows: Record<string, unknown>[],
  options: { replace: boolean; allow42P10Fallback?: boolean },
  warnings: string[],
): Promise<void> {
  const runWrite = async (payload: Record<string, unknown>[]) => {
    if (options.replace) {
      const { error: delErr } = await client.from(table).delete().eq('user_id', userId);
      if (delErr) throw classifyCloudError(delErr, table);
      if (payload.length > 0) {
        await insertChunks(client, table, payload);
      }
      return;
    }

    if (payload.length === 0) return;

    try {
      await upsertChunks(client, table, payload, 'user_id,id');
    } catch (e) {
      const ce = classifyCloudError(e, table);
      if (options.allow42P10Fallback && (ce.rawCode === '42P10' || ce.message.includes('42P10'))) {
        // 旧库缺少 (user_id,id) 唯一约束时按 id 删后插，避免整表清空
        for (const chunk of buildAdaptiveChunks(payload)) {
          const ids = chunk.map((r) => String(r.id));
          const { error: delErr } = await client
            .from(table)
            .delete()
            .eq('user_id', userId)
            .in('id', ids);
          if (delErr) throw classifyCloudError(delErr, table);
          await insertChunks(client, table, chunk);
        }
        return;
      }
      throw ce;
    }
  };

  try {
    await runWrite(rows);
  } catch (e) {
    // 兼容尚未执行 004_full_cloud_sync.sql 的老库（user_checkins / user_pomodoro 缺少 updated_at 列）
    if (isMissingColumnError(e, 'updated_at')) {
      warnings.push(translate('cloud.warnMissingUpdatedAt', { table }));
      await runWrite(stripColumn(rows, 'updated_at'));
      return;
    }
    throw classifyCloudError(e, table);
  }
}

/** 顺带清理 pull 阶段发现的旧版错位行（DB id ≠ 业务 JSON id），零额外 SELECT 流量 */
async function deleteLegacyMismatchIds(
  client: SupabaseClient,
  table: string,
  userId: string,
  legacyDbIds: string[],
): Promise<void> {
  if (legacyDbIds.length === 0) return;
  for (let i = 0; i < legacyDbIds.length; i += MAX_CHUNK_ROWS) {
    await client
      .from(table)
      .delete()
      .eq('user_id', userId)
      .in('id', legacyDbIds.slice(i, i + MAX_CHUNK_ROWS));
  }
}

// ── 全量推送（6 张表） ──────────────────────────────────────────

export async function pushAll(
  rawState: AppState,
  options: { replace?: boolean; client?: SupabaseClient | null } = {},
): Promise<CloudPushResult> {
  const client = getClientOrThrow(options.client);
  return enqueue(async () => {
    const user = await requireSessionUser(client);
    const state = normalizeAppState(rawState);
    const nowIso = new Date().toISOString();
    const replace = !!options.replace;
    const schemaMissingTables: string[] = [];
    const warnings: string[] = [];

    // 1. 统一 UUID 规整 + 墓碑过滤 + 图片二次压缩 + 按 id 去重
    const habitIdMap = new Map<string, string>();
    const normalizedHabits = dedupeById(
      await Promise.all(
        state.habits.map(async (h, idx) => {
          const uuid = ensureUuid('habit', h.id, `${idx}:${h.name}`);
          habitIdMap.set(h.id, uuid);
          const iconImage = await shrinkDataUrlIfNeeded(h.iconImage, ICON_MAX_CHARS, 96);
          return {
            ...h,
            id: uuid,
            updatedAt: h.updatedAt || h.createdAt || nowIso,
            ...(iconImage ? { iconImage } : {}),
          };
        }),
      ),
    );
    const deletedHabitSet = new Set(
      state.deletedHabitIds.filter(Boolean).map((id) => habitIdMap.get(id) || ensureUuid('habit', id)),
    );
    const liveHabits = normalizedHabits.filter((h) => !deletedHabitSet.has(h.id));
    const habitRows: Record<string, unknown>[] = [
      ...liveHabits.map((h) => ({
        id: h.id,
        user_id: user.id,
        habit_data: h,
        updated_at: h.updatedAt || nowIso,
      })),
      ...[...deletedHabitSet].map((id) => ({
        id,
        user_id: user.id,
        habit_data: { id, deleted: true, updatedAt: nowIso },
        updated_at: nowIso,
      })),
    ];

    const deletedCheckinSet = new Set(
      state.deletedCheckinIds.filter(Boolean).map((id) => ensureUuid('checkin', id)),
    );
    const normalizedCheckins = dedupeById(
      state.checkins
        .map((c, idx) => {
          const mappedHabitId = habitIdMap.get(c.habitId) || ensureUuid('habit', c.habitId);
          const uuid = ensureUuid('checkin', c.id, `${mappedHabitId}:${c.date}:${idx}`);
          return {
            ...c,
            id: uuid,
            habitId: mappedHabitId,
            updatedAt: c.updatedAt || nowIso,
          };
        })
        .filter((c) => !deletedHabitSet.has(c.habitId) && !deletedCheckinSet.has(c.id)),
    );
    const checkinRows: Record<string, unknown>[] = [
      ...normalizedCheckins.map((c) => ({
        id: c.id,
        user_id: user.id,
        checkin_data: c,
        updated_at: c.updatedAt || nowIso,
      })),
      ...[...deletedCheckinSet].map((id) => ({
        id,
        user_id: user.id,
        checkin_data: { id, deleted: true, updatedAt: nowIso },
        updated_at: nowIso,
      })),
    ];

    const goalIdMap = new Map<string, string>();
    const normalizedGoals = dedupeById(
      await Promise.all(
        state.goals.map(async (g, idx) => {
          const uuid = ensureUuid('goal', g.id, `${idx}:${g.name}`);
          goalIdMap.set(g.id, uuid);
          const iconImage = await shrinkDataUrlIfNeeded(g.iconImage, ICON_MAX_CHARS, 96);
          return {
            ...g,
            id: uuid,
            updatedAt: g.updatedAt || g.createdAt || nowIso,
            ...(iconImage ? { iconImage } : {}),
          };
        }),
      ),
    );
    const deletedGoalSet = new Set(
      (state.deletedGoalIds || [])
        .filter(Boolean)
        .map((id) => goalIdMap.get(id) || ensureUuid('goal', id)),
    );
    const liveGoals = normalizedGoals.filter((g) => !deletedGoalSet.has(g.id));
    const goalRows: Record<string, unknown>[] = [
      ...liveGoals.map((g) => ({
        id: g.id,
        user_id: user.id,
        goal_data: g,
        updated_at: g.updatedAt || nowIso,
      })),
      ...[...deletedGoalSet].map((id) => ({
        id,
        user_id: user.id,
        goal_data: { id, deleted: true, updatedAt: nowIso },
        updated_at: nowIso,
      })),
    ];

    const normalizedPomodoro = dedupeById(
      (state.pomodoroRecords || []).map((r, idx) => {
        const uuid = ensureUuid('pomodoro', r.id, `${idx}:${r.date}:${r.minutes}`);
        const mappedHabitId = r.habitId
          ? habitIdMap.get(r.habitId) || goalIdMap.get(r.habitId) || ensureUuid('habit', r.habitId)
          : undefined;
        return {
          ...r,
          id: uuid,
          updatedAt: r.updatedAt || nowIso,
          ...(mappedHabitId ? { habitId: mappedHabitId } : {}),
        };
      }),
    );
    const pomodoroRows: Record<string, unknown>[] = normalizedPomodoro.map((r) => ({
      id: r.id,
      user_id: user.id,
      record_data: r,
      updated_at: r.updatedAt || nowIso,
    }));

    const countdownIdMap = new Map<string, string>();
    const normalizedCountdowns = dedupeById(
      await Promise.all(
        state.countdowns.map(async (c, idx) => {
          const uuid = ensureUuid('countdown', c.id, `${idx}:${c.name}:${c.targetDate}`);
          countdownIdMap.set(c.id, uuid);
          const image = await shrinkDataUrlIfNeeded(c.image, COVER_MAX_CHARS, 540);
          return {
            ...c,
            id: uuid,
            updatedAt: c.updatedAt || c.createdAt || nowIso,
            ...(image ? { image } : {}),
          };
        }),
      ),
    );
    const deletedCountdownSet = new Set(
      (state.deletedCountdownIds || [])
        .filter(Boolean)
        .map((id) => countdownIdMap.get(id) || ensureUuid('countdown', id)),
    );
    const liveCountdowns = normalizedCountdowns.filter((c) => !deletedCountdownSet.has(c.id));
    const countdownRows: Record<string, unknown>[] = [
      ...liveCountdowns.map((c) => ({
        id: c.id,
        user_id: user.id,
        countdown_data: c,
        updated_at: c.updatedAt || nowIso,
      })),
      ...[...deletedCountdownSet].map((id) => ({
        id,
        user_id: user.id,
        countdown_data: { id, deleted: true, updatedAt: nowIso },
        updated_at: nowIso,
      })),
    ];

    // 2. 核心三表必须成功（任何失败立即抛 CloudSyncError）
    await Promise.all([
      writeTableRows(client, 'user_habits', user.id, habitRows, { replace }, warnings),
      writeTableRows(client, 'user_checkins', user.id, checkinRows, { replace }, warnings),
      writeTableRows(
        client,
        'user_pomodoro',
        user.id,
        pomodoroRows,
        { replace, allow42P10Fallback: true },
        warnings,
      ),
    ]);

    // 3. 新增三表（004_full_cloud_sync.sql）：若尚未建表，优雅降级并明确告警，绝不让核心同步崩溃
    const tryOptionalTable = async (tableName: string, fn: () => Promise<void>) => {
      try {
        await fn();
      } catch (e) {
        if (isSchemaMissingError(e)) {
          schemaMissingTables.push(tableName);
          return;
        }
        throw classifyCloudError(e, tableName);
      }
    };

    await Promise.all([
      tryOptionalTable('user_goals', () =>
        writeTableRows(client, 'user_goals', user.id, goalRows, { replace }, warnings),
      ),
      tryOptionalTable('user_countdowns', () =>
        writeTableRows(client, 'user_countdowns', user.id, countdownRows, { replace }, warnings),
      ),
      tryOptionalTable('user_settings', async () => {
        const settingsPayload = {
          user_id: user.id,
          settings_data: state.settings || {},
          updated_at: state.settings?.updatedAt || nowIso,
        };
        const { error } = await client
          .from('user_settings')
          .upsert(settingsPayload, { onConflict: 'user_id' });
        if (error) throw classifyCloudError(error, 'user_settings');
      }),
    ]);

    if (schemaMissingTables.length > 0) {
      const sep = getCurrentLanguage() === 'en' ? ', ' : '、';
      warnings.push(
        translate('cloud.warnMissingTablesPush', { tables: schemaMissingTables.join(sep) }),
      );
    }

    return {
      syncedAt: Date.now(),
      schemaMissingTables,
      warnings,
    };
  });
}

// ── 全量拉取（6 张表） ──────────────────────────────────────────

interface PulledEntityList<T> {
  items: T[];
  deletedIds: string[];
  legacyDbIds: string[];
}

function parseEntityRows<T extends { id: string }>(
  rows: Record<string, unknown>[],
  dataKey: string,
): PulledEntityList<T> {
  const items: T[] = [];
  const deletedIds: string[] = [];
  const legacyDbIds: string[] = [];

  for (const row of rows) {
    const payload = row[dataKey] as Record<string, unknown> | undefined;
    if (!payload || typeof payload !== 'object') continue;
    const businessId = typeof payload.id === 'string' ? payload.id : '';
    if (businessId && row.id && String(row.id) !== businessId) {
      legacyDbIds.push(String(row.id));
    }
    if (payload.deleted === true) {
      if (businessId) deletedIds.push(businessId);
    } else if (businessId) {
      const updatedAt =
        typeof payload.updatedAt === 'string'
          ? payload.updatedAt
          : typeof row.updated_at === 'string'
            ? row.updated_at
            : undefined;
      items.push({
        ...(payload as unknown as T),
        ...(updatedAt ? { updatedAt } : {}),
      });
    }
  }
  return { items, deletedIds, legacyDbIds };
}

export async function pullAll(
  options: { client?: SupabaseClient | null } = {},
): Promise<CloudPullResult> {
  const client = getClientOrThrow(options.client);
  const user = await requireSessionUser(client);
  const schemaMissingTables: string[] = [];
  const warnings: string[] = [];

  // 核心三表必须成功
  const [habitRows, checkinRows, pomodoroRows] = await Promise.all([
    fetchAllRows(client, 'user_habits', 'id,habit_data,updated_at', user.id).catch((e) => {
      if (isMissingColumnError(e, 'updated_at')) {
        return fetchAllRows(client, 'user_habits', 'id,habit_data', user.id);
      }
      throw classifyCloudError(e, 'user_habits');
    }),
    fetchAllRows(client, 'user_checkins', 'id,checkin_data,updated_at', user.id).catch((e) => {
      if (isMissingColumnError(e, 'updated_at')) {
        return fetchAllRows(client, 'user_checkins', 'id,checkin_data', user.id);
      }
      throw classifyCloudError(e, 'user_checkins');
    }),
    fetchAllRows(client, 'user_pomodoro', 'id,record_data,updated_at', user.id).catch((e) => {
      if (isMissingColumnError(e, 'updated_at')) {
        return fetchAllRows(client, 'user_pomodoro', 'id,record_data', user.id);
      }
      throw classifyCloudError(e, 'user_pomodoro');
    }),
  ]);

  const parsedHabits = parseEntityRows<Habit>(habitRows, 'habit_data');
  const parsedCheckins = parseEntityRows<Checkin>(checkinRows, 'checkin_data');
  const parsedPomodoro = parseEntityRows<PomodoroRecord>(pomodoroRows, 'record_data');

  // 若发现旧版错位行（DB id ≠ 业务 id），异步清理（零额外 SELECT）
  if (parsedHabits.legacyDbIds.length > 0) {
    void deleteLegacyMismatchIds(client, 'user_habits', user.id, parsedHabits.legacyDbIds).catch(() => {});
  }
  if (parsedCheckins.legacyDbIds.length > 0) {
    void deleteLegacyMismatchIds(client, 'user_checkins', user.id, parsedCheckins.legacyDbIds).catch(() => {});
  }
  if (parsedPomodoro.legacyDbIds.length > 0) {
    void deleteLegacyMismatchIds(client, 'user_pomodoro', user.id, parsedPomodoro.legacyDbIds).catch(() => {});
  }

  // 新增三表优雅降级拉取
  let parsedGoals: PulledEntityList<Goal> = { items: [], deletedIds: [], legacyDbIds: [] };
  let parsedCountdowns: PulledEntityList<Countdown> = { items: [], deletedIds: [], legacyDbIds: [] };
  let settings: AppSettings | undefined;
  let avatarData: string | null | undefined;

  await Promise.all([
    fetchAllRows(client, 'user_goals', 'id,goal_data,updated_at', user.id)
      .then((rows) => {
        parsedGoals = parseEntityRows<Goal>(rows, 'goal_data');
      })
      .catch((e) => {
        if (isSchemaMissingError(e)) {
          schemaMissingTables.push('user_goals');
          return;
        }
        throw classifyCloudError(e, 'user_goals');
      }),
    fetchAllRows(client, 'user_countdowns', 'id,countdown_data,updated_at', user.id)
      .then((rows) => {
        parsedCountdowns = parseEntityRows<Countdown>(rows, 'countdown_data');
      })
      .catch((e) => {
        if (isSchemaMissingError(e)) {
          schemaMissingTables.push('user_countdowns');
          return;
        }
        throw classifyCloudError(e, 'user_countdowns');
      }),
    (async () => {
      const { data, error } = await client
        .from('user_settings')
        .select('settings_data,avatar_data,updated_at')
        .eq('user_id', user.id)
        .maybeSingle();
      if (error) {
        if (isSchemaMissingError(error)) {
          schemaMissingTables.push('user_settings');
          return;
        }
        throw classifyCloudError(error, 'user_settings');
      }
      if (data) {
        const sData = (data.settings_data || {}) as AppSettings;
        const hasSettingsKeys = Object.keys(sData).length > 0;
        settings = {
          ...sData,
          ...(sData.updatedAt
            ? { updatedAt: sData.updatedAt }
            : hasSettingsKeys && typeof data.updated_at === 'string'
              ? { updatedAt: data.updated_at }
              : {}),
        };
        avatarData = typeof data.avatar_data === 'string' ? data.avatar_data : null;
      }
    })(),
  ]);

  if (schemaMissingTables.length > 0) {
    const sep = getCurrentLanguage() === 'en' ? ', ' : '、';
    warnings.push(
      translate('cloud.warnMissingTablesPull', { tables: schemaMissingTables.join(sep) }),
    );
  }

  const deletedHabits = new Set(parsedHabits.deletedIds);
  const deletedCheckins = new Set(parsedCheckins.deletedIds);
  const deletedGoals = new Set(parsedGoals.deletedIds);
  const deletedCountdowns = new Set(parsedCountdowns.deletedIds);

  const normalized = normalizeAppState({
    settings,
    habits: parsedHabits.items.filter((h) => !deletedHabits.has(h.id)),
    checkins: parsedCheckins.items.filter(
      (c) => !deletedHabits.has(c.habitId) && !deletedCheckins.has(c.id),
    ),
    pomodoroRecords: parsedPomodoro.items,
    goals: parsedGoals.items.filter((g) => !deletedGoals.has(g.id)),
    countdowns: parsedCountdowns.items.filter((c) => !deletedCountdowns.has(c.id)),
    deletedHabitIds: parsedHabits.deletedIds,
    deletedCheckinIds: parsedCheckins.deletedIds,
    deletedGoalIds: parsedGoals.deletedIds,
    deletedCountdownIds: parsedCountdowns.deletedIds,
  });

  return {
    habits: normalized.habits,
    checkins: normalized.checkins,
    records: normalized.pomodoroRecords,
    goals: normalized.goals,
    countdowns: normalized.countdowns,
    settings: normalized.settings,
    avatarData,
    deletedHabitIds: normalized.deletedHabitIds,
    deletedCheckinIds: normalized.deletedCheckinIds,
    deletedGoalIds: normalized.deletedGoalIds || [],
    deletedCountdownIds: normalized.deletedCountdownIds || [],
    schemaMissingTables,
    warnings,
  };
}

// ── 双机冲突合并（纯函数，按 updatedAt 最新胜出 + 墓碑并集过滤） ─────────

function entityTimestamp(item: { updatedAt?: string; createdAt?: string }): number {
  const u = item.updatedAt ? Date.parse(item.updatedAt) : Number.NaN;
  if (!Number.isNaN(u)) return u;
  const c = item.createdAt ? Date.parse(item.createdAt) : Number.NaN;
  if (!Number.isNaN(c)) return c;
  return 0;
}

function mergeEntitiesByTimestamp<T extends { id: string; updatedAt?: string; createdAt?: string }>(
  cloudList: T[],
  localList: T[],
  deletedSet: Set<string>,
): { merged: T[]; localHasUpdates: boolean } {
  const cloudMap = new Map<string, T>();
  for (const item of cloudList) {
    if (!deletedSet.has(item.id)) cloudMap.set(item.id, item);
  }

  const localMap = new Map<string, T>();
  for (const item of localList) {
    if (!deletedSet.has(item.id)) localMap.set(item.id, item);
  }

  const result = new Map<string, T>();
  let localHasUpdates = false;

  for (const [id, cItem] of cloudMap) {
    const lItem = localMap.get(id);
    if (!lItem) {
      result.set(id, cItem);
      continue;
    }
    const cTs = entityTimestamp(cItem);
    const lTs = entityTimestamp(lItem);
    if (cTs > lTs) {
      result.set(id, cItem);
    } else if (lTs > cTs) {
      result.set(id, lItem);
      localHasUpdates = true;
    } else {
      // 时间戳相等（如旧数据无 updatedAt）：优先保留本地，避免覆盖刚刚未上云的编辑
      result.set(id, lItem);
      if (JSON.stringify(lItem) !== JSON.stringify(cItem)) {
        localHasUpdates = true;
      }
    }
  }

  for (const [id, lItem] of localMap) {
    if (!cloudMap.has(id)) {
      result.set(id, lItem);
      localHasUpdates = true;
    }
  }

  return { merged: [...result.values()], localHasUpdates };
}

/**
 * 统一将本地状态中的所有实体 ID、外键引用与墓碑 ID 规整为与 pushAll 完全一致的 UUID，
 * 避免本地老数据（非 UUID）推上云变成 UUID 后，下次 pull 合并时因 key 不匹配产生重复副本或墓碑失效。
 */
export function canonicalizeStateIds(raw: AppState): AppState {
  const s = normalizeAppState(raw);
  const habitIdMap = new Map<string, string>();
  const habits = dedupeById(
    s.habits.map((h, idx) => {
      const uuid = ensureUuid('habit', h.id, `${idx}:${h.name}`);
      habitIdMap.set(h.id, uuid);
      return uuid === h.id ? h : { ...h, id: uuid, ...(h.legacyId ? {} : { legacyId: h.id }) };
    }),
  );

  const goalIdMap = new Map<string, string>();
  const goals = dedupeById(
    s.goals.map((g, idx) => {
      const uuid = ensureUuid('goal', g.id, `${idx}:${g.name}`);
      goalIdMap.set(g.id, uuid);
      return uuid === g.id ? g : { ...g, id: uuid, ...(g.legacyId ? {} : { legacyId: g.id }) };
    }),
  );

  const countdownIdMap = new Map<string, string>();
  const countdowns = dedupeById(
    s.countdowns.map((c, idx) => {
      const uuid = ensureUuid('countdown', c.id, `${idx}:${c.name}:${c.targetDate}`);
      countdownIdMap.set(c.id, uuid);
      return uuid === c.id ? c : { ...c, id: uuid, ...(c.legacyId ? {} : { legacyId: c.id }) };
    }),
  );

  const checkins = dedupeById(
    s.checkins.map((c, idx) => {
      const mappedHabitId = habitIdMap.get(c.habitId) || ensureUuid('habit', c.habitId);
      const uuid = ensureUuid('checkin', c.id, `${mappedHabitId}:${c.date}:${idx}`);
      return uuid === c.id && mappedHabitId === c.habitId
        ? c
        : { ...c, id: uuid, habitId: mappedHabitId };
    }),
  );

  const pomodoroRecords = dedupeById(
    (s.pomodoroRecords || []).map((r, idx) => {
      const uuid = ensureUuid('pomodoro', r.id, `${idx}:${r.date}:${r.minutes}`);
      const mappedHabitId = r.habitId
        ? habitIdMap.get(r.habitId) || goalIdMap.get(r.habitId) || ensureUuid('habit', r.habitId)
        : undefined;
      return uuid === r.id && mappedHabitId === r.habitId
        ? r
        : {
            ...r,
            id: uuid,
            ...(r.legacyId || uuid === r.id ? {} : { legacyId: r.id }),
            ...(mappedHabitId ? { habitId: mappedHabitId } : {}),
          };
    }),
  );

  const deletedHabitIds = Array.from(
    new Set(s.deletedHabitIds.filter(Boolean).map((id) => habitIdMap.get(id) || ensureUuid('habit', id))),
  );
  const deletedCheckinIds = Array.from(
    new Set(s.deletedCheckinIds.filter(Boolean).map((id) => ensureUuid('checkin', id))),
  );
  const deletedGoalIds = Array.from(
    new Set((s.deletedGoalIds || []).filter(Boolean).map((id) => goalIdMap.get(id) || ensureUuid('goal', id))),
  );
  const deletedCountdownIds = Array.from(
    new Set(
      (s.deletedCountdownIds || [])
        .filter(Boolean)
        .map((id) => countdownIdMap.get(id) || ensureUuid('countdown', id)),
    ),
  );

  let activePomodoro = s.activePomodoro;
  if (activePomodoro) {
    const nextHabitId =
      activePomodoro.habitId === 'free-focus'
        ? activePomodoro.habitId
        : habitIdMap.get(activePomodoro.habitId) || goalIdMap.get(activePomodoro.habitId) || activePomodoro.habitId;
    const nextGoalId = activePomodoro.goalId
      ? goalIdMap.get(activePomodoro.goalId) || activePomodoro.goalId
      : undefined;
    if (nextHabitId !== activePomodoro.habitId || nextGoalId !== activePomodoro.goalId) {
      activePomodoro = {
        ...activePomodoro,
        habitId: nextHabitId,
        ...(nextGoalId ? { goalId: nextGoalId } : {}),
      };
    }
  }

  return {
    ...s,
    habits,
    checkins,
    pomodoroRecords,
    goals,
    countdowns,
    activePomodoro,
    deletedHabitIds,
    deletedCheckinIds,
    deletedGoalIds,
    deletedCountdownIds,
  };
}

export function mergeCloudAndLocalState(
  localRaw: AppState,
  cloud: CloudPullResult,
): { state: AppState; needsPush: boolean } {
  const local = canonicalizeStateIds(localRaw);

  const cloudDeletedHabits = cloud.deletedHabitIds.filter(Boolean).map((id) => ensureUuid('habit', id));
  const cloudDeletedCheckins = cloud.deletedCheckinIds.filter(Boolean).map((id) => ensureUuid('checkin', id));
  const cloudDeletedGoals = (cloud.deletedGoalIds || []).filter(Boolean).map((id) => ensureUuid('goal', id));
  const cloudDeletedCountdowns = (cloud.deletedCountdownIds || []).filter(Boolean).map((id) => ensureUuid('countdown', id));

  const deletedHabitIds = Array.from(
    new Set([...local.deletedHabitIds, ...cloudDeletedHabits]),
  );
  const deletedCheckinIds = Array.from(
    new Set([...local.deletedCheckinIds, ...cloudDeletedCheckins]),
  );
  const deletedGoalIds = Array.from(
    new Set([...(local.deletedGoalIds || []), ...cloudDeletedGoals]),
  );
  const deletedCountdownIds = Array.from(
    new Set([...(local.deletedCountdownIds || []), ...cloudDeletedCountdowns]),
  );

  const delHabitSet = new Set(deletedHabitIds);
  const delCheckinSet = new Set(deletedCheckinIds);
  const delGoalSet = new Set(deletedGoalIds);
  const delCountdownSet = new Set(deletedCountdownIds);

  const cloudDelHabitSet = new Set(cloudDeletedHabits);
  const cloudDelCheckinSet = new Set(cloudDeletedCheckins);
  const cloudDelGoalSet = new Set(cloudDeletedGoals);
  const cloudDelCountdownSet = new Set(cloudDeletedCountdowns);

  const hasNewLocalTombstones =
    local.deletedHabitIds.some((id) => !cloudDelHabitSet.has(id)) ||
    local.deletedCheckinIds.some((id) => !cloudDelCheckinSet.has(id)) ||
    (local.deletedGoalIds || []).some((id) => !cloudDelGoalSet.has(id)) ||
    (local.deletedCountdownIds || []).some((id) => !cloudDelCountdownSet.has(id));

  const habitRes = mergeEntitiesByTimestamp(cloud.habits, local.habits, delHabitSet);
  const habits = habitRes.merged.sort((a, b) => {
    const oa = a.sortOrder ?? Number.MAX_SAFE_INTEGER;
    const ob = b.sortOrder ?? Number.MAX_SAFE_INTEGER;
    if (oa !== ob) return oa - ob;
    return (a.createdAt || '').localeCompare(b.createdAt || '');
  });

  const checkinRes = mergeEntitiesByTimestamp(
    cloud.checkins.filter((c) => !delHabitSet.has(c.habitId)),
    local.checkins.filter((c) => !delHabitSet.has(c.habitId)),
    delCheckinSet,
  );
  const recordRes = mergeEntitiesByTimestamp(
    cloud.records,
    local.pomodoroRecords || [],
    new Set(),
  );
  const goalRes = mergeEntitiesByTimestamp(cloud.goals, local.goals, delGoalSet);
  const countdownRes = mergeEntitiesByTimestamp(
    cloud.countdowns,
    local.countdowns,
    delCountdownSet,
  );

  const localSettingsTs = local.settings?.updatedAt ? Date.parse(local.settings.updatedAt) : 0;
  const cloudSettingsTs = cloud.settings?.updatedAt ? Date.parse(cloud.settings.updatedAt) : 0;
  let mergedSettings: AppSettings;
  let settingsNeedPush = false;
  if (cloudSettingsTs > localSettingsTs) {
    mergedSettings = { ...local.settings, ...cloud.settings };
  } else if (localSettingsTs > cloudSettingsTs) {
    mergedSettings = { ...cloud.settings, ...local.settings };
    settingsNeedPush = true;
  } else {
    mergedSettings = { ...cloud.settings, ...local.settings };
  }

  const needsPush =
    hasNewLocalTombstones ||
    habitRes.localHasUpdates ||
    checkinRes.localHasUpdates ||
    recordRes.localHasUpdates ||
    goalRes.localHasUpdates ||
    countdownRes.localHasUpdates ||
    settingsNeedPush;

  return {
    state: {
      version: STATE_VERSION,
      settings: mergedSettings,
      habits,
      checkins: checkinRes.merged,
      activePomodoro: local.activePomodoro, // 计时器仅属于本机
      pomodoroRecords: recordRes.merged,
      goals: goalRes.merged,
      countdowns: countdownRes.merged,
      deletedHabitIds,
      deletedCheckinIds,
      deletedGoalIds,
      deletedCountdownIds,
    },
    needsPush,
  };
}

/**
 * 构造云端恢复后的目标状态（合并/覆盖）：
 * - replace 模式在云端尚未建 004 新表时，严格保留本机对应的 goals/countdowns/settings，绝不误清空；
 * - merge 模式直接走原生 UUID 合并，并返回 needsPush 以便把本机独有改动推回云端。
 */
export function buildCloudRestoreState(
  localRaw: AppState,
  cloud: CloudPullResult,
  mode: 'merge' | 'replace',
): { state: AppState; needsPush: boolean } {
  if (mode === 'merge') {
    return mergeCloudAndLocalState(localRaw, cloud);
  }
  const local = canonicalizeStateIds(localRaw);
  const missingGoals = cloud.schemaMissingTables.includes('user_goals');
  const missingCountdowns = cloud.schemaMissingTables.includes('user_countdowns');
  const missingSettings = cloud.schemaMissingTables.includes('user_settings');

  const state = normalizeAppState({
    version: STATE_VERSION,
    settings: missingSettings ? local.settings : (cloud.settings ?? local.settings),
    habits: cloud.habits,
    checkins: cloud.checkins,
    activePomodoro: local.activePomodoro,
    pomodoroRecords: cloud.records,
    goals: missingGoals ? local.goals : cloud.goals,
    countdowns: missingCountdowns ? local.countdowns : cloud.countdowns,
    deletedHabitIds: cloud.deletedHabitIds,
    deletedCheckinIds: cloud.deletedCheckinIds,
    deletedGoalIds: missingGoals ? (local.deletedGoalIds || []) : cloud.deletedGoalIds,
    deletedCountdownIds: missingCountdowns ? (local.deletedCountdownIds || []) : cloud.deletedCountdownIds,
  });

  return { state, needsPush: false };
}

// ── 自定义头像独立同步（user_settings.avatar_data，彻底移出 JWT） ─────

const AVATAR_CACHE_PREFIX = 'habit-avatar-';

export function getCachedUserAvatar(userId: string): string | null {
  try {
    return localStorage.getItem(`${AVATAR_CACHE_PREFIX}${userId}`);
  } catch {
    return null;
  }
}

export function setCachedUserAvatar(userId: string, avatarData: string | null): void {
  try {
    const key = `${AVATAR_CACHE_PREFIX}${userId}`;
    if (avatarData) localStorage.setItem(key, avatarData);
    else localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

export async function saveUserAvatar(
  userId: string,
  avatarData: string | null,
  options: { client?: SupabaseClient | null } = {},
): Promise<{ savedToCloud: boolean; schemaMissing?: boolean }> {
  const compact = avatarData
    ? (await shrinkDataUrlIfNeeded(avatarData, 10_800, 96)) || avatarData
    : null;
  setCachedUserAvatar(userId, compact);

  const client = options.client !== undefined ? options.client : getSupabase();
  if (!client || isOffline()) return { savedToCloud: false };

  const { error } = await client
    .from('user_settings')
    .upsert(
      {
        user_id: userId,
        avatar_data: compact,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' },
    );

  if (error) {
    if (isSchemaMissingError(error)) {
      return { savedToCloud: false, schemaMissing: true };
    }
    throw classifyCloudError(error, 'user_settings');
  }
  return { savedToCloud: true };
}

export async function loadUserAvatar(
  userId: string,
  options: { client?: SupabaseClient | null } = {},
): Promise<string | null> {
  const client = options.client !== undefined ? options.client : getSupabase();
  if (!client || isOffline()) return getCachedUserAvatar(userId);

  const { data, error } = await client
    .from('user_settings')
    .select('avatar_data')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    if (isSchemaMissingError(error)) return getCachedUserAvatar(userId);
    return getCachedUserAvatar(userId);
  }

  // 云端明确返回行时以云端为准（含 avatar_data === null 表示另一台设备已清掉自定义头像）
  if (data) {
    const avatar = typeof data.avatar_data === 'string' && data.avatar_data ? data.avatar_data : null;
    setCachedUserAvatar(userId, avatar);
    return avatar;
  }

  return getCachedUserAvatar(userId);
}

// ── 结构化云端健康诊断（供数据备份页展示真实状态与复制排查信息） ─────────

export async function checkCloudHealth(
  options: { client?: SupabaseClient | null } = {},
): Promise<CloudHealthReport> {
  const configured = options.client !== undefined ? Boolean(options.client) : hasSupabaseConfig();
  const online = !isOffline();

  if (!configured) {
    return {
      ok: false,
      configured: false,
      online,
      authenticated: false,
      jwtBytes: 0,
      hasBloatedJwtAvatar: false,
      schemaReady: false,
      missingTables: [],
      error: new CloudSyncError('not_configured', translate('cloud.healthNotConfigured')),
    };
  }

  if (!online) {
    return {
      ok: false,
      configured: true,
      online: false,
      authenticated: false,
      jwtBytes: 0,
      hasBloatedJwtAvatar: false,
      schemaReady: false,
      missingTables: [],
      error: new CloudSyncError('network', translate('cloud.healthOffline')),
    };
  }

  const client = getClientOrThrow(options.client);
  let session;
  try {
    const res = await client.auth.getSession();
    if (res.error) throw classifyCloudError(res.error);
    session = res.data?.session;
  } catch (e) {
    return {
      ok: false,
      configured: true,
      online: true,
      authenticated: false,
      jwtBytes: 0,
      hasBloatedJwtAvatar: false,
      schemaReady: false,
      missingTables: [],
      error: classifyCloudError(e),
    };
  }

  if (!session?.user) {
    return {
      ok: false,
      configured: true,
      online: true,
      authenticated: false,
      jwtBytes: 0,
      hasBloatedJwtAvatar: false,
      schemaReady: false,
      missingTables: [],
      error: new CloudSyncError('auth', translate('cloud.healthNotLoggedIn')),
    };
  }

  const jwtBytes = (session.access_token || '').length;
  const metaAvatar = session.user.user_metadata?.avatar;
  const hasBloatedJwtAvatar = typeof metaAvatar === 'string' && metaAvatar.startsWith('data:');

  // 探测核心表是否通畅
  const coreProbe = await client
    .from('user_habits')
    .select('id')
    .eq('user_id', session.user.id)
    .limit(1);
  if (coreProbe.error) {
    return {
      ok: false,
      configured: true,
      online: true,
      authenticated: true,
      jwtBytes,
      hasBloatedJwtAvatar,
      schemaReady: false,
      missingTables: [],
      error: classifyCloudError(coreProbe.error, 'user_habits'),
    };
  }

  // 探测 004 新表是否存在（同时捕获非缺表的权限/网络/服务端错误）
  const missingTables: string[] = [];
  let probeError: CloudSyncError | undefined;
  await Promise.all(
    (['user_goals', 'user_countdowns', 'user_settings'] as const).map(async (tbl) => {
      const col = tbl === 'user_settings' ? 'user_id' : 'id';
      const probe = await client
        .from(tbl)
        .select(col)
        .eq('user_id', session.user.id)
        .limit(1);
      if (probe.error) {
        if (isSchemaMissingError(probe.error)) {
          missingTables.push(tbl);
        } else if (!probeError) {
          probeError = classifyCloudError(probe.error, tbl);
        }
      }
    }),
  );

  if (probeError) {
    return {
      ok: false,
      configured: true,
      online: true,
      authenticated: true,
      jwtBytes,
      hasBloatedJwtAvatar,
      schemaReady: false,
      missingTables,
      error: probeError,
    };
  }

  return {
    ok: true,
    configured: true,
    online: true,
    authenticated: true,
    jwtBytes,
    hasBloatedJwtAvatar,
    schemaReady: missingTables.length === 0,
    missingTables,
  };
}
