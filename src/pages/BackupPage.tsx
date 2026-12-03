// 数据备份与迁移（与小程序 pages/backup 对齐）
//
// 结构：本机数据 → 云端全量同步（6表）→ 导出（原生 Capacitor + Web）→ 导入 → CSV → 详细说明。

import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { getAppName } from '../config/app';
import { useI18n } from '../i18n';
import ConfirmDialog from '../components/ConfirmDialog';
import {
  importBackup,
  loadAutoBackup,
  parseBackup,
  saveAutoBackup,
  serializeBackup,
  type ParsedBackup,
} from '../utils/migration';
import {
  checkCloudHealth,
  classifyCloudError,
  formatCloudDiagnostic,
  type CloudHealthReport,
  type CloudPullResult,
  type CloudSyncError,
} from '../utils/cloudSync';
import { showToast } from '../utils/toast';
import { today } from '../utils/date';
import { goalCurrentValue, goalMet, goalModeLabel, goalUnit } from '../utils/goals';
import type { AppState } from '../types';

type Sheet = 'none' | 'preview' | 'paste';
type PendingOrigin = 'file' | 'clipboard' | 'paste' | 'auto' | 'cloud';

interface PendingBackup {
  state: AppState;
  origin: PendingOrigin;
  label: string;
  source: 'app' | 'weapp' | 'unknown';
  exportedAt?: string;
  cloudResult?: CloudPullResult;
}

interface BackupMeta {
  lastExportAt?: number;
  lastImportAt?: number;
  lastCloudAt?: number;
}

const META_KEY = 'habit-backup-meta';

function loadMeta(): BackupMeta {
  try {
    const raw = localStorage.getItem(META_KEY);
    if (!raw) return {};
    const obj = JSON.parse(raw);
    return obj && typeof obj === 'object' ? obj : {};
  } catch {
    return {};
  }
}

