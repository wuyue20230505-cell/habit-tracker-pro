import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { useApp } from '../context/AppContext';
import { APP_EDITION } from '../config/app';
import { useI18n } from '../i18n';
import { useWakeLock } from '../hooks/useWakeLock';
import {
  pauseSoundscape,
  playBreakEndSound,
  playDingSound,
  resolvePomodoroPhaseTransition,
  resumeSoundscape,
  stopSoundscape,
  transitionPomodoroAudio,
  unlockAudio,
} from '../utils/audio';
import { showToast } from '../utils/toast';
import MusicPicker from '../components/MusicPicker';

export default function PomodoroTimerPage() {
  const { state, stopPomodoro, pausePomodoro, resumePomodoro, startBreak, addCheckin, addPomodoroRecord } = useApp();
  const { t } = useI18n();
  const navigate = useNavigate();
  const { activePomodoro } = state;

  const [timeLeft, setTimeLeft] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [isRunning, setIsRunning] = useState(true);
  const intervalRef = useRef<number | null>(null);
  const pomoRef = useRef(activePomodoro);
  pomoRef.current = activePomodoro;
  const firedKeyRef = useRef('');
  const leavingRef = useRef(false);

  const isPaused = !!activePomodoro?.pausedAt;
  const isStopwatch = activePomodoro?.mode === 'stopwatch';
  const isBreakFinished = !isStopwatch && !isRunning && !isPaused && !!activePomodoro?.isBreak;

  const wakeLock = useWakeLock(
    Boolean(state.settings?.keepScreenOn) && Boolean(activePomodoro) && !isPaused && !isBreakFinished,
  );

  const returnPath = activePomodoro?.goalId
    ? `/goals/${activePomodoro.goalId}`
    : activePomodoro?.habitId === 'free-focus'
      ? '/pomodoro'
      : '/checkin';

  useEffect(() => {
    if (!activePomodoro && !leavingRef.current) {
      navigate('/checkin', { replace: true });
    }
  }, [activePomodoro, navigate]);

  useEffect(() => {
    if (!activePomodoro) return;

    if (activePomodoro.mode === 'stopwatch') {
      const calcElapsed = (nowMs: number) =>
        Math.max(0, Math.floor((nowMs - activePomodoro.phaseStartedAt) / 1000));

      if (activePomodoro.pausedAt) {
        setElapsedSec(calcElapsed(activePomodoro.pausedAt));
        setIsRunning(false);
        return;
      }

      const tickSw = () => {
        const p = pomoRef.current;
        if (!p || p.pausedAt) return;
        setElapsedSec(calcElapsed(Date.now()));
      };

      setIsRunning(true);
      tickSw();
      const id = window.setInterval(tickSw, 500);
      intervalRef.current = id;
      return () => clearInterval(id);
    }

    const phaseDuration = activePomodoro.isBreak
      ? activePomodoro.breakMinutes * 60
      : activePomodoro.workMinutes * 60;

    const calcRemaining = (nowMs: number) =>
      Math.max(0, phaseDuration - Math.floor((nowMs - activePomodoro.phaseStartedAt) / 1000));

    if (activePomodoro.pausedAt) {
      setTimeLeft(calcRemaining(activePomodoro.pausedAt));
      setIsRunning(false);
      return;
    }

    const tick = () => {
      const p = pomoRef.current;
      if (!p || p.pausedAt) return;
      const nowMs = Date.now();
      const remaining = calcRemaining(nowMs);
      setTimeLeft(remaining);
      const resolution = resolvePomodoroPhaseTransition(p, nowMs);
      if (resolution.outcome !== 'stay') {
        if (intervalRef.current) clearInterval(intervalRef.current);
        setIsRunning(false);
        const key = `${p.phaseStartedAt}-${p.isBreak ? 'b' : 'w'}`;
        if (firedKeyRef.current === key) return;
        firedKeyRef.current = key;
        if (resolution.completedWork) {
          if (!p.goalId && p.habitId !== 'free-focus') {
            addCheckin(p.habitId, p.date);
          }
          addPomodoroRecord(
            p.workMinutes,
            p.goalId || (p.habitId !== 'free-focus' ? p.habitId : undefined),
            p.date,
            { mode: 'pomodoro' },
          );
        }
        if (resolution.outcome === 'enter-break') {
          playDingSound();
          startBreak(resolution.breakStartedAt);
          transitionPomodoroAudio('focus', 'break', { edition: APP_EDITION });
        } else if (resolution.outcome === 'finish-all') {
          // 锁屏/后台太久，连休息阶段也已一并结束：干净停音并切到完成态，预标记休息阶段 key 防止二次播报提示音
          const breakStartAt = p.phaseStartedAt + p.workMinutes * 60_000;
          firedKeyRef.current = `${breakStartAt}-b`;
          transitionPomodoroAudio('focus', 'stopped', { edition: APP_EDITION });
          playDingSound();
          startBreak(breakStartAt);
        } else {
          transitionPomodoroAudio('break', 'stopped', { edition: APP_EDITION });
          playBreakEndSound();
        }
      }
    };

    setIsRunning(true);
    tick();
    const id = window.setInterval(tick, 500);
    intervalRef.current = id;

    const onVisibility = () => {
      if (document.visibilityState === 'visible') tick();
    };
    document.addEventListener('visibilitychange', onVisibility);

    let capHandle: { remove: () => void } | undefined;
    if (Capacitor.isNativePlatform()) {
      CapacitorApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive) tick();
      }).then((h) => { capHandle = h; }).catch(() => {});
    }

    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibility);
      capHandle?.remove();
    };
  }, [activePomodoro?.phaseStartedAt, activePomodoro?.isBreak, activePomodoro?.pausedAt, activePomodoro?.mode]);

  const handlePause = () => {
    unlockAudio();
    if (isPaused) {
      resumePomodoro();
      resumeSoundscape();
    } else {
      pausePomodoro();
      pauseSoundscape();
    }
  };

  const handleBack = () => {
    const target = returnPath;
    if (isBreakFinished) {
      leavingRef.current = true;
      stopPomodoro();
      stopSoundscape();
    }
    navigate(target);
  };

  const handleCancel = () => {
    const target = returnPath;
    leavingRef.current = true;
    stopPomodoro();
    stopSoundscape();
    navigate(target, { replace: true });
  };

  const handleFinishStopwatch = () => {
    if (!activePomodoro) return;
    const refNow = activePomodoro.pausedAt ?? Date.now();
    const sec = Math.max(0, Math.floor((refNow - activePomodoro.phaseStartedAt) / 1000));
    if (sec >= 60) {
      const mins = Math.max(1, Math.round(sec / 60));
      const isDefaultLabel =
        activePomodoro.habitName === '自由正计时' ||
        activePomodoro.habitName === 'Free Stopwatch' ||
        activePomodoro.habitName === t('pomo.defaultStopwatchName');
      addPomodoroRecord(mins, undefined, activePomodoro.date, {
        mode: 'stopwatch',
        note: isDefaultLabel ? undefined : activePomodoro.habitName,
      });
      playDingSound();
      showToast(t('timer.toastRecorded', { mins }));
    } else {
      showToast(t('timer.toastTooShort'));
    }
    const target = returnPath;
    leavingRef.current = true;
    stopPomodoro();
    stopSoundscape();
    navigate(target, { replace: true });
  };

  if (!activePomodoro) return null;

  const phaseDuration = activePomodoro.isBreak
    ? activePomodoro.breakMinutes * 60 : activePomodoro.workMinutes * 60;
  const progress = isStopwatch
    ? (elapsedSec % 60) / 60
    : phaseDuration > 0
      ? timeLeft / phaseDuration
      : 0;
  const circumference = 2 * Math.PI * 110;
  const fmt = (s: number) => {
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    if (h > 0) {
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
    }
    return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  };

  const stopwatchSaveMinutes = Math.max(1, Math.round(elapsedSec / 60));

  return (
    <div className="min-h-dvh flex flex-col items-center justify-center px-4 py-8 relative">
      <video autoPlay loop muted playsInline className="absolute inset-0 w-full h-full object-cover z-0">
        <source src="/focus-video.mp4" type="video/mp4" />
      </video>
      <div className="absolute inset-0 bg-black/30 z-[1]" />

      <button
        onClick={handleBack}
        className="absolute top-4 left-4 z-20 flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white/15 backdrop-blur-md text-white text-sm font-medium border border-white/20 hover:bg-white/25 transition-all"
      >
        ← {t('common.back')}
      </button>

      {wakeLock.active && (
        <span className="absolute top-4 right-4 z-20 px-2.5 py-1 rounded-full bg-white/15 backdrop-blur-md text-white/85 text-[11px] border border-white/20">
          {t('timer.keepScreenOn')}
        </span>
      )}

      <div className="relative z-10 flex flex-col items-center w-full">
        <div className="text-center mb-6">
          <span className="text-4xl">{activePomodoro.habitEmoji}</span>
          <h1 className="text-xl font-bold text-white mt-2 drop-shadow-lg">{activePomodoro.habitName}</h1>
          <p className="text-white/70 text-sm mt-1 drop-shadow">
            {isStopwatch
              ? t('timer.subtitleStopwatch')
              : activePomodoro.isBreak
                ? t('timer.subtitleBreak')
                : t('timer.subtitleWork')}
          </p>
        </div>

        <div className="relative w-60 h-60 sm:w-72 sm:h-72 mb-6">
          <svg className="w-full h-full -rotate-90" viewBox="0 0 240 240">
            <circle cx="120" cy="120" r="110" fill="none" className="text-white/20" stroke="currentColor" strokeWidth="16" />
            <circle cx="120" cy="120" r="110" fill="none"
              stroke={isStopwatch ? '#fbbf24' : activePomodoro.isBreak ? '#10b981' : '#818cf8'}
              strokeWidth="16" strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={circumference * (1 - progress)}
              className={
                isStopwatch && elapsedSec % 60 === 0
                  ? 'transition-none'
                  : 'transition-all duration-500 ease-linear'
              }
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span
              className={`font-mono font-bold tracking-tight drop-shadow-lg ${
                elapsedSec >= 3600 && isStopwatch ? 'text-4xl sm:text-5xl' : 'text-5xl sm:text-6xl'
              } ${
                isStopwatch ? 'text-amber-300' : activePomodoro.isBreak ? 'text-emerald-400' : 'text-indigo-300'
              }`}
            >
              {fmt(isStopwatch ? elapsedSec : timeLeft)}
            </span>
            <span className="text-white/60 text-sm mt-2 drop-shadow">
              {isPaused
                ? t('timer.labelPaused')
                : isStopwatch
                  ? t('timer.labelElapsed')
                  : activePomodoro.isBreak
                    ? t('timer.labelBreak')
                    : t('timer.labelWork')}
            </span>
          </div>
        </div>

        {isStopwatch ? (
          <div className="flex flex-wrap justify-center gap-2.5 relative z-10">
            <button
              onClick={handlePause}
              className={`py-2.5 px-5 rounded-2xl text-white font-medium text-sm transition-all ${
                isPaused ? 'bg-indigo-500/85 hover:bg-indigo-500' : 'bg-amber-500/85 hover:bg-amber-500'
              }`}
            >
              {isPaused ? t('timer.resume') : t('timer.pause')}
            </button>
            <button
              onClick={handleFinishStopwatch}
              className="py-2.5 px-5 rounded-2xl bg-emerald-500/90 hover:bg-emerald-500 text-white font-semibold text-sm shadow transition-all"
            >
              {elapsedSec >= 60
                ? t('timer.finishStopwatch', { mins: stopwatchSaveMinutes })
                : t('timer.finishShort')}
            </button>
            <button
              onClick={handleCancel}
              className="py-2.5 px-5 rounded-2xl bg-white/15 backdrop-blur-md text-white font-medium text-sm border border-white/20 hover:bg-white/25 transition-all"
            >
              {t('timer.discard')}
            </button>
          </div>
        ) : !isBreakFinished ? (
          <div className="flex gap-3 relative z-10">
            <button onClick={handlePause}
              className={`py-2.5 px-6 rounded-2xl text-white font-medium text-sm transition-all ${
                isPaused ? 'bg-indigo-500/80 hover:bg-indigo-500' : 'bg-amber-500/80 hover:bg-amber-500'
              }`}
            >
              {isPaused ? t('timer.resume') : t('timer.pause')}
            </button>
            <button onClick={handleCancel}
              className="py-2.5 px-6 rounded-2xl bg-white/15 backdrop-blur-md text-white font-medium text-sm border border-white/20 hover:bg-white/25 transition-all"
            >
              {t('timer.end')}
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-3 relative z-10">
            <p className="text-white/60 text-sm drop-shadow text-center">{t('timer.completed')}</p>
            <button onClick={handleCancel}
              className="py-2.5 px-8 rounded-2xl bg-white/15 backdrop-blur-md text-white font-medium text-sm border border-white/20 hover:bg-white/25 transition-all">
              {t('common.back')}
            </button>
          </div>
        )}

        <div className="mt-6 w-full max-w-sm relative z-10">
          <MusicPicker isBreak={activePomodoro.isBreak} />
        </div>
      </div>
    </div>
  );
}
