// 数据备份与迁移（与小程序 pages/backup 对齐）
//
// 结构：本机数据 → 云端备份 → 导出 → 导入 → CSV → 详细说明。
// App 的「云端」是登录后的 Supabase 自动同步，这里提供手动备份 / 从云端恢复入口。

import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import {
  importBackup,
  loadAutoBackup,
  parseBackup,
  saveAutoBackup,
  serializeBackup,
  type ParsedBackup,
} from '../utils/migration';
import { pullAll, pushAll } from '../utils/cloudSync';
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

function fmtTime(ts?: number): string {
  if (!ts || ts <= 0) return '还没有';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '还没有';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fmtIso(iso?: string): string {
  if (!iso) return '还没有';
  const ts = Date.parse(iso);
  return Number.isNaN(ts) ? iso : fmtTime(ts);
}

function countsOf(state: AppState) {
  return {
    habits: state.habits.length,
    checkins: state.checkins.length,
    goals: state.goals.length,
    countdowns: state.countdowns.length,
  };
}

function summaryLine(state: AppState): string {
  const c = countsOf(state);
  return `习惯 ${c.habits} · 打卡 ${c.checkins} · 目标 ${c.goals} · 倒数日 ${c.countdowns}`;
}

const FAQ = [
  {
    title: '数据到底存在哪里？',
    body:
      '默认只存在这台设备的浏览器/App 本地。换设备、清理缓存或卸载 App，数据都可能丢失。' +
      '「自动备份」也只是同一台设备上的第二份副本，不能跨设备。',
  },
  {
    title: '换手机怎么把数据找回来？',
    body:
      '两种方式：① 旧手机「导出备份」→ 发到文件传输助手 / 自己 → 新手机打开本页「选择文件」导入；' +
      '② 登录同一个账号 → 在本页「从云端恢复」。',
  },
  {
    title: '合并和覆盖有什么区别？',
    body:
      '合并：保留本机现有数据；同一个习惯/目标/倒数日以备份为准；打卡按「习惯 + 日期」取并集，不会翻倍。' +
      '覆盖：用备份完全替换本机数据，适合恢复旧手机的快照。导入前会自动留一份当前数据。',
  },
  {
    title: '小程序和 App 能互相导入吗？',
    body:
      '可以。导出的 .json 同时兼容 App 和小程序。把文件发到文件传输助手后，在另一端的「数据备份与迁移」里导入即可。',
  },
  {
    title: '备份文件安全吗？',
    body:
      '备份里只有习惯、打卡、目标、倒数日等数据，不含手机号、昵称、位置等个人信息。' +
      '云端数据只有登录本人能读取，可随时在账号设置里删除。',
  },
  {
    title: 'CSV 能用来恢复吗？',
    body:
      '不能。CSV 只包含打卡次数和目标的汇总，方便用 Excel 自己分析；恢复数据请用 .json 备份。',
  },
];

export default function BackupPage() {
  const { state, replaceState } = useApp();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [sheet, setSheet] = useState<Sheet>('none');
  const [pending, setPending] = useState<PendingBackup | null>(null);
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [pasteText, setPasteText] = useState('');
  const [meta, setMeta] = useState<BackupMeta>(() => loadMeta());
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const autoBackup = loadAutoBackup();

  const refreshMeta = () => setMeta(loadMeta());
  const pendingCounts = pending ? countsOf(pending.state) : null;

  // ====== 导出 ======
  const shareOrDownload = async (text: string, fileName: string, mime: string, title: string) => {
    const nav = navigator as Navigator & {
      share?: (data: any) => Promise<void>;
      canShare?: (data: any) => boolean;
    };
    if (nav.share) {
      const file = new File([text], fileName, { type: mime });
      const data = { title, files: [file] };
      if (!nav.canShare || nav.canShare(data)) {
        try {
          await nav.share(data);
          showToast('已打开分享');
          return;
        } catch {
          /* 用户取消或分享失败 → 继续走下载 */
        }
      }
    }
    const blob = new Blob([text], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const exportBackupFile = async () => {
    const json = serializeBackup(state);
    patchMeta({ lastExportAt: Date.now() });
    refreshMeta();
    await shareOrDownload(
      json,
      `habit-backup-${today()}.json`,
      'application/json',
      '打卡番茄钟备份',
    );
  };

  const copyText = async (text: string, tip = '已复制到剪贴板') => {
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
      showToast('复制失败，请长按文本框手动复制');
    }
  };

  const exportBackupText = async () => {
    const json = serializeBackup(state);
    patchMeta({ lastExportAt: Date.now() });
    refreshMeta();
    await copyText(json, '备份内容已复制');
  };

  const exportCsv = async () => {
    const rows: string[] = ['日期,习惯,次数'];
    const counts = new Map<string, number>();
    const habitNames = new Map(state.habits.map((h) => [h.id, h.name]));
    state.checkins.forEach((c) => {
      const key = `${c.date}__${habitNames.get(c.habitId) || c.habitId}`;
      counts.set(key, (counts.get(key) || 0) + 1);
    });
    [...counts.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .forEach(([key, n]) => {
        const sep = key.indexOf('__');
        rows.push(`${key.slice(0, sep)},${key.slice(sep + 2).replace(/,/g, '，')},${n}`);
      });

    rows.push('');
    rows.push('目标,类型,状态,当前,目标值,单位,开始,结束');
    state.goals.forEach((g) => {
      rows.push([
        g.name.replace(/,/g, '，'),
        goalModeLabel(g),
        g.status === 'completed' ? (goalMet(g) ? '已达成' : '未达标') : g.status === 'active' ? '进行中' : '已放弃',
        goalCurrentValue(g),
        g.targetValue,
        goalUnit(g),
        g.startDate,
        g.endDate || '',
      ].join(','));
    });

    const csv = '﻿' + rows.join('\n');
    await shareOrDownload(
      csv,
      `habit-export-${today()}.csv`,
      'text/csv;charset=utf-8',
      '打卡记录 CSV',
    );
    showToast('CSV 已导出');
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
    } catch (e: any) {
      showToast(e?.message || '备份格式不正确');
    }
  };

  const importFromFile = () => fileRef.current?.click();

  const importFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        showToast('剪贴板没有内容');
        return;
      }
      handleText(text, 'clipboard', '剪贴板');
    } catch {
      setPasteText('');
      setSheet('paste');
    }
  };

  const restoreAuto = () => {
    const backup = loadAutoBackup();
    if (!backup) {
      showToast('还没有自动备份');
      return;
    }
    setPending({
      state: backup.state,
      origin: 'auto',
      label: `自动备份 ${fmtIso(backup.savedAt)}`,
      source: 'app',
    });
    setMode('merge');
    setSheet('preview');
  };

  const applyPending = () => {
    if (!pending) return;
    const run = () => {
      try {
        // 导入前立刻留一份当前数据，误选覆盖也能回来
        saveAutoBackup(state);
        const result = importBackup(pending, state, mode);
        replaceState(result.state, mode === 'replace');
        patchMeta({ lastImportAt: Date.now() });
        refreshMeta();
        const { summary } = result;
        showToast(
          `${mode === 'replace' ? '已覆盖' : '已合并'}：习惯 ${summary.habits}、目标 ${summary.goals}、倒数日 ${summary.countdowns}、打卡 +${summary.checkinsAdded}`,
        );
        setSheet('none');
        setPending(null);
        setPasteText('');
      } catch (e: any) {
        showToast(e?.message || '导入失败');
      }
    };

    if (mode === 'replace') {
      if (!window.confirm('将用这份备份完全替换当前数据。导入前会自动保留一份当前数据的快照。')) return;
    }
    run();
  };

  // ====== 云端 ======
  const uploadNow = async () => {
    if (!user) {
      showToast('请先登录再使用云端备份');
      return;
    }
    if (busy) return;
    setBusy(true);
    try {
      await pushAll(
        state.habits,
        state.checkins,
        state.pomodoroRecords || [],
        state.deletedHabitIds || [],
        state.deletedCheckinIds || [],
      );
      patchMeta({ lastCloudAt: Date.now() });
      refreshMeta();
      showToast('已备份到云端');
    } catch {
      showToast('云端备份失败，请检查网络');
    } finally {
      setBusy(false);
    }
  };

  const restoreFromCloud = async () => {
    if (!user) {
      showToast('请先登录再使用云端备份');
      return;
    }
    if (busy) return;
    setBusy(true);
    try {
      const cloud = await pullAll();
      // 云端目前只同步习惯 / 打卡 / 番茄钟；目标、倒数日和设置沿用本机
      const cloudState: AppState = {
        version: state.version,
        settings: state.settings,
        habits: cloud.habits,
        checkins: cloud.checkins,
        activePomodoro: state.activePomodoro,
        pomodoroRecords: cloud.records,
        goals: state.goals,
        countdowns: state.countdowns,
        deletedHabitIds: cloud.deletedHabitIds,
        deletedCheckinIds: cloud.deletedCheckinIds,
      };
      setPending({
        state: cloudState,
        origin: 'cloud',
        label: `云端备份 ${fmtTime(meta.lastCloudAt)}`,
        source: 'app',
      });
      setMode('merge');
      setSheet('preview');
    } catch {
      showToast('读取云端备份失败，请检查网络');
    } finally {
      setBusy(false);
    }
  };

  const sourceLabel = (origin: PendingOrigin, label: string) => {
    if (origin === 'file') return `文件 · ${label}`;
    if (origin === 'clipboard') return '剪贴板';
    if (origin === 'paste') return '粘贴文本';
    return label;
  };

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
          <span>返回</span>
        </button>

        <h1 className="ht-title">数据备份与迁移</h1>
        <p className="text-xs mt-1 mb-4" style={{ color: 'var(--muted)' }}>
          换手机、清理缓存前，先把数据留一份。
        </p>

        {/* 本机数据 */}
        <div className="ht-card p-4 mb-3">
          <div className="text-xs font-bold" style={{ color: 'var(--text)' }}>本机数据</div>
          <div className="text-[11px] mt-1" style={{ color: 'var(--text-2)' }}>{summaryLine(state)}</div>
          <div className="text-[11px] mt-0.5" style={{ color: 'var(--muted)' }}>
            自动备份：{autoBackup ? fmtIso(autoBackup.savedAt) : '还没有'}
          </div>
        </div>

        {/* 云端备份 */}
        <div className="ht-card p-4 mb-3">
          <div className="flex items-center gap-2">
            <span className="text-sm font-bold" style={{ color: 'var(--text)' }}>☁️ 云端备份</span>
            <span
              className="text-[10px] px-1.5 py-0.5 rounded-full font-medium"
              style={{
                background: user ? 'var(--accent-soft)' : 'var(--surface)',
                color: user ? 'var(--accent)' : 'var(--muted)',
                border: `1px solid ${user ? 'var(--accent-border)' : 'var(--border)'}`,
              }}
            >
              {user ? '已开启' : '未登录'}
            </span>
          </div>
          <p className="text-[11px] mt-2 leading-relaxed" style={{ color: 'var(--muted)' }}>
            登录后，每次改动会在几秒后自动同步到云端。只有你本人能读取，换手机登录同一账号即可恢复。
          </p>
          {!user && (
            <p className="text-[11px] mt-1" style={{ color: 'var(--orange)' }}>
              当前未登录，云端备份不可用，可先使用「导出备份」。
            </p>
          )}
          <div className="text-[11px] mt-2" style={{ color: 'var(--muted)' }}>
            上次手动云端备份：{fmtTime(meta.lastCloudAt)}
          </div>
          <div className="grid grid-cols-2 gap-2 mt-2.5">
            <button
              onClick={uploadNow}
              disabled={!user || busy}
              className={btnPrimary}
              style={{ background: 'var(--accent)' }}
            >
              立即备份
            </button>
            <button
              onClick={restoreFromCloud}
              disabled={!user || busy}
              className={btnSoft}
              style={{ background: 'var(--accent-soft)', color: 'var(--accent)', border: '1px solid var(--accent-border)' }}
            >
              从云端恢复
            </button>
          </div>
          {!user && (
            <button
              onClick={() => navigate('/auth')}
              className="w-full mt-2 rounded-xl text-xs font-medium py-2"
              style={{ background: 'var(--surface)', color: 'var(--text-2)', border: '1px solid var(--border)' }}
            >
              去登录
            </button>
          )}
        </div>

        {/* 导出 */}
        <div className="ht-card p-4 mb-3">
          <div className="text-sm font-bold" style={{ color: 'var(--text)' }}>📤 导出备份</div>
          <p className="text-[11px] mt-1.5 leading-relaxed" style={{ color: 'var(--muted)' }}>
            生成一个 .json 文件，包含全部习惯、打卡、目标、倒数日和番茄钟记录。建议每周或每次大量记录后导出一次。
          </p>
          <div className="text-[11px] mt-2 space-y-1 leading-relaxed" style={{ color: 'var(--text-2)' }}>
            <div>1. 点「导出并分享文件」，在微信里发给「文件传输助手」或自己</div>
            <div>2. 换手机后，在新设备打开本页，用「选择文件」导入</div>
            <div>3. 文件也可以发给小程序导入，两边格式通用</div>
          </div>
          <div className="grid grid-cols-2 gap-2 mt-2.5">
            <button onClick={exportBackupFile} className={btnPrimary} style={{ background: 'var(--accent)' }}>
              导出并分享文件
            </button>
            <button
              onClick={exportBackupText}
              className={btnSoft}
              style={{ background: 'var(--accent-soft)', color: 'var(--accent)', border: '1px solid var(--accent-border)' }}
            >
              复制备份文本
            </button>
          </div>
          <div className="text-[11px] mt-2" style={{ color: 'var(--muted)' }}>
            上次导出：{fmtTime(meta.lastExportAt)}
          </div>
        </div>

        {/* 导入 */}
        <div className="ht-card p-4 mb-3">
          <div className="text-sm font-bold" style={{ color: 'var(--text)' }}>📥 导入备份</div>
          <p className="text-[11px] mt-1.5 leading-relaxed" style={{ color: 'var(--muted)' }}>
            从文件或剪贴板读取备份，先预览再确认。不会直接覆盖：你需要选择「合并」或「覆盖」。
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
                  .catch(() => showToast('读取文件失败'));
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
              选择文件
            </button>
            <button
              onClick={importFromClipboard}
              className={btnSoft}
              style={{ background: 'var(--surface)', color: 'var(--text-2)', border: '1px solid var(--border)' }}
            >
              从剪贴板导入
            </button>
          </div>
          <div className="flex items-center justify-between gap-2 mt-3 pt-2" style={{ borderTop: '1px solid var(--border)' }}>
            <div className="min-w-0">
              <div className="text-xs font-medium" style={{ color: 'var(--text)' }}>恢复自动备份</div>
              <div className="text-[10px] mt-0.5 truncate" style={{ color: 'var(--muted)' }}>
                {autoBackup ? `本机快照 ${fmtIso(autoBackup.savedAt)}` : '本机还没有自动备份'}
              </div>
            </div>
            <button
              onClick={restoreAuto}
              disabled={!autoBackup}
              className="shrink-0 text-xs font-semibold px-2.5 py-1 rounded-lg disabled:opacity-40"
              style={{ color: 'var(--accent)', background: 'var(--accent-soft)', border: '1px solid var(--accent-border)' }}
            >
              恢复
            </button>
          </div>
          <div className="text-[11px] mt-2" style={{ color: 'var(--muted)' }}>
            上次导入：{fmtTime(meta.lastImportAt)}
          </div>
        </div>

        {/* CSV */}
        <div className="ht-card p-4 mb-3">
          <div className="text-sm font-bold" style={{ color: 'var(--text)' }}>📄 导出 CSV</div>
          <p className="text-[11px] mt-1.5 leading-relaxed" style={{ color: 'var(--muted)' }}>
            把打卡记录和目标汇总导出成表格，Excel / WPS 可直接打开。CSV 只用于查看分析，不能用来恢复数据。
          </p>
          <button
            onClick={exportCsv}
            className={`${btnSoft} w-full mt-2.5`}
            style={{ background: 'var(--surface)', color: 'var(--text-2)', border: '1px solid var(--border)' }}
          >
            导出 CSV
          </button>
        </div>

        {/* 详细说明 */}
        <div className="ht-card p-4 mb-4">
          <div className="text-sm font-bold mb-1" style={{ color: 'var(--text)' }}>❓ 详细说明</div>
          {FAQ.map((item) => (
            <div key={item.title} className="py-2" style={{ borderTop: '1px solid var(--border)' }}>
              <div className="text-xs font-semibold" style={{ color: 'var(--text)' }}>{item.title}</div>
              <div className="text-[11px] mt-1 leading-relaxed" style={{ color: 'var(--muted)' }}>{item.body}</div>
            </div>
          ))}
        </div>

        <p className="text-[10px] text-center leading-relaxed" style={{ color: 'var(--muted-2)' }}>
          备份文件请妥善保管。云端数据随账号保存，可在账号设置中删除。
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
              <h3 className="text-lg font-bold" style={{ color: 'var(--text)' }}>粘贴备份内容</h3>
              <button onClick={() => setSheet('none')} className="text-xl leading-none" style={{ color: 'var(--muted)' }}>✕</button>
            </div>
            <p className="text-xs mb-3 leading-relaxed" style={{ color: 'var(--muted)' }}>
              浏览器不允许读取剪贴板时，可手动把备份 JSON 粘贴到这里。
            </p>
            <textarea
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder="在这里粘贴 JSON…"
              className="w-full h-40 rounded-xl text-[11px] font-mono p-3 resize-none"
              style={{ background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text)' }}
            />
            <button
              onClick={() => {
                if (!pasteText.trim()) {
                  showToast('请先粘贴备份内容');
                  return;
                }
                handleText(pasteText, 'paste', '粘贴文本');
              }}
              className="w-full rounded-xl text-white text-sm font-semibold py-2.5 mt-3"
              style={{ background: 'var(--accent)' }}
            >
              解析并导入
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
              <h3 className="text-lg font-bold" style={{ color: 'var(--text)' }}>导入预览</h3>
              <button onClick={() => setSheet('none')} className="text-xl leading-none" style={{ color: 'var(--muted)' }}>✕</button>
            </div>
            <p className="text-xs mb-3" style={{ color: 'var(--muted)' }}>
              {sourceLabel(pending.origin, pending.label)}
            </p>

            <div className="grid grid-cols-4 gap-2 mb-3">
              {[
                { n: pendingCounts.habits, label: '习惯' },
                { n: pendingCounts.checkins, label: '打卡' },
                { n: pendingCounts.goals, label: '目标' },
                { n: pendingCounts.countdowns, label: '倒数日' },
              ].map((x) => (
                <div key={x.label} className="rounded-xl py-2 text-center" style={{ background: 'var(--surface)' }}>
                  <div className="text-base font-bold" style={{ color: 'var(--text)' }}>{x.n}</div>
                  <div className="text-[10px]" style={{ color: 'var(--muted)' }}>{x.label}</div>
                </div>
              ))}
            </div>

            <p className="text-[11px] leading-relaxed mb-3" style={{ color: 'var(--muted)' }}>
              来源：{pending.source === 'app' ? 'App' : pending.source === 'weapp' ? '小程序' : '未知'}
              {pending.exportedAt ? ` · 导出于 ${pending.exportedAt.slice(0, 10)}` : ''}
              <br />
              当前本机：{summaryLine(state)}
              {pending.origin === 'cloud' && (
                <>
                  <br />
                  云端只同步习惯、打卡和番茄钟，目标与倒数日保留本机。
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
                    合并导入（推荐）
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
                  保留本机数据；同一个习惯/目标/倒数日以备份为准；打卡按「习惯 + 日期」去重，不会翻倍。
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
                    覆盖导入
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
                  用备份完全替换本机数据，适合恢复旧手机快照。确认前会自动保留一份当前数据的快照。
                </div>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 mt-4">
              <button
                onClick={() => setSheet('none')}
                className="rounded-xl text-sm py-2.5"
                style={{ background: 'var(--surface)', color: 'var(--text-2)', border: '1px solid var(--border)' }}
              >
                取消
              </button>
              <button
                onClick={applyPending}
                className="rounded-xl text-white text-sm font-semibold py-2.5"
                style={{ background: 'var(--accent)' }}
              >
                {mode === 'merge' ? '确认合并' : '确认覆盖'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
