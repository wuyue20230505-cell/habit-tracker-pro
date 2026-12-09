import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { useI18n } from '../i18n';
import { today } from '../utils/date';
import { unlockAudio } from '../utils/audio';
import { showToast } from '../utils/toast';

type Mode = 'work' | 'stopwatch' | 'break';

export default function PomodoroPage() {
  const navigate = useNavigate();
  const { state, startPomodoro, startStopwatch } = useApp();
  const { t } = useI18n();
  const [mode, setMode] = useState<Mode>('work');
  const [workDuration, setWorkDuration] = useState(25);
  const [workDraft, setWorkDraft] = useState('25');
  const [breakDuration, setBreakDuration] = useState(5);
  const [breakDraft, setBreakDraft] = useState('5');
  const [stopwatchTitle, setStopwatchTitle] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  const activePomo = state.activePomodoro;

  const isPomoTicking = Boolean(activePomo && !activePomo.pausedAt);
  useEffect(() => {
    if (!isPomoTicking) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [isPomoTicking, activePomo?.phaseStartedAt]);

  const activeTimerText = useMemo(() => {
    if (!activePomo) return '';
    const refNow = activePomo.pausedAt ?? nowMs;
    const elapsed = Math.max(0, Math.floor((refNow - activePomo.phaseStartedAt) / 1000));
    if (activePomo.mode === 'stopwatch') {
      const h = Math.floor(elapsed / 3600);
      const m = Math.floor((elapsed % 3600) / 60);
      const s = elapsed % 60;
      return h > 0
        ? `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
        : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    }
    const dur = (activePomo.isBreak ? activePomo.breakMinutes : activePomo.workMinutes) * 60;
    const rem = Math.max(0, dur - elapsed);
    const m = Math.floor(rem / 60);
    const s = rem % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }, [activePomo, nowMs]);

  const todayStr = today();
  const todayRecords = useMemo(
    () => (state.pomodoroRecords || []).filter((r) => r.date === todayStr).slice().reverse(),
    [state.pomodoroRecords, todayStr],
  );
  const todayTotalMinutes = useMemo(
    () => todayRecords.reduce((sum, r) => sum + r.minutes, 0),
    [todayRecords],
  );

  const parseWork = () => {
    const n = Number(workDraft);
    return Number.isFinite(n) && n >= 1 ? Math.max(1, Math.min(120, Math.round(n))) : workDuration;
  };
  const parseBreak = () => {
    const n = Number(breakDraft);
    return Number.isFinite(n) && n >= 1 ? Math.max(1, Math.min(60, Math.round(n))) : breakDuration;
  };
  const commitWork = () => {
    const n = parseWork();
    setWorkDuration(n);
    setWorkDraft(String(n));
  };
  const commitBreak = () => {
    const n = parseBreak();
    setBreakDuration(n);
    setBreakDraft(String(n));
  };
  const stepWork = (delta: number) => {
    const n = Math.max(1, Math.min(120, parseWork() + delta));
    setWorkDuration(n);
    setWorkDraft(String(n));
  };
  const stepBreak = (delta: number) => {
    const n = Math.max(1, Math.min(60, parseBreak() + delta));
    setBreakDuration(n);
    setBreakDraft(String(n));
  };

  const handleStart = () => {
    unlockAudio();
    if (state.activePomodoro) {
      const existing = state.activePomodoro;
      const sameMode =
        existing.habitId === 'free-focus' &&
        ((mode === 'stopwatch' && existing.mode === 'stopwatch') ||
          (mode === 'break' && existing.mode !== 'stopwatch' && existing.isBreak) ||
          (mode === 'work' && existing.mode !== 'stopwatch' && !existing.isBreak));
      if (sameMode) {
        navigate('/pomodoro-timer');
      } else {
        showToast(t('pomo.toastBusy', { name: existing.habitName }));
      }
      return;
    }

    if (mode === 'stopwatch') {
      startStopwatch({ name: stopwatchTitle.trim() || t('pomo.defaultStopwatchName'), emoji: '⏱️' });
      navigate('/pomodoro-timer');
      return;
    }

    const w = parseWork();
    const b = parseBreak();
    setWorkDuration(w);
    setWorkDraft(String(w));
    setBreakDuration(b);
    setBreakDraft(String(b));
    startPomodoro(
      {
        id: 'free-focus',
        name: mode === 'break' ? t('pomo.defaultBreakName') : t('pomo.defaultWorkName'),
        emoji: mode === 'break' ? '☕' : '🍅',
        color: mode === 'break' ? '#10b981' : '#6366f1',
        frequency: { type: 'daily' },
        createdAt: new Date().toISOString(),
        archived: false,
        usePomodoro: true,
        pomodoroMinutes: w,
        breakMinutes: b,
      },
      today(),
      mode === 'break',
    );
    navigate('/pomodoro-timer');
  };

  const fmt = (minutes: number) => `${String(minutes).padStart(2, '0')}:00`;
  const isBreak = mode === 'break';
  const isStopwatch = mode === 'stopwatch';
  const ringStroke = isBreak ? '#10b981' : isStopwatch ? '#f59e0b' : 'var(--accent)';
  const ringTrack = isBreak ? 'var(--break-grad-2)' : 'var(--work-grad-2)';

  return (
    <div className="ht-page">
      <div className="ht-wrap">
        <div className="flex items-center justify-between mb-3 gap-2">
          <div className="min-w-0">
            <h1 className="ht-title">{t('pomo.title')}</h1>
            <p className="ht-sub mt-0.5">{t('pomo.subtitle')}</p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/settings')}
            className="ht-btn !px-2.5 !py-1.5 !text-[11px] shrink-0"
          >
            {state.settings?.keepScreenOn ? t('pomo.keepScreenBadge') : t('pomo.settingsBtn')}
          </button>
        </div>

        {activePomo && (
          <button
            type="button"
            onClick={() => navigate('/pomodoro-timer')}
            className="w-full ht-card p-3 mb-4 flex items-center justify-between gap-3 text-left"
            style={{ background: 'var(--accent-soft)', borderColor: 'var(--accent-border)' }}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="text-xl shrink-0">{activePomo.habitEmoji}</span>
              <div className="min-w-0">
                <div className="text-xs font-bold truncate" style={{ color: 'var(--text)' }}>
                  {activePomo.habitName}
                  {activePomo.pausedAt
                    ? t('pomo.statusPaused')
                    : activePomo.mode === 'stopwatch'
                      ? t('pomo.statusStopwatch')
                      : activePomo.isBreak
                        ? t('pomo.statusBreak')
                        : t('pomo.statusWork')}
                </div>
                <div className="text-[11px] tabular-nums" style={{ color: 'var(--accent)' }}>
                  {activeTimerText}
                </div>
              </div>
            </div>
            <span className="text-xs font-semibold shrink-0" style={{ color: 'var(--accent)' }}>
              {t('goalDetail.returnTimer')}
            </span>
          </button>
        )}

        <div className="ht-card p-1.5 grid grid-cols-3 gap-1.5 mb-5">
          <button
            type="button"
            onClick={() => setMode('work')}
            className={`py-2 rounded-xl text-xs font-semibold transition-all ${
              mode === 'work'
                ? 'bg-[var(--accent)] text-white shadow-sm'
                : 'text-[var(--text-2)] hover:bg-[var(--surface)]'
            }`}
          >
            {t('pomo.tabWork')}
          </button>
          <button
            type="button"
            onClick={() => setMode('stopwatch')}
            className={`py-2 rounded-xl text-xs font-semibold transition-all ${
              isStopwatch
                ? 'bg-amber-500 text-white shadow-sm'
                : 'text-[var(--text-2)] hover:bg-[var(--surface)]'
            }`}
          >
            {t('pomo.tabStopwatch')}
          </button>
          <button
            type="button"
            onClick={() => setMode('break')}
            className={`py-2 rounded-xl text-xs font-semibold transition-all ${
              isBreak
                ? 'bg-emerald-500 text-white shadow-sm'
                : 'text-[var(--text-2)] hover:bg-[var(--surface)]'
            }`}
          >
            {t('pomo.tabBreak')}
          </button>
        </div>

        <div className="ht-card py-8 px-4 flex flex-col items-center mb-4">
          <div className="relative w-52 h-52 mb-6">
            <svg className="w-full h-full -rotate-90" viewBox="0 0 200 200">
              <circle
                cx="100"
                cy="100"
                r="88"
                fill="none"
                stroke={ringTrack}
                strokeWidth="12"
              />
              <circle
                cx="100"
                cy="100"
                r="88"
                fill="none"
                stroke={ringStroke}
                strokeWidth="12"
                strokeLinecap="round"
                strokeDasharray={2 * Math.PI * 88}
                strokeDashoffset={isStopwatch ? 2 * Math.PI * 88 * 0.75 : 0}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center px-3 text-center">
              <span
                className="text-5xl font-mono font-bold tracking-tight"
                style={{ color: ringStroke }}
              >
                {isStopwatch ? '00:00' : fmt(isBreak ? breakDuration : workDuration)}
              </span>
              <span className="text-xs mt-1.5" style={{ color: 'var(--muted)' }}>
                {isStopwatch ? t('pomo.ringStopwatchHint') : isBreak ? t('pomo.ringBreakHint') : t('pomo.ringWorkHint')}
              </span>
            </div>
          </div>

          {isStopwatch && (
            <div className="w-full max-w-xs mb-4">
              <input
                type="text"
                value={stopwatchTitle}
                onChange={(e) => setStopwatchTitle(e.target.value)}
                placeholder={t('pomo.stopwatchPlaceholder')}
                maxLength={32}
                className="ht-input !text-center !py-2 !text-xs"
              />
            </div>
          )}

          <button
            type="button"
            onClick={handleStart}
            className={`px-10 py-3 rounded-2xl font-semibold text-white shadow-md transition-all ${
              isBreak
                ? 'bg-emerald-500 hover:bg-emerald-600'
                : isStopwatch
                  ? 'bg-amber-500 hover:bg-amber-600'
                  : 'bg-[var(--accent)] hover:opacity-95'
            }`}
          >
            {isStopwatch ? t('pomo.startStopwatch') : isBreak ? t('pomo.startBreak') : t('pomo.startWork')}
          </button>
        </div>

        {!isStopwatch && (
          <div className="ht-card p-4 mb-4">
            <h3 className="text-xs font-semibold mb-3" style={{ color: 'var(--text-2)' }}>{t('pomo.durationTitle')}</h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs mb-1.5 block" style={{ color: 'var(--muted)' }}>{t('pomo.workDuration')}</label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => stepWork(-5)}
                    className="w-8 h-8 rounded-lg border border-[var(--border-2)] bg-[var(--surface)] text-sm font-medium"
                  >
                    −
                  </button>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={workDraft}
                    onChange={(e) => {
                      const cleaned = e.target.value.replace(/[^\d]/g, '').slice(0, 3);
                      setWorkDraft(cleaned);
                      const n = Number(cleaned);
                      if (cleaned && Number.isFinite(n) && n >= 1 && n <= 120) {
                        setWorkDuration(Math.round(n));
                      }
                    }}
                    onBlur={commitWork}
                    className="ht-input !w-14 !text-center !py-1.5 !px-1"
                  />
                  <button
                    type="button"
                    onClick={() => stepWork(5)}
                    className="w-8 h-8 rounded-lg border border-[var(--border-2)] bg-[var(--surface)] text-sm font-medium"
                  >
                    +
                  </button>
                </div>
              </div>
              <div>
                <label className="text-xs mb-1.5 block" style={{ color: 'var(--muted)' }}>{t('pomo.breakDuration')}</label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => stepBreak(-1)}
                    className="w-8 h-8 rounded-lg border border-[var(--border-2)] bg-[var(--surface)] text-sm font-medium"
                  >
                    −
                  </button>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={breakDraft}
                    onChange={(e) => {
                      const cleaned = e.target.value.replace(/[^\d]/g, '').slice(0, 2);
                      setBreakDraft(cleaned);
                      const n = Number(cleaned);
                      if (cleaned && Number.isFinite(n) && n >= 1 && n <= 60) {
                        setBreakDuration(Math.round(n));
                      }
                    }}
                    onBlur={commitBreak}
                    className="ht-input !w-14 !text-center !py-1.5 !px-1"
                  />
                  <button
                    type="button"
                    onClick={() => stepBreak(1)}
                    className="w-8 h-8 rounded-lg border border-[var(--border-2)] bg-[var(--surface)] text-sm font-medium"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="ht-card p-4">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-xs font-semibold" style={{ color: 'var(--text-2)' }}>{t('pomo.todayRecordsTitle')}</h3>
            <span className="text-xs font-bold tabular-nums" style={{ color: 'var(--accent)' }}>
              {t('pomo.todayTotal', { minutes: todayTotalMinutes })}
            </span>
          </div>
          {todayRecords.length === 0 ? (
            <p className="text-[11px] py-2 text-center" style={{ color: 'var(--muted)' }}>
              {t('pomo.todayEmpty')}
            </p>
          ) : (
            <div className="space-y-1.5">
              {todayRecords.slice(0, 6).map((r) => {
                const habit = r.habitId ? state.habits.find((h) => h.id === r.habitId) : undefined;
                const goal = !habit && r.habitId ? state.goals.find((g) => g.id === r.habitId) : undefined;
                const label = r.note || habit?.name || goal?.name || (r.mode === 'stopwatch' ? t('pomo.defaultStopwatchName') : t('pomo.defaultWorkName'));
                return (
                  <div
                    key={r.id}
                    className="flex items-center justify-between text-xs px-2.5 py-2 rounded-lg"
                    style={{ background: 'var(--surface)' }}
                  >
                    <span className="truncate" style={{ color: 'var(--text)' }}>
                      {r.mode === 'stopwatch' ? '⏱️' : '🍅'} {label}
                    </span>
                    <span className="font-semibold tabular-nums shrink-0 ml-2" style={{ color: 'var(--text-2)' }}>
                      {t('pomo.recordMins', { minutes: r.minutes })}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
