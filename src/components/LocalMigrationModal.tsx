import { useState } from 'react';
import { useApp } from '../context/AppContext';
import { useI18n } from '../i18n';

/**
 * 登录后检测到未登录时在 habit-local 建立的离线数据，弹窗引导一键合并上云或仅使用云端数据。
 * 彻底解决「先建习惯后登录，数据看起来全没了」的问题。
 */
export default function LocalMigrationModal() {
  const { pendingLocalMigration, resolveLocalMigration } = useApp();
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);

  if (!pendingLocalMigration) return null;

  const counts = {
    habits: pendingLocalMigration.habits.length,
    checkins: pendingLocalMigration.checkins.length,
    goals: pendingLocalMigration.goals.length,
    countdowns: pendingLocalMigration.countdowns.length,
    pomodoro: pendingLocalMigration.pomodoroRecords.length,
  };

  const handleAction = async (action: 'merge' | 'skip') => {
    if (busy) return;
    setBusy(true);
    try {
      await resolveLocalMigration(action);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="ht-overlay !items-center p-4 !z-[80]">
      <div className="ht-sheet !max-w-sm" onClick={(e) => e.stopPropagation()}>
        <div className="text-center mb-3">
          <span className="text-3xl">📦</span>
          <h2 className="text-lg font-bold text-[var(--text)] mt-1">{t('localMigration.title')}</h2>
          <p className="text-xs text-[var(--muted)] mt-1 leading-relaxed">
            {t('localMigration.desc')}
          </p>
        </div>

        <div className="grid grid-cols-4 gap-2 mb-4">
          {[
            { n: counts.habits, label: t('nav.habits') },
            { n: counts.checkins, label: t('nav.checkin') },
            { n: counts.goals, label: t('nav.goals') },
            { n: counts.countdowns, label: t('nav.countdowns') },
          ].map((x) => (
            <div key={x.label} className="rounded-xl py-2 text-center" style={{ background: 'var(--surface)' }}>
              <div className="text-base font-bold" style={{ color: 'var(--text)' }}>{x.n}</div>
              <div className="text-[10px]" style={{ color: 'var(--muted)' }}>{x.label}</div>
            </div>
          ))}
        </div>

        <div className="space-y-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => handleAction('merge')}
            className="w-full py-2.5 rounded-xl text-white text-sm font-semibold disabled:opacity-50"
            style={{ background: 'var(--accent)' }}
          >
            {busy ? t('localMigration.merging') : t('localMigration.mergeBtn')}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => handleAction('skip')}
            className="w-full py-2.5 rounded-xl text-sm disabled:opacity-50"
            style={{ background: 'var(--surface)', color: 'var(--text-2)', border: '1px solid var(--border)' }}
          >
            {t('localMigration.skipBtn')}
          </button>
        </div>
      </div>
    </div>
  );
}
