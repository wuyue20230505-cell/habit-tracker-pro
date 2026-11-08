import { supabase } from '../lib/supabase';
import type { Habit, Checkin, PomodoroRecord } from '../types';

// 墓碑机制：
// - 习惯删除后保留 { id, deleted: true } 行，其他设备 pull 后知道要删；
// - 打卡删除后同样保留墓碑，避免「本机删了、云端又拉回来」。
//
// 旧实现每次 push 先 delete 全表再 insert，配合 1000 行上限会静默丢数据；
// 现在改为按 (user_id, id) upsert，只有用户明确选择「覆盖导入」时才清空重写。

const PAGE = 1000;
const CHUNK = 300;

let pushQueue: Promise<unknown> = Promise.resolve();

/** 串行化 push：避免连续操作时多个全量写互相覆盖 */
function enqueue<T>(fn: () => Promise<T>): Promise<T> {
  const next = pushQueue.then(fn, fn);
  pushQueue = next.catch(() => undefined);
  return next;
}

async function currentUser() {
  if (!supabase) return null;
  const { data: { user } } = await supabase.auth.getUser();
  return user;
}

async function fetchAll(table: string, select: string, userId: string): Promise<any[]> {
  if (!supabase) return [];
  const rows: any[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from(table)
      .select(select)
      .eq('user_id', userId)
      .range(from, from + PAGE - 1);
    if (error) throw error;
    if (!data || data.length === 0) break;
    rows.push(...data);
    if (data.length < PAGE) break;
  }
  return rows;
}

async function insertChunks(table: string, rows: any[]): Promise<void> {
  if (!supabase) return;
  for (let i = 0; i < rows.length; i += CHUNK) {
    const chunk = rows.slice(i, i + CHUNK);
    const { error } = await supabase.from(table).insert(chunk);
    if (error) throw error;
  }
}

async function upsertChunks(table: string, rows: any[], onConflict: string): Promise<void> {
  if (!supabase) return;
  for (let i = 0; i < rows.length; i += CHUNK) {
    const chunk = rows.slice(i, i + CHUNK);
    const { error } = await supabase.from(table).upsert(chunk, { onConflict });
    if (error) throw error;
  }
}

/** 清掉旧版本留下的「DB id ≠ 业务 id」行，避免同一条数据在云端出现两份 */
async function cleanupLegacyRows(
  table: string,
  userId: string,
  dataKey: string,
): Promise<void> {
  if (!supabase) return;
  const rows = await fetchAll(table, `id,${dataKey}`, userId);
  const legacyIds = rows
    .filter((r) => {
      const data = r[dataKey];
      return data && data.id && String(r.id) !== String(data.id);
    })
    .map((r) => r.id);
  for (let i = 0; i < legacyIds.length; i += CHUNK) {
    const { error } = await supabase
      .from(table)
      .delete()
      .eq('user_id', userId)
      .in('id', legacyIds.slice(i, i + CHUNK));
    if (error) throw error;
  }
}

// ── 习惯 ──────────────────────────────────────
export async function pushHabits(
  habits: Habit[],
  deletedHabitIds: string[] = [],
  replace = false,
): Promise<void> {
  const user = await currentUser();
  if (!supabase || !user) return;

  const deleted = new Set(deletedHabitIds);
  const live = habits.filter((h) => !deleted.has(h.id));
  const rows = [
    ...live.map((h) => ({
      id: h.id,
      user_id: user.id,
      habit_data: h,
      updated_at: new Date().toISOString(),
    })),
    ...[...deleted].map((id) => ({
      id,
      user_id: user.id,
      habit_data: { id, deleted: true },
      updated_at: new Date().toISOString(),
    })),
  ];

  if (replace) {
    const { error } = await supabase.from('user_habits').delete().eq('user_id', user.id);
    if (error) throw error;
    await insertChunks('user_habits', rows);
    return;
  }

  await cleanupLegacyRows('user_habits', user.id, 'habit_data');
  await upsertChunks('user_habits', rows, 'user_id,id');
}

// ── 打卡 ──────────────────────────────────────
export async function pushCheckins(
  checkins: Checkin[],
  deletedHabitIds: string[] = [],
  deletedCheckinIds: string[] = [],
  replace = false,
): Promise<void> {
  const user = await currentUser();
  if (!supabase || !user) return;

  const deletedHabits = new Set(deletedHabitIds);
  const deletedCheckins = new Set(deletedCheckinIds);
  const live = checkins.filter(
    (c) => !deletedHabits.has(c.habitId) && !deletedCheckins.has(c.id),
  );
  const rows = [
    ...live.map((c) => ({
      id: c.id,
      user_id: user.id,
      checkin_data: c,
    })),
    ...[...deletedCheckins].map((id) => ({
      id,
      user_id: user.id,
      checkin_data: { id, deleted: true },
    })),
  ];

  if (replace) {
    const { error } = await supabase.from('user_checkins').delete().eq('user_id', user.id);
    if (error) throw error;
    await insertChunks('user_checkins', rows);
    return;
  }

  await cleanupLegacyRows('user_checkins', user.id, 'checkin_data');
  await upsertChunks('user_checkins', rows, 'user_id,id');
}