function patchMeta(patch: BackupMeta): BackupMeta {
  const next = { ...loadMeta(), ...patch };
  try {
    localStorage.setItem(META_KEY, JSON.stringify(next));
  } catch {
    /* 记录失败不影响主流程 */
  }
  return next;
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function fmtTime(ts: number | null | undefined, emptyLabel: string): string {
  if (!ts || ts <= 0) return emptyLabel;
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return emptyLabel;
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fmtIso(iso: string | undefined, emptyLabel: string): string {
  if (!iso) return emptyLabel;
  const ts = Date.parse(iso);
  return Number.isNaN(ts) ? iso : fmtTime(ts, emptyLabel);
}

function countsOf(state: AppState) {
  return {
    habits: state.habits.length,
    checkins: state.checkins.length,
    goals: state.goals.length,
    countdowns: state.countdowns.length,
  };
}

export default function BackupPage() {
  const {
    state,
    replaceState,
    syncStatus,
    lastSyncError,
    lastSyncWarnings,
    lastSyncedAt,
    syncNow,
    pullFromCloud,
    applyCloudRestore,
  } = useApp();
  const { user } = useAuth();
  const { t, lang, isEn } = useI18n();
  const navigate = useNavigate();
  const [sheet, setSheet] = useState<Sheet>('none');
  const [pending, setPending] = useState<PendingBackup | null>(null);
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [pasteText, setPasteText] = useState('');
  const [meta, setMeta] = useState<BackupMeta>(() => loadMeta());
  const [busy, setBusy] = useState(false);
  const [checkingHealth, setCheckingHealth] = useState(false);
  const [health, setHealth] = useState<CloudHealthReport | null>(null);
  const [actionError, setActionError] = useState<CloudSyncError | null>(null);
  const [confirmReplaceOpen, setConfirmReplaceOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const autoBackup = loadAutoBackup();

  const emptyTime = t('common.none');
  const summaryLine = (st: AppState): string => t('backup.summaryLine', countsOf(st));
  const listSep = isEn ? ', ' : '、';

  const faqItems = [
    { title: t('backup.faq1Title'), body: t('backup.faq1Body') },
    { title: t('backup.faq2Title'), body: isEn ? t('backup.faq2BodyEn') : t('backup.faq2BodyCn') },
    { title: t('backup.faq3Title'), body: t('backup.faq3Body') },
    ...(!isEn ? [{ title: t('backup.faq4Title'), body: t('backup.faq4Body') }] : []),
    { title: t('backup.faq5Title'), body: t('backup.faq5Body') },
    { title: t('backup.faq6Title'), body: t('backup.faq6Body') },
  ];

  const refreshMeta = () => setMeta(loadMeta());
  const pendingCounts = pending ? countsOf(pending.state) : null;
  const activeError = actionError || lastSyncError;
  const effectiveCloudAt = lastSyncedAt || meta.lastCloudAt;

  // ====== 导出（Android 原生走 Filesystem + Share，Web 走 Web Share / 下载） ======
  const shareOrDownload = async (
    text: string,
    fileName: string,
    mime: string,
    title: string,
  ): Promise<'shared' | 'downloaded' | 'cancelled' | 'failed'> => {
    if (Capacitor.isNativePlatform()) {
      try {
        const saved = await Filesystem.writeFile({
          path: fileName,
          data: text,
          directory: Directory.Cache,
          encoding: Encoding.UTF8,
        });
        await Share.share({
          title,
          url: saved.uri,
          dialogTitle: title,
        });
        return 'shared';
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err || '');
        if (/cancel/i.test(msg)) {
          showToast(t('backup.toastShareCancelled'));
          return 'cancelled';
        }
        showToast(t('backup.toastExportFailed', { reason: msg || t('backup.toastCacheWriteFailed') }));
        return 'failed';
      }
    }

    const nav = navigator as Navigator & {
      share?: (data: ShareData) => Promise<void>;
      canShare?: (data: ShareData) => boolean;
    };
    if (nav.share) {
      try {
        const file = new File([text], fileName, { type: mime });
        const data: ShareData = { title, files: [file] };
        if (!nav.canShare || nav.canShare(data)) {
          await nav.share(data);
          return 'shared';
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          showToast(t('backup.toastShareCancelled'));
          return 'cancelled';
        }
        /* 分享不支持文件时继续走浏览器下载 */
      }
    }

    try {
      const blob = new Blob([text], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return 'downloaded';
    } catch {
      showToast(t('backup.toastExportFallback'));
      return 'failed';
    }
  };

  const exportFilePrefix = isEn
    ? getAppName('en')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'habit'
    : 'habit';

  const exportBackupFile = async () => {
    const json = serializeBackup(state);
    const result = await shareOrDownload(
      json,
      `${exportFilePrefix}-backup-${today()}.json`,
      'application/json',
      t('backup.shareTitleJson', { appName: getAppName(lang) }),
    );
    if (result === 'shared' || result === 'downloaded') {
      patchMeta({ lastExportAt: Date.now() });
      refreshMeta();
      showToast(result === 'shared' ? t('backup.toastShared') : t('backup.toastExported'));
    }
  };

  const copyText = async (text: string, tip = t('common.copied')) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(tip);
      return;
    } catch {
      /* 降级 */
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      showToast(tip);
    } catch {
      showToast(t('common.copyFailed'));
    }
  };

  const exportBackupText = async () => {
    const json = serializeBackup(state);
    patchMeta({ lastExportAt: Date.now() });
    refreshMeta();
    await copyText(json, t('backup.toastCopiedJson'));
  };

  const exportCsv = async () => {
    const csvCell = (val: string) => {
      const clean = val.replace(/\r?\n/g, ' ');
      return /[",]/.test(clean) ? `"${clean.replace(/"/g, '""')}"` : clean;
    };
    const rows: string[] = [t('backup.csvCheckinHeader')];
    const summary = new Map<
      string,
      { date: string; habitName: string; count: number; skipped: boolean; notes: string[] }
    >();
    const habitNames = new Map(state.habits.map((h) => [h.id, h.name]));
    state.checkins.forEach((c) => {
      const habitName = habitNames.get(c.habitId) || c.habitId;
      const key = `${c.date}\0${c.habitId}`;
      const entry = summary.get(key) || {
        date: c.date,
        habitName,
        count: 0,
        skipped: false,
        notes: [],
      };
      if (c.skipped) {
        entry.skipped = true;
      } else {
        entry.count += 1;
      }
      if (c.note?.trim()) entry.notes.push(c.note.trim());
      summary.set(key, entry);
    });
    [...summary.values()]
      .sort((a, b) => a.date.localeCompare(b.date) || a.habitName.localeCompare(b.habitName))
      .forEach((entry) => {
        const status = entry.count > 0
          ? t('backup.csvStatusDone')
          : entry.skipped
            ? t('backup.csvStatusSkipped')
            : '';
        rows.push(
          `${entry.date},${csvCell(entry.habitName)},${entry.count},${status},${csvCell(entry.notes.join(isEn ? '; ' : '；'))}`,
        );
      });

    rows.push('');
    rows.push(t('backup.csvGoalHeader'));
    state.goals.forEach((g) => {
      const statusText = g.status === 'completed'
        ? (goalMet(g) ? t('backup.csvGoalMet') : t('backup.csvGoalExceeded'))
        : g.status === 'active'
          ? t('backup.csvGoalActive')
          : t('backup.csvGoalAbandoned');
      rows.push([
        csvCell(g.name),
        csvCell(goalModeLabel(g, lang)),
        csvCell(statusText),
        goalCurrentValue(g),
        g.targetValue,
        csvCell(goalUnit(g, lang)),
        g.startDate,
        g.endDate || '',
      ].join(','));
    });

    const csv = '\uFEFF' + rows.join('\n');
    const result = await shareOrDownload(
      csv,
      `${exportFilePrefix}-export-${today()}.csv`,
      'text/csv;charset=utf-8',
      t('backup.shareTitleCsv', { appName: getAppName(lang) }),
    );
    if (result === 'shared' || result === 'downloaded') {
      showToast(result === 'shared' ? t('backup.toastCsvShared') : t('backup.toastCsvExported'));
    }
  };

  // ====== 导入 ======
  const handleText = (text: string, origin: PendingOrigin, label: string) => {
    try {
      const parsed: ParsedBackup = parseBackup(text);
      setPending({
        state: parsed.state,
        origin,
        label,
        source: parsed.source,
        ...(parsed.exportedAt ? { exportedAt: parsed.exportedAt } : {}),
      });
      setMode('merge');
      setSheet('preview');
    } catch (e) {
      showToast(e instanceof Error ? e.message : t('backup.toastBadFormat'));
    }
  };

  const importFromFile = () => fileRef.current?.click();

  const importFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        showToast(t('backup.toastClipboardEmpty'));
        return;
      }
      handleText(text, 'clipboard', t('backup.sourceClipboard'));
    } catch {
      setPasteText('');
      setSheet('paste');
    }
  };

  const restoreAuto = () => {
    const backup = loadAutoBackup();
    if (!backup) {
      showToast(t('backup.toastNoAuto'));
      return;
    }
    setPending({
      state: backup.state,
      origin: 'auto',
      label: t('backup.autoLabel', { time: fmtIso(backup.savedAt, emptyTime) }),
      source: 'app',
    });
    setMode('merge');
    setSheet('preview');
  };

  const executeApplyPending = async () => {
    if (!pending) return;
    try {
      if (pending.origin === 'cloud' && pending.cloudResult) {
        // 云端恢复直接基于原生云端数据合并/覆盖，绝不绕道小程序迁移改写 UUID
        await applyCloudRestore(pending.cloudResult, mode);
        patchMeta({ lastImportAt: Date.now() });
        refreshMeta();
        const c = countsOf(pending.state);
        showToast(
          mode === 'replace'
            ? t('backup.toastCloudRestoredReplace', c)
            : t('backup.toastCloudRestoredMerge', c),
        );
      } else {
        saveAutoBackup(state);
        const result = importBackup(pending, state, mode);
        replaceState(result.state, mode === 'replace');
        patchMeta({ lastImportAt: Date.now() });
        refreshMeta();
        const { summary } = result;
        showToast(
          mode === 'replace'
            ? t('backup.toastImportedReplace', {
                habits: summary.habits,
                goals: summary.goals,
                countdowns: summary.countdowns,
                checkins: summary.checkinsAdded,
              })
            : t('backup.toastImportedMerge', {
                habits: summary.habits,
                goals: summary.goals,
                countdowns: summary.countdowns,
                checkins: summary.checkinsAdded,
              }),
        );
      }
      setSheet('none');
      setPending(null);
      setPasteText('');
    } catch (e) {
      showToast(e instanceof Error ? e.message : t('backup.toastImportFailed'));
    }
  };

  const applyPending = () => {
    if (!pending) return;
    if (mode === 'replace') {
      setConfirmReplaceOpen(true);
      return;
    }
    void executeApplyPending();
  };

  // ====== 云端 ======
  const uploadNow = async () => {
    if (!user) {
      showToast(t('backup.toastLoginCloud'));
      return;
    }
    if (busy) return;
    setBusy(true);
    setActionError(null);
    try {
      const res = await syncNow();
      patchMeta({ lastCloudAt: res.syncedAt });
      refreshMeta();
      if (res.schemaMissingTables.length > 0) {
        showToast(t('backup.toastPartialCloud'));
      } else {
        showToast(t('backup.toastFullCloud'));
      }
    } catch (e) {
      const ce = classifyCloudError(e);
      setActionError(ce);
      showToast(ce.message);
    } finally {
      setBusy(false);
    }
  };

  const restoreFromCloud = async () => {
    if (!user) {
      showToast(t('backup.toastLoginCloud'));
      return;
    }
    if (busy) return;
    setBusy(true);
    setActionError(null);
    try {
      const cloud = await pullFromCloud();
      const cloudState: AppState = {
        version: state.version,
        settings: cloud.settings ?? state.settings,
        habits: cloud.habits,
        checkins: cloud.checkins,
        activePomodoro: state.activePomodoro,
        pomodoroRecords: cloud.records,
        goals: cloud.schemaMissingTables.includes('user_goals') ? state.goals : cloud.goals,
        countdowns: cloud.schemaMissingTables.includes('user_countdowns') ? state.countdowns : cloud.countdowns,
        deletedHabitIds: cloud.deletedHabitIds,
        deletedCheckinIds: cloud.deletedCheckinIds,
        deletedGoalIds: cloud.deletedGoalIds,
        deletedCountdownIds: cloud.deletedCountdownIds,
      };
      setPending({
        state: cloudState,
        origin: 'cloud',
        label: t('backup.sourceCloudLabel', { time: fmtTime(effectiveCloudAt, emptyTime) }),
        source: 'app',
        cloudResult: cloud,
      });
      setMode('merge');
      setSheet('preview');
    } catch (e) {
      const ce = classifyCloudError(e);
      setActionError(ce);
      showToast(ce.message);
    } finally {
      setBusy(false);
    }
  };

  const runHealthCheck = async () => {
    if (checkingHealth) return;
    setCheckingHealth(true);
    try {
      const report = await checkCloudHealth();
      setHealth(report);
      if (report.error) {
        setActionError(report.error);
      } else {
        setActionError(null);
      }
    } finally {
      setCheckingHealth(false);
    }
  };

  const copyDiagnostics = async () => {
    const lines = [
      `time=${new Date().toISOString()}`,
      `platform=${Capacitor.getPlatform()}`,
      `loggedIn=${Boolean(user)}`,
      `syncStatus=${syncStatus}`,
      `localSummary=${summaryLine(state)}`,
      ...(health
        ? [
            `healthOk=${health.ok}`,
            `jwtBytes=${health.jwtBytes}`,
            `bloatedJwt=${health.hasBloatedJwtAvatar}`,
            `schemaReady=${health.schemaReady}`,
            `missingTables=${health.missingTables.join(',') || 'none'}`,
          ]
        : []),
      ...(activeError ? ['--- error ---', formatCloudDiagnostic(activeError)] : []),
      ...(lastSyncWarnings.length > 0 ? [`warnings=${lastSyncWarnings.join(' | ')}`] : []),
    ];
    await copyText(lines.join('\n'), t('backup.diagCopied'));
  };

  const sourceLabel = (origin: PendingOrigin, label: string) => {
    if (origin === 'file') return t('backup.sourceFile', { label });
    if (origin === 'clipboard') return t('backup.sourceClipboard');
    if (origin === 'paste') return t('backup.sourcePaste');
    return label;
  };

  const statusBadge = () => {
    if (!user) return { text: t('backup.badgeLoggedOut'), bg: 'var(--surface)', color: 'var(--muted)', border: 'var(--border)' };
    if (syncStatus === 'syncing' || busy) {
      return { text: t('backup.badgeSyncing'), bg: 'var(--accent-soft)', color: 'var(--accent)', border: 'var(--accent-border)' };
    }
    if (activeError) {
      return { text: t('backup.badgeError'), bg: 'rgba(239,68,68,.12)', color: '#ef4444', border: 'rgba(239,68,68,.35)' };
    }
    if (lastSyncWarnings.length > 0) {
      return { text: t('backup.badgeSchema'), bg: 'rgba(245,158,11,.14)', color: '#d97706', border: 'rgba(245,158,11,.35)' };
    }
    return { text: t('backup.badgeReady'), bg: 'var(--accent-soft)', color: 'var(--accent)', border: 'var(--accent-border)' };
  };

  const badge = statusBadge();

  const btnPrimary =
    'rounded-xl text-white text-sm font-semibold py-2.5 active:scale-[0.98] transition-transform disabled:opacity-50';
  const btnSoft =
    'rounded-xl text-sm font-semibold py-2.5 active:scale-[0.98] transition-transform disabled:opacity-50';

  return (
    <div className="ht-page">
      <div className="ht-wrap">
        <button
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold mb-3 active:scale-95 transition-transform"
          style={{
            background: 'var(--accent)',
            color: '#fff',
            boxShadow: '0 3px 10px rgba(99,102,241,.3)',
          }}
        >
          <span className="text-base leading-none">←</span>
          <span>{t('common.back')}</span>
        </button>

        <h1 className="ht-title">{t('backup.title')}</h1>
        <p className="text-xs mt-1 mb-4" style={{ color: 'var(--muted)' }}>
          {t('backup.subtitle')}
        </p>

        {/* 本机数据 */}
        <div className="ht-card p-4 mb-3">
          <div className="text-xs font-bold" style={{ color: 'var(--text)' }}>{t('backup.localData')}</div>
          <div className="text-[11px] mt-1" style={{ color: 'var(--text-2)' }}>{summaryLine(state)}</div>
          <div className="text-[11px] mt-0.5" style={{ color: 'var(--muted)' }}>
            {t('backup.autoBackupAt', { time: autoBackup ? fmtIso(autoBackup.savedAt, emptyTime) : emptyTime })}
          </div>
        </div>

        {/* 云端备份 */}
        <div className="ht-card p-4 mb-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold" style={{ color: 'var(--text)' }}>{t('backup.cloudTitle')}</span>
              <span
                className="text-[10px] px-1.5 py-0.5 rounded-full font-medium"
                style={{
                  background: badge.bg,
                  color: badge.color,
                  border: `1px solid ${badge.border}`,
                }}
              >
                {badge.text}
              </span>
            </div>
            {user && (
              <button
                type="button"
                onClick={runHealthCheck}
                disabled={checkingHealth}
                className="text-[11px] px-2 py-1 rounded-lg disabled:opacity-50"
                style={{ background: 'var(--surface)', color: 'var(--text-2)', border: '1px solid var(--border)' }}
              >
                {checkingHealth ? t('backup.checkingHealth') : t('backup.checkHealthBtn')}
              </button>
            )}
          </div>

          <p className="text-[11px] mt-2 leading-relaxed" style={{ color: 'var(--muted)' }}>
            {t('backup.cloudDesc')}
          </p>

          {!user && (
            <p className="text-[11px] mt-1" style={{ color: 'var(--orange)' }}>
              {t('backup.cloudLoggedOutHint')}
            </p>
          )}

          {/* 真实错误详情 + 一键复制诊断信息 */}
          {activeError && (
            <div
              className="mt-2.5 rounded-xl p-2.5 text-[11px] space-y-1.5"
              style={{ background: 'rgba(239,68,68,.08)', border: '1px solid rgba(239,68,68,.28)' }}
            >
              <div className="font-semibold text-red-600 dark:text-red-400">
                {t('backup.syncFailedTitle', { code: activeError.code, message: activeError.message })}
              </div>
              {activeError.detail && activeError.detail !== activeError.message && (
                <div className="text-[10px] break-all opacity-80" style={{ color: 'var(--text-2)' }}>
                  {t('backup.errorDetail', { detail: activeError.detail })}
                </div>
              )}
              <button
                type="button"
                onClick={copyDiagnostics}
                className="text-[10px] font-medium underline text-red-600 dark:text-red-400"
              >
                {t('backup.copyDiagnostics')}
              </button>
            </div>
          )}

          {/* 数据库迁移告警（如尚未执行 004_full_cloud_sync.sql） */}
          {lastSyncWarnings.length > 0 && (
            <div
              className="mt-2.5 rounded-xl p-2.5 text-[11px] space-y-1"
              style={{ background: 'rgba(245,158,11,.1)', border: '1px solid rgba(245,158,11,.35)' }}
            >
              {lastSyncWarnings.map((w) => (
                <div key={w} className="text-amber-700 dark:text-amber-300 leading-relaxed">
                  ⚠️ {w}
                </div>
              ))}
            </div>
          )}

          {/* 连接检测结果 */}
          {health && (
            <div
              className="mt-2.5 rounded-xl p-2.5 text-[11px] space-y-1"
              style={{ background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text-2)' }}
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold">
                  {health.ok ? t('backup.healthOk') : t('backup.healthFail')}
                </span>
                <button
                  type="button"
                  onClick={copyDiagnostics}
                  className="text-[10px] underline"
                  style={{ color: 'var(--accent)' }}
                >
                  {t('backup.copyDiagShort')}
                </button>
              </div>
              <div className="text-[10px]" style={{ color: 'var(--muted)' }}>
                {t('backup.healthToken', { bytes: health.jwtBytes })}
                {health.hasBloatedJwtAvatar ? t('backup.healthTokenBloated') : t('backup.healthTokenOk')}
                {' · '}
                {t('backup.healthTables')}
                {health.schemaReady
                  ? t('backup.healthTablesOk')
                  : t('backup.healthTablesMissing', { tables: health.missingTables.join(listSep) })}
              </div>
            </div>
          )}

          <div className="text-[11px] mt-2" style={{ color: 'var(--muted)' }}>
            {t('backup.lastCloudSync', { time: fmtTime(effectiveCloudAt, emptyTime) })}
          </div>
          <div className="grid grid-cols-2 gap-2 mt-2.5">
            <button
              onClick={uploadNow}
              disabled={!user || busy}
              className={btnPrimary}
              style={{ background: 'var(--accent)' }}
            >
              {busy ? t('backup.badgeSyncing') : t('backup.backupNow')}
            </button>
            <button
              onClick={restoreFromCloud}
              disabled={!user || busy}
              className={btnSoft}
              style={{ background: 'var(--accent-soft)', color: 'var(--accent)', border: '1px solid var(--accent-border)' }}
            >
              {t('backup.restoreCloud')}
            </button>
          </div>
          {!user && (
            <button
              onClick={() => navigate('/auth')}
              className="w-full mt-2 rounded-xl text-xs font-medium py-2"
              style={{ background: 'var(--surface)', color: 'var(--text-2)', border: '1px solid var(--border)' }}
            >
              {t('backup.goLogin')}
            </button>
          )}
        </div>

        {/* 导出 */}
        <div className="ht-card p-4 mb-3">
          <div className="text-sm font-bold" style={{ color: 'var(--text)' }}>{t('backup.exportTitle')}</div>
          <p className="text-[11px] mt-1.5 leading-relaxed" style={{ color: 'var(--muted)' }}>
            {t('backup.exportDesc')}
          </p>
          <div className="text-[11px] mt-2 space-y-1 leading-relaxed" style={{ color: 'var(--text-2)' }}>
            {isEn ? (
              <>
                <div>{t('backup.exportStep1En')}</div>
                <div>{t('backup.exportStep2En')}</div>
              </>
            ) : (
              <>
                <div>{t('backup.exportStep1Cn')}</div>
                <div>{t('backup.exportStep2Cn')}</div>
                <div>{t('backup.exportStep3Cn')}</div>
              </>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2 mt-2.5">
            <button onClick={exportBackupFile} className={btnPrimary} style={{ background: 'var(--accent)' }}>
              {t('backup.exportFileBtn')}
            </button>
            <button
              onClick={exportBackupText}
              className={btnSoft}
              style={{ background: 'var(--accent-soft)', color: 'var(--accent)', border: '1px solid var(--accent-border)' }}
            >
              {t('backup.copyJsonBtn')}
            </button>
          </div>
          <div className="text-[11px] mt-2" style={{ color: 'var(--muted)' }}>
            {t('backup.lastExport', { time: fmtTime(meta.lastExportAt, emptyTime) })}
          </div>
        </div>

        {/* 导入 */}
        <div className="ht-card p-4 mb-3">
          <div className="text-sm font-bold" style={{ color: 'var(--text)' }}>{t('backup.importTitle')}</div>
          <p className="text-[11px] mt-1.5 leading-relaxed" style={{ color: 'var(--muted)' }}>
            {t('backup.importDesc')}
          </p>
          <input
            ref={fileRef}
            type="file"
            accept=".json,.txt,application/json,text/plain"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                f.text()
                  .then((text) => handleText(text, 'file', f.name))
                  .catch(() => showToast(t('backup.toastReadFileFailed')));
              }
              e.currentTarget.value = '';
            }}
          />
          <div className="grid grid-cols-2 gap-2 mt-2.5">
            <button
              onClick={importFromFile}
              className={btnSoft}
              style={{ background: 'var(--accent-soft)', color: 'var(--accent)', border: '1px solid var(--accent-border)' }}
            >
              {t('backup.chooseFile')}
            </button>
            <button
              onClick={importFromClipboard}
              className={btnSoft}
              style={{ background: 'var(--surface)', color: 'var(--text-2)', border: '1px solid var(--border)' }}
            >
              {t('backup.fromClipboard')}
            </button>
          </div>
          <div className="flex items-center justify-between gap-2 mt-3 pt-2" style={{ borderTop: '1px solid var(--border)' }}>
            <div className="min-w-0">
              <div className="text-xs font-medium" style={{ color: 'var(--text)' }}>{t('backup.restoreAutoTitle')}</div>
              <div className="text-[10px] mt-0.5 truncate" style={{ color: 'var(--muted)' }}>
                {autoBackup
                  ? t('backup.restoreAutoSub', { time: fmtIso(autoBackup.savedAt, emptyTime) })
                  : t('backup.restoreAutoEmpty')}
              </div>
            </div>
            <button
              onClick={restoreAuto}
              disabled={!autoBackup}
              className="shrink-0 text-xs font-semibold px-2.5 py-1 rounded-lg disabled:opacity-40"
              style={{ color: 'var(--accent)', background: 'var(--accent-soft)', border: '1px solid var(--accent-border)' }}
            >
              {t('backup.restoreBtn')}
            </button>
          </div>
          <div className="text-[11px] mt-2" style={{ color: 'var(--muted)' }}>
            {t('backup.lastImport', { time: fmtTime(meta.lastImportAt, emptyTime) })}
          </div>
        </div>

        {/* CSV */}
        <div className="ht-card p-4 mb-3">
          <div className="text-sm font-bold" style={{ color: 'var(--text)' }}>{t('backup.csvTitle')}</div>
          <p className="text-[11px] mt-1.5 leading-relaxed" style={{ color: 'var(--muted)' }}>
            {t('backup.csvDesc')}
          </p>
          <button
            onClick={exportCsv}
            className={`${btnSoft} w-full mt-2.5`}
            style={{ background: 'var(--surface)', color: 'var(--text-2)', border: '1px solid var(--border)' }}
          >
            {t('backup.csvBtn')}
          </button>
        </div>

        {/* 详细说明 */}
        <div className="ht-card p-4 mb-4">
          <div className="text-sm font-bold mb-1" style={{ color: 'var(--text)' }}>{t('backup.faqTitle')}</div>
          {faqItems.map((item) => (
            <div key={item.title} className="py-2" style={{ borderTop: '1px solid var(--border)' }}>
              <div className="text-xs font-semibold" style={{ color: 'var(--text)' }}>{item.title}</div>
              <div className="text-[11px] mt-1 leading-relaxed" style={{ color: 'var(--muted)' }}>{item.body}</div>
            </div>
          ))}
        </div>

        <p className="text-[10px] text-center leading-relaxed" style={{ color: 'var(--muted-2)' }}>
          {t('backup.footerNote')}
        </p>
      </div>

      {/* 粘贴剪贴板不可用时的降级输入 */}
      {sheet === 'paste' && (
        <div
          className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/45 px-3 pb-3 sm:pb-0"
          onClick={() => setSheet('none')}
        >
          <div
            className="w-full sm:max-w-md max-h-[88vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl"
            style={{ background: 'var(--card)', border: '1px solid var(--border)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-lg font-bold" style={{ color: 'var(--text)' }}>{t('backup.pasteTitle')}</h3>
              <button onClick={() => setSheet('none')} className="text-xl leading-none" style={{ color: 'var(--muted)' }}>✕</button>
            </div>
            <p className="text-xs mb-3 leading-relaxed" style={{ color: 'var(--muted)' }}>
              {t('backup.pasteDesc')}
            </p>
            <textarea
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder={t('backup.pastePlaceholder')}
              className="w-full h-40 rounded-xl text-[11px] font-mono p-3 resize-none"
              style={{ background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text)' }}
            />
            <button
              onClick={() => {
                if (!pasteText.trim()) {
                  showToast(t('backup.pasteEmptyToast'));
                  return;
                }
                handleText(pasteText, 'paste', t('backup.sourcePaste'));
              }}
              className="w-full rounded-xl text-white text-sm font-semibold py-2.5 mt-3"
              style={{ background: 'var(--accent)' }}
            >
              {t('backup.parseImportBtn')}
            </button>
          </div>
        </div>
      )}

      {/* 导入预览 / 模式选择 */}
      {sheet === 'preview' && pending && pendingCounts && (
        <div
          className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/45 px-3 pb-3 sm:pb-0"
          onClick={() => setSheet('none')}
        >
          <div
            className="w-full sm:max-w-md max-h-[88vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl"
            style={{ background: 'var(--card)', border: '1px solid var(--border)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-1">
              <h3 className="text-lg font-bold" style={{ color: 'var(--text)' }}>
                {pending.origin === 'cloud' ? t('backup.previewCloudTitle') : t('backup.previewTitle')}
              </h3>
              <button onClick={() => setSheet('none')} className="text-xl leading-none" style={{ color: 'var(--muted)' }}>✕</button>
            </div>
            <p className="text-xs mb-3" style={{ color: 'var(--muted)' }}>
              {sourceLabel(pending.origin, pending.label)}
            </p>

            <div className="grid grid-cols-4 gap-2 mb-3">
              {[
                { n: pendingCounts.habits, label: t('nav.habits') },
                { n: pendingCounts.checkins, label: t('nav.checkin') },
                { n: pendingCounts.goals, label: t('nav.goals') },
                { n: pendingCounts.countdowns, label: t('nav.countdowns') },
              ].map((x) => (
                <div key={x.label} className="rounded-xl py-2 text-center" style={{ background: 'var(--surface)' }}>
                  <div className="text-base font-bold" style={{ color: 'var(--text)' }}>{x.n}</div>
                  <div className="text-[10px]" style={{ color: 'var(--muted)' }}>{x.label}</div>
                </div>
              ))}
            </div>

            <p className="text-[11px] leading-relaxed mb-3" style={{ color: 'var(--muted)' }}>
              {t('backup.originLabel', {
                origin: pending.origin === 'cloud'
                  ? t('backup.originCloud')
                  : pending.source === 'app'
                    ? t('backup.originApp')
                    : pending.source === 'weapp'
                      ? t('backup.originWeapp')
                      : t('backup.originUnknown'),
              })}
              {pending.exportedAt ? t('backup.exportedOn', { date: pending.exportedAt.slice(0, 10) }) : ''}
              <br />
              {t('backup.currentLocal', { summary: summaryLine(state) })}
              {pending.cloudResult && pending.cloudResult.schemaMissingTables.length > 0 && (
                <>
                  <br />
                  {t('backup.missingTablesNote', {
                    tables: pending.cloudResult.schemaMissingTables.join(listSep),
                  })}
                </>
              )}
            </p>

            <div className="space-y-2">
              <button
                onClick={() => setMode('merge')}
                className="w-full text-left rounded-xl p-3"
                style={{
                  background: mode === 'merge' ? 'var(--accent-soft)' : 'var(--surface)',
                  border: `1px solid ${mode === 'merge' ? 'var(--accent-border)' : 'var(--border)'}`,
                }}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold" style={{ color: mode === 'merge' ? 'var(--accent)' : 'var(--text)' }}>
                    {t('backup.modeMergeTitle')}
                  </span>
                  <span
                    className="w-4 h-4 rounded-full"
                    style={{
                      border: `2px solid ${mode === 'merge' ? 'var(--accent)' : 'var(--border-2)'}`,
                      background: mode === 'merge' ? 'var(--accent)' : 'transparent',
                      boxShadow: mode === 'merge' ? 'inset 0 0 0 2px var(--card)' : 'none',
                    }}
                  />
                </div>
                <div className="text-[11px] mt-1 leading-relaxed" style={{ color: 'var(--text-2)' }}>
                  {t('backup.modeMergeDesc')}
                </div>
              </button>

              <button
                onClick={() => setMode('replace')}
                className="w-full text-left rounded-xl p-3"
                style={{
                  background: mode === 'replace' ? 'var(--accent-soft)' : 'var(--surface)',
                  border: `1px solid ${mode === 'replace' ? 'var(--accent-border)' : 'var(--border)'}`,
                }}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold" style={{ color: mode === 'replace' ? 'var(--accent)' : 'var(--text)' }}>
                    {t('backup.modeReplaceTitle')}
                  </span>
                  <span
                    className="w-4 h-4 rounded-full"
                    style={{
                      border: `2px solid ${mode === 'replace' ? 'var(--accent)' : 'var(--border-2)'}`,
                      background: mode === 'replace' ? 'var(--accent)' : 'transparent',
                      boxShadow: mode === 'replace' ? 'inset 0 0 0 2px var(--card)' : 'none',
                    }}
                  />
                </div>
                <div className="text-[11px] mt-1 leading-relaxed" style={{ color: 'var(--muted)' }}>
                  {t('backup.modeReplaceDesc')}
                </div>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 mt-4">
              <button
                onClick={() => setSheet('none')}
                className="rounded-xl text-sm py-2.5"
                style={{ background: 'var(--surface)', color: 'var(--text-2)', border: '1px solid var(--border)' }}
              >
                {t('common.cancel')}
              </button>
              <button
                onClick={applyPending}
                className="rounded-xl text-white text-sm font-semibold py-2.5"
                style={{ background: 'var(--accent)' }}
              >
                {mode === 'merge' ? t('backup.confirmMergeBtn') : t('backup.confirmReplaceBtn')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 统一风格确认弹窗（替换原生 window.confirm） */}
      <ConfirmDialog
        open={confirmReplaceOpen}
        title={t('backup.confirmReplaceTitle')}
        message={t('backup.confirmReplaceMsg')}
        onConfirm={() => {
          setConfirmReplaceOpen(false);
          void executeApplyPending();
        }}
        onCancel={() => setConfirmReplaceOpen(false)}
      />
    </div>
  );
}
