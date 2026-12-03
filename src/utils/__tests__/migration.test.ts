import { describe, expect, it } from 'vitest';
import {
  buildExportState,
  dedupeById,
  ensureUuid,
  importBackup,
  isUuid,
  normalizeAppState,
  parseBackup,
  serializeBackup,
} from '../migration';
import type { AppState } from '../../types';

const emptyState: AppState = normalizeAppState({});

describe('migration & UUID normalization', () => {
  it('preserves targetValue === 0 for quit-quota goals across normalize / export / parse / import', () => {
    const raw = {
      goals: [
        {
          id: 'goal-zero',
          name: '90天零糖饮',
          emoji: '🧋',
          category: '饮食',
          mode: 'quit-quota',
          targetValue: 0,
          currentValue: 0,
          unit: '次',
          startDate: '2026-01-01',
          endDate: '2026-03-31',
          status: 'active',
          createdAt: '2026-01-01T00:00:00.000Z',
          events: [],
        },
        {
          id: 'goal-build',
          name: '读书',
          emoji: '📚',
          category: '学习',
          mode: 'build',
          targetValue: 0, // 非限额模式应回退到 >= 1
          currentValue: 0,
          unit: '本',
          startDate: '2026-01-01',
          status: 'active',
          createdAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    };

    const normalized = normalizeAppState(raw);
    expect(normalized.goals[0].targetValue).toBe(0);
    expect(normalized.goals[1].targetValue).toBe(1);

    // 完整序列化 → 解析 → 合并/覆盖导入后依然保持 0
    const json = serializeBackup(normalized);
    const parsed = parseBackup(json);
    expect(parsed.state.goals[0].targetValue).toBe(0);

    const merged = importBackup(parsed, emptyState, 'merge').state;
    expect(merged.goals[0].targetValue).toBe(0);
    expect(isUuid(merged.goals[0].id)).toBe(true);

    const replaced = importBackup(parsed, emptyState, 'replace').state;
    expect(replaced.goals[0].targetValue).toBe(0);
  });

  it('ensureUuid produces deterministic non-colliding UUIDs across entity kinds and empty IDs', () => {
    const habitUuid = ensureUuid('habit', 'abc-123');
    const goalUuid = ensureUuid('goal', 'abc-123');
    expect(isUuid(habitUuid)).toBe(true);
    expect(isUuid(goalUuid)).toBe(true);
    expect(habitUuid).not.toBe(goalUuid);
    expect(ensureUuid('habit', 'abc-123')).toBe(habitUuid);

    const existingUuid = 'A1B2C3D4-E5F6-4789-8ABC-DEF012345678';
    expect(ensureUuid('habit', existingUuid)).toBe(existingUuid.toLowerCase());

    const emptyA = ensureUuid('habit', '', '0:喝水');
    const emptyB = ensureUuid('habit', '', '1:跑步');
    expect(isUuid(emptyA)).toBe(true);
    expect(isUuid(emptyB)).toBe(true);
    expect(emptyA).not.toBe(emptyB);
  });

  it('maps non-UUID deletedCheckinIds / deletedGoalIds / deletedCountdownIds and avoids empty-ID collisions', () => {
    const legacyBackup = {
      habits: [
        { id: '', name: '早起', emoji: '🌅', color: '#6366f1', frequency: { type: 'daily' }, createdAt: '2026-01-01T00:00:00.000Z', archived: false },
        { id: '', name: '冥想', emoji: '🧘', color: '#10b981', frequency: { type: 'daily' }, createdAt: '2026-01-02T00:00:00.000Z', archived: false },
        { id: 'wx_habit_1', name: '喝水', emoji: '💧', color: 'bg-blue-500', frequency: { type: 'daily' }, createdAt: '2026-01-03T00:00:00.000Z', archived: false },
      ],
      checkins: [
        { id: 'wx_habit_1__2026-01-05__1', habitId: 'wx_habit_1', date: '2026-01-05' },
      ],
      deletedHabitIds: ['wx_deleted_h1'],
      deletedCheckinIds: ['wx_habit_1__2026-01-04__1'],
      deletedGoalIds: ['wx_deleted_g1'],
      deletedCountdownIds: ['wx_deleted_c1'],
    };

    const parsed = parseBackup(JSON.stringify(legacyBackup));
    const imported = importBackup(parsed, emptyState, 'replace').state;

    // 三个习惯（含两个空 id）全部拿到互不相同的合法 UUID
    expect(imported.habits).toHaveLength(3);
    const habitIds = new Set(imported.habits.map((h) => h.id));
    expect(habitIds.size).toBe(3);
    imported.habits.forEach((h) => expect(isUuid(h.id)).toBe(true));

    // 所有墓碑 ID 也全部转为合法 UUID，避免写 Supabase UUID 列报错
    expect(imported.deletedHabitIds.every(isUuid)).toBe(true);
    expect(imported.deletedCheckinIds.every(isUuid)).toBe(true);
    expect((imported.deletedGoalIds || []).every(isUuid)).toBe(true);
    expect((imported.deletedCountdownIds || []).every(isUuid)).toBe(true);

    // 导出回小程序时恢复 legacyId
    const exported = buildExportState(imported);
    expect(exported.habits.some((h) => h.id === 'wx_habit_1')).toBe(true);
  });

  it('dedupeById keeps the latest updatedAt entry', () => {
    const list = dedupeById([
      { id: '1', name: 'older', updatedAt: '2026-01-01T00:00:00.000Z' },
      { id: '1', name: 'newer', updatedAt: '2026-02-01T00:00:00.000Z' },
      { id: '1', name: 'stale', updatedAt: '2025-12-01T00:00:00.000Z' },
    ]);
    expect(list).toHaveLength(1);
    expect(list[0].name).toBe('newer');
  });

  it('rejects invalid JSON and missing known arrays in parseBackup', () => {
    expect(() => parseBackup('not-json')).toThrow('有效');
    expect(() => parseBackup('{}')).toThrow('没有找到');
  });

  it('does not attach orphan checkins/pomodoro records to old habits during replace-mode import', () => {
    const current = normalizeAppState({
      habits: [
        { id: '11111111-1111-4111-8111-111111111111', name: '旧习惯', emoji: '💪', color: '#6366f1', frequency: { type: 'daily' }, createdAt: '2026-01-01T00:00:00.000Z', archived: false },
      ],
    });
    const parsed = parseBackup(JSON.stringify({
      habits: [
        { id: '22222222-2222-4222-8222-222222222222', name: '新习惯', emoji: '📖', color: '#10b981', frequency: { type: 'daily' }, createdAt: '2026-02-01T00:00:00.000Z', archived: false },
      ],
      checkins: [
        { id: 'c1', habitId: '11111111-1111-4111-8111-111111111111', date: '2026-02-01' },
        { id: 'c2', habitId: '22222222-2222-4222-8222-222222222222', date: '2026-02-01' },
      ],
      pomodoroRecords: [
        { id: 'p1', habitId: '11111111-1111-4111-8111-111111111111', date: '2026-02-01', minutes: 25 },
        { id: 'p2', habitId: '22222222-2222-4222-8222-222222222222', date: '2026-02-01', minutes: 25 },
      ],
    }));

    const replaced = importBackup(parsed, current, 'replace');
    expect(replaced.summary.skippedCheckins).toBe(1);
    expect(replaced.state.checkins).toHaveLength(1);
    expect(replaced.state.checkins[0].habitId).toBe('22222222-2222-4222-8222-222222222222');
    expect(replaced.state.pomodoroRecords).toHaveLength(1);
    expect(replaced.state.pomodoroRecords[0].habitId).toBe('22222222-2222-4222-8222-222222222222');
  });
});
