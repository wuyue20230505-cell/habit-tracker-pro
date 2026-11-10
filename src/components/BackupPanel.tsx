import { useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import {
  importBackup,
  loadAutoBackup,
  parseBackup,
  saveAutoBackup,
  serializeBackup,
  type ImportResult,
  type ParsedBackup,
} from '../utils/migration';
import { showToast } from '../utils/toast';
import { today } from '../utils/date';
import { goalCurrentValue, goalMet, goalModeLabel, goalUnit } from '../utils/goals';

type Sheet = 'none' | 'export' | 'import' | 'mode';

function formatSavedAt(iso: string): string {
  if (!iso) return '未知时间';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export default function BackupPanel() {
  const { state, replaceState } = useApp();
  const [sheet, setSheet] = useState<Sheet>('none');
  const [exportText, setExportText] = useState('');
  const [importText, setImportText] = useState('');
  const [pending, setPending] = useState<ParsedBackup | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const openExport = () => {
    setExportText(serializeBackup(state, 'app'));
    setSheet('export');
  };

  const openImport = () => {
    setImportText('');
    setPending(null);
    setSheet('import');
  };

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast('已复制到剪贴板');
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
      showToast('已复制到剪贴板');
    } catch {
      showToast('复制失败，请长按文本框手动复制');
    }
  };

  const shareText = async (text: string) => {
    const nav = navigator as Navigator & {
      share?: (data: any) => Promise<void>;
      canShare?: (data: any) => boolean;
    };
    if (!nav.share) {
      showToast('当前环境不支持分享，请用复制');
      return;
    }
    try {
      // 优先分享 .json 文件：微信里能直接存成文件，数据量大也不会被截断
      const file = new File(
        [text],
        `habit-backup-${today()}.json`,
        { type: 'application/json' },
      );
      const fileData = { title: '打卡番茄钟备份', files: [file] };
      if (nav.canShare?.(fileData)) {
        await nav.share(fileData);
        return;
      }
      await nav.share({ title: '打卡番茄钟备份', text });
    } catch {
      /* 用户取消 */
    }
  };

  const download = () => {
    const blob = new Blob([exportText], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `habit-backup-${today()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const readFile = async (file: File) => {
    try {
      const text = await file.text();
      setImportText(text);
      showToast(`已读取 ${file.name}`);
    } catch {
      showToast('读取文件失败');
    }
  };

  const parseImport = () => {
    if (!importText.trim()) {
      showToast('请先粘贴备份内容或选择文件');
      return;
    }
    try {
      const parsed = parseBackup(importText);
      setPending(parsed);
      setSheet('mode');
    } catch (e: any) {
      showToast(e?.message || '备份格式不正确');
    }
  };

  const applyImport = (mode: 'merge' | 'replace') => {
    if (!pending) return;
    let result: ImportResult;
    try {
      // 导入前立刻留一份当前数据，避免误选覆盖后无法回头
      saveAutoBackup(state);
      result = importBackup(pending, state, mode);
      replaceState(result.state, mode === 'replace');
    } catch (e: any) {
      showToast(e?.message || '导入失败');
      return;
    }
    const { summary } = result;
    showToast(
      `${mode === 'replace' ? '已覆盖' : '已合并'}：习惯 ${summary.habits}、目标 ${summary.goals}、倒数日 ${summary.countdowns}、打卡 +${summary.checkinsAdded}`,
    );
    setSheet('none');
    setPending(null);
    setImportText('');
  };

  const restoreAuto = () => {
    const backup = loadAutoBackup();
    if (!backup) {
      showToast('还没有自动备份');
      return;
    }
    if (!window.confirm(`恢复 ${formatSavedAt(backup.savedAt)} 的自动备份？当前数据会先备份。`)) return;
    saveAutoBackup(state);
    replaceState(backup.state, false);
    showToast('已恢复自动备份');
  };

  // 导出 CSV（Excel 可直接打开；加 BOM 防中文乱码，格式与小程序一致）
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
        const d = key.slice(0, sep);
        const name = key.slice(sep + 2);
        rows.push(`${d},${name.replace(/,/g, '，')},${n}`);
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
    const fileName = `habit-export-${today()}.csv`;
    const nav = navigator as Navigator & {
      share?: (data: any) => Promise<void>;
      canShare?: (data: any) => boolean;
    };
    const shareData = { title: '打卡记录 CSV', files: [new File([csv], fileName, { type: 'text/csv;charset=utf-8' })] };
    if (nav.canShare?.(shareData)) {
      try {
        await nav.share!(shareData);
        return;
      } catch {
        /* 用户取消或分享失败 → 继续走下载 */
      }
    }
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('CSV 已导出');
  };

  return (
    <>
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h3 className="text-sm font-bold text-[var(--text)]">数据迁移与备份</h3>
            <p className="text-[11px] text-[var(--muted)] mt-0.5">App ⇄ 微信小程序，支持双向迁移</p>
          </div>
          <span className="text-lg">🔄</span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={openExport}
            className="rounded-xl bg-[var(--accent)] text-white text-sm font-semibold py-2.5 active:scale-[0.98] transition-transform"
          >
            导出备份
          </button>
          <button
            onClick={openImport}
            className="rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)] text-sm font-semibold py-2.5 active:scale-[0.98] transition-transform"
          >
            导入备份
          </button>
          <button
            onClick={restoreAuto}
            className="rounded-xl bg-[var(--surface)] text-[var(--text-2)] border border-[var(--border)] text-xs font-medium py-2"
          >
            恢复自动备份
          </button>
          <button
            onClick={exportCsv}
            className="rounded-xl bg-[var(--surface)] text-[var(--text-2)] border border-[var(--border)] text-xs font-medium py-2"
          >
            导出 CSV
          </button>
          <button
            onClick={() => showToast('小程序里点「统计 → 导出数据」生成备份，再回 App 导入')}
            className="col-span-2 rounded-xl bg-[var(--surface)] text-[var(--text-2)] border border-[var(--border)] text-xs font-medium py-2"
          >
            怎么从小程序迁？
          </button>
        </div>
      </div>

      {sheet !== 'none' && (
        <div
          className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/45 px-3 pb-3 sm:pb-0"
          onClick={() => setSheet('none')}
        >
          <div
            className="w-full sm:max-w-md max-h-[88vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[var(--card)] border border-[var(--border)] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {sheet === 'export' && (
              <>
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-lg font-bold text-[var(--text)]">导出备份</h3>
                  <button onClick={() => setSheet('none')} className="text-[var(--muted)] text-xl leading-none">✕</button>
                </div>
                <p className="text-xs text-[var(--muted)] mb-3 leading-relaxed">
                  把这段 JSON 发到微信（文件传输助手/自己），在小程序「统计 → 从聊天记录导入」即可。也可以直接复制后在 App 里粘贴。
                </p>
                <textarea
                  readOnly
                  value={exportText}
                  className="w-full h-48 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text-2)] text-[11px] font-mono p-3 resize-none"
                />
                <div className="grid grid-cols-2 gap-2 mt-3">
                  <button onClick={() => copyText(exportText)} className="rounded-xl bg-[var(--accent)] text-white text-sm font-semibold py-2.5">复制</button>
                  <button onClick={() => shareText(exportText)} className="rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)] text-sm font-semibold py-2.5">分享到微信</button>
                  <button onClick={download} className="col-span-2 rounded-xl bg-[var(--surface)] text-[var(--text-2)] border border-[var(--border)] text-xs py-2">下载 .json 文件</button>
                </div>
              </>
            )}

            {sheet === 'import' && (
              <>
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-lg font-bold text-[var(--text)]">导入备份</h3>
                  <button onClick={() => setSheet('none')} className="text-[var(--muted)] text-xl leading-none">✕</button>
                </div>
                <p className="text-xs text-[var(--muted)] mb-3 leading-relaxed">
                  从小程序导出后，把 .txt / .json 文件传到这里；也可以直接粘贴 JSON 文本。导入前会自动备份当前数据。
                </p>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".json,.txt,application/json,text/plain"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) readFile(f);
                    e.currentTarget.value = '';
                  }}
                />
                <button
                  onClick={() => fileRef.current?.click()}
                  className="w-full rounded-xl border border-dashed border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)] text-sm font-semibold py-3"
                >
                  选择备份文件
                </button>
                <textarea
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  placeholder="或在这里粘贴 JSON…"
                  className="w-full h-40 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] text-[11px] font-mono p-3 resize-none mt-3"
                />
                <button onClick={parseImport} className="w-full rounded-xl bg-[var(--accent)] text-white text-sm font-semibold py-2.5 mt-3">
                  解析并导入
                </button>
              </>
            )}

            {sheet === 'mode' && pending && (
              <>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-lg font-bold text-[var(--text)]">怎么导入？</h3>
                  <button onClick={() => setSheet('import')} className="text-[var(--muted)] text-xl leading-none">✕</button>
                </div>
                <p className="text-xs text-[var(--text-2)] mb-4 leading-relaxed">
                  备份里有习惯 {pending.state.habits.length} 个、目标 {pending.state.goals.length} 个、倒数日 {pending.state.countdowns.length} 个、打卡 {pending.state.checkins.length} 条。
                </p>
                <div className="space-y-2">
                  <button onClick={() => applyImport('merge')} className="w-full text-left rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] p-3">
                    <div className="text-sm font-bold text-[var(--accent)]">合并（推荐）</div>
                    <div className="text-[11px] text-[var(--text-2)] mt-0.5">保留 App 现有数据；同 ID 以备份为准，打卡按日期去重，不会翻倍。</div>
                  </button>
                  <button onClick={() => applyImport('replace')} className="w-full text-left rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
                    <div className="text-sm font-bold text-[var(--text)]">覆盖</div>
                    <div className="text-[11px] text-[var(--muted)] mt-0.5">用备份完全替换 App 当前数据；导入前会自动留一份快照。</div>
                  </button>
                  <button onClick={() => setSheet('import')} className="w-full rounded-xl py-2 text-xs text-[var(--muted)]">取消</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