// ── 番茄记录 ──────────────────────────────────
export async function pushPomodoro(
  records: PomodoroRecord[],
  replace = false,
): Promise<void> {
  const user = await currentUser();
  if (!supabase || !user) return;
  if (records.length === 0 && !replace) return;

  const rows = records.map((r) => ({
    id: r.id,
    user_id: user.id,
    record_data: r,
  }));

  if (replace) {
    const { error } = await supabase.from('user_pomodoro').delete().eq('user_id', user.id);
    if (error) throw error;
    await insertChunks('user_pomodoro', rows);
    return;
  }

  await cleanupLegacyRows('user_pomodoro', user.id, 'record_data');
  try {
    await upsertChunks('user_pomodoro', rows, 'user_id,id');
  } catch (e: any) {
    // 旧库没有 (user_id,id) 唯一约束时 upsert 会报 42P10；
    // 降级为「按 id 删除再插入」，效果一致且不会清空其他记录。
    if (!String(e?.code || e?.message || e).includes('42P10')) throw e;
    for (let i = 0; i < rows.length; i += CHUNK) {
      const chunk = rows.slice(i, i + CHUNK);
      const { error: delError } = await supabase
        .from('user_pomodoro')
        .delete()
        .eq('user_id', user.id)
        .in('id', chunk.map((r) => r.id));
      if (delError) throw delError;
      await insertChunks('user_pomodoro', chunk);
    }
  }
}

export async function pushAll(
  habits: Habit[],
  checkins: Checkin[],
  records: PomodoroRecord[],
  deletedHabitIds: string[] = [],
  deletedCheckinIds: string[] = [],
  options: { replace?: boolean } = {},
): Promise<void> {
  if (!supabase) return;
  await enqueue(async () => {
    await Promise.all([
      pushHabits(habits, deletedHabitIds, !!options.replace),
      pushCheckins(checkins, deletedHabitIds, deletedCheckinIds, !!options.replace),
      pushPomodoro(records, !!options.replace),
    ]);
  });
}

// ── 下载数据 ──────────────────────────────────
export async function pullHabits(): Promise<{ habits: Habit[]; deletedHabitIds: string[] }> {
  const user = await currentUser();
  if (!supabase || !user) return { habits: [], deletedHabitIds: [] };
  const rows = await fetchAll('user_habits', 'habit_data', user.id);
  const habits: Habit[] = [];
  const deletedHabitIds: string[] = [];
  rows.forEach((r) => {
    const h = r.habit_data as any;
    if (!h) return;
    if (h.deleted) deletedHabitIds.push(h.id);
    else habits.push(h);
  });
  return { habits, deletedHabitIds };
}

export async function pullCheckins(): Promise<{ checkins: Checkin[]; deletedCheckinIds: string[] }> {
  const user = await currentUser();
  if (!supabase || !user) return { checkins: [], deletedCheckinIds: [] };
  const rows = await fetchAll('user_checkins', 'checkin_data', user.id);
  const checkins: Checkin[] = [];
  const deletedCheckinIds: string[] = [];
  rows.forEach((r) => {
    const c = r.checkin_data as any;
    if (!c) return;
    if (c.deleted) deletedCheckinIds.push(c.id);
    else checkins.push(c);
  });
  return { checkins, deletedCheckinIds };
}

export async function pullPomodoro(): Promise<PomodoroRecord[]> {
  const user = await currentUser();
  if (!supabase || !user) return [];
  const rows = await fetchAll('user_pomodoro', 'record_data', user.id);
  return rows.map((r) => r.record_data as PomodoroRecord).filter(Boolean);
}

export async function pullAll(): Promise<{
  habits: Habit[];
  checkins: Checkin[];
  records: PomodoroRecord[];
  deletedHabitIds: string[];
  deletedCheckinIds: string[];
}> {
  const [
    { habits, deletedHabitIds },
    { checkins, deletedCheckinIds },
    records,
  ] = await Promise.all([pullHabits(), pullCheckins(), pullPomodoro()]);
  const deletedHabits = new Set(deletedHabitIds);
  const deletedCheckins = new Set(deletedCheckinIds);
  return {
    habits,
    checkins: checkins.filter(
      (c) => !deletedHabits.has(c.habitId) && !deletedCheckins.has(c.id),
    ),
    records,
    deletedHabitIds,
    deletedCheckinIds,
  };
}
