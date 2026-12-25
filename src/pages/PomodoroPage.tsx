import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { useI18n } from '../i18n';
import { today } from '../utils/date';
import { unlockAudio } from '../utils/audio';
import { showToast } from '../utils/toast';
import { HabitIcon, UiIcon } from '../components/AppIcon';

type Mode = 'work' | 'stopwatch' | 'break';

// 24 刻度博朗/Linear 风格精密表盘刻度坐标
const DIAL_TICKS = Array.from({ length: 24 }, (_, i) => {
  const angle = (i * 15 - 90) * (Math.PI / 180);
  const isMajor = i % 6 === 0;
  const rOuter = 96;
  const rInner = isMajor ? 89 : 92;
  return {
    i,
    isMajor,
    x1: 100 + rInner * Math.cos(angle),
    y1: 100 + rInner * Math.sin(angle),
    x2: 100 + rOuter * Math.cos(angle),
    y2: 100 + rOuter * Math.sin(angle),
  };
});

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
        color: mode === 'break' ? '#10b981' : '#ff4f1f',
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
  const modeAccent = isBreak ? 'var(--green)' : isStopwatch ? 'var(--orange)' : 'var(--accent)';
  const modeFg = isBreak || isStopwatch ? '#ffffff' : 'var(--accent-fg)';
  const ringR = 80;
  const ringCircumference = 2 * Math.PI * ringR;

  return (
    <div className="ht-page">
      <div className="ht-wrap">
        <div className="flex items-center justify-between mb-3.5 gap-2">
          <div className="min-w-0">
            <h1 className="ht-title">{t('pomo.title')}</h1>
            <p className="ht-sub mt-0.5">{t('pomo.subtitle')}</p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/settings')}
            className="ht-btn !px-2.5 !py-1.5 !text-[11px] shrink-0 inline-flex items-center gap-1"
          >
            <UiIcon name="settings" size={13} />
            <span>{state.settings?.keepScreenOn ? t('pomo.keepScreenBadge') : t('pomo.settingsBtn')}</span>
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
              <span
                className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                <HabitIcon emoji={activePomo.habitEmoji} size={18} />
              </span>
              <div className="min-w-0">
                <div className="text-xs font-semibold truncate" style={{ color: 'var(--text)' }}>
                  {activePomo.habitName}
                  {activePomo.pausedAt
                    ? t('pomo.statusPaused')
                    : activePomo.mode === 'stopwatch'
                      ? t('pomo.statusStopwatch')
                      : activePomo.isBreak
                        ? t('pomo.statusBreak')
                        : t('pomo.statusWork')}
                </div>
                <div className="text-xs font-semibold ht-num mt-0.5" style={{ color: 'var(--accent)' }}>
                  {activeTimerText}
                </div>
              </div>
            </div>
            <span className="text-xs font-semibold shrink-0 inline-flex items-center gap-0.5" style={{ color: 'var(--accent)' }}>
              {t('goalDetail.returnTimer')}
              <UiIcon name="chevron-right" size={14} />
            </span>
          </button>
        )}

        {/* 三模式分段控制器 */}
        <div className="ht-card p-1.5 grid grid-cols-3 gap-1.5 mb-4">
          {([
            { id: 'work', label: t('pomo.tabWork'), color: 'var(--accent)', fg: 'var(--accent-fg)' },
            { id: 'stopwatch', label: t('pomo.tabStopwatch'), color: 'var(--orange)', fg: '#ffffff' },
            { id: 'break', label: t('pomo.tabBreak'), color: 'var(--green)', fg: '#ffffff' },
          ] as const).map((tab) => {
            const active = mode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMode(tab.id)}
                className="py-2 rounded-xl text-xs font-semibold transition-all"
                style={
                  active
                    ? { background: tab.color, color: tab.fg }
                    : { color: 'var(--text-2)', background: 'transparent' }
                }
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* 精密 24 刻度表盘主卡片 */}
        <div className="ht-card py-7 px-4 flex flex-col items-center mb-4">
          <div className="relative w-56 h-56 mb-6">
            <svg className="w-full h-full" viewBox="0 0 200 200">
              {/* 外圈 24 刻度精密表圈 */}
              {DIAL_TICKS.map((tick) => (
                <line
                  key={tick.i}
                  x1={tick.x1}
                  y1={tick.y1}
                  x2={tick.x2}
                  y2={tick.y2}
                  stroke={tick.isMajor ? 'var(--border-2)' : 'var(--border)'}
                  strokeWidth={tick.isMajor ? 1.8 : 1.2}
                  strokeLinecap="round"
                />
              ))}
              {/* 轨道底环 */}
              <circle
                cx="100"
                cy="100"
                r={ringR}
                fill="none"
                stroke="var(--surface-2)"
                strokeWidth="7"
              />
              {/* 激活弧线 */}
              <circle
                cx="100"
                cy="100"
                r={ringR}
                fill="none"
                stroke={modeAccent}
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={isStopwatch ? ringCircumference * 0.72 : 0}
                transform="rotate(-90 100 100)"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center px-4 text-center">
              <span
                className="text-[44px] font-bold tracking-tight ht-num leading-none"
                style={{ color: 'var(--text)' }}
              >
                {isStopwatch ? '00:00' : fmt(isBreak ? breakDuration : workDuration)}
              </span>
              <span
                className="text-[11px] font-medium mt-2 px-2.5 py-0.5 rounded-full"
                style={{
                  background: 'var(--surface)',
                  color: modeAccent,
                  border: '1px solid var(--border)',
                }}
              >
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
            className="px-10 py-3 rounded-xl font-semibold text-sm transition-all inline-flex items-center gap-2"
            style={{ background: modeAccent, color: modeFg }}
          >
            <UiIcon name={isStopwatch ? 'stopwatch' : 'focus'} size={16} />
            <span>{isStopwatch ? t('pomo.startStopwatch') : isBreak ? t('pomo.startBreak') : t('pomo.startWork')}</span>
          </button>
        </div>

        {!isStopwatch && (
          <div className="ht-card p-4 mb-4">
            <h3 className="text-xs font-semibold mb-3" style={{ color: 'var(--text-2)' }}>{t('pomo.durationTitle')}</h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] mb-1.5 block" style={{ color: 'var(--muted)' }}>{t('pomo.workDuration')}</label>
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
                    className="ht-input !w-14 !text-center !py-1.5 !px-1 ht-num"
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
                <label className="text-[11px] mb-1.5 block" style={{ color: 'var(--muted)' }}>{t('pomo.breakDuration')}</label>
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
                    className="ht-input !w-14 !text-center !py-1.5 !px-1 ht-num"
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
          <div className="flex items-center justify-between mb-2.5">
            <h3 className="text-xs font-semibold" style={{ color: 'var(--text-2)' }}>{t('pomo.todayRecordsTitle')}</h3>
            <span className="text-xs font-bold ht-num" style={{ color: 'var(--accent)' }}>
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
                    className="flex items-center justify-between text-xs px-3 py-2 rounded-xl border"
                    style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
                  >
                    <span className="inline-flex items-center gap-2 truncate" style={{ color: 'var(--text)' }}>
                      <span style={{ color: r.mode === 'stopwatch' ? 'var(--orange)' : 'var(--accent)' }}>
                        <UiIcon name={r.mode === 'stopwatch' ? 'stopwatch' : 'focus'} size={14} />
                      </span>
                      <span className="truncate">{label}</span>
                    </span>
                    <span className="font-semibold ht-num shrink-0 ml-2" style={{ color: 'var(--text-2)' }}>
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
