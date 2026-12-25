import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { useApp } from '../context/AppContext';
import { APP_EDITION } from '../config/app';
import { useI18n } from '../i18n';
import { useWakeLock } from '../hooks/useWakeLock';
import { useFocusMonitor } from '../hooks/useFocusMonitor';
import { VISION_DETECTION_RULES } from '../config/focusMascotConfig';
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
import FocusMascot from '../components/FocusMascot';
import PrecisionDial from '../components/PrecisionDial';
import { HabitIcon, UiIcon } from '../components/AppIcon';

const CAMERA_PREF_KEY = 'habit-focus-camera-enabled';

function loadCameraPref(): boolean {
  try {
    return localStorage.getItem(CAMERA_PREF_KEY) === '1';
  } catch {
    return false;
  }
}

export default function PomodoroTimerPage() {
  const { state, stopPomodoro, pausePomodoro, resumePomodoro, startBreak, addCheckin, addPomodoroRecord } = useApp();
  const { t, lang } = useI18n();
  const navigate = useNavigate();
  const { activePomodoro } = state;

  const [timeLeft, setTimeLeft] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [isRunning, setIsRunning] = useState(true);
  const [cameraEnabled, setCameraEnabled] = useState<boolean>(loadCameraPref);
  const [isOut, setIsOut] = useState(false);
  const [bubbleSeed, setBubbleSeed] = useState(0);

  const intervalRef = useRef<number | null>(null);
  const pomoRef = useRef(activePomodoro);
  pomoRef.current = activePomodoro;
  const firedKeyRef = useRef('');
  const leavingRef = useRef(false);

  const isPaused = !!activePomodoro?.pausedAt;
  const isStopwatch = activePomodoro?.mode === 'stopwatch';
  const isBreakFinished = !isStopwatch && !isRunning && !isPaused && !!activePomodoro?.isBreak;
  const isActivelyFocusing =
    Boolean(activePomodoro) && !isPaused && !isBreakFinished && !isOut && !activePomodoro?.isBreak;

  const handleMonitorOut = useCallback(() => {
    setIsOut(true);
    setIsRunning(false);
    if (intervalRef.current) clearInterval(intervalRef.current);
    pausePomodoro();
    stopSoundscape();
  }, [pausePomodoro]);

  const monitor = useFocusMonitor({
    enabled: cameraEnabled,
    active: isActivelyFocusing,
    isBreak: Boolean(activePomodoro?.isBreak),
    isCompleted: isBreakFinished,
    locale: lang,
    onOut: handleMonitorOut,
  });

  useEffect(() => {
    const id = window.setInterval(() => setBubbleSeed((n) => n + 1), 45_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (monitor.fallbackMessage) {
      showToast(monitor.fallbackMessage);
    }
  }, [monitor.fallbackMessage]);

  const forceWakeLock =
    VISION_DETECTION_RULES.forceWakeLockWhenMonitoring && cameraEnabled && isActivelyFocusing;

  const wakeLock = useWakeLock(
    (Boolean(state.settings?.keepScreenOn) || forceWakeLock) &&
      Boolean(activePomodoro) &&
      !isPaused &&
      !isBreakFinished &&
      !isOut,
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
    if (!activePomodoro || isOut) return;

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
      })
        .then((h) => {
          capHandle = h;
        })
        .catch(() => {});
    }

    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibility);
      capHandle?.remove();
    };
  }, [activePomodoro?.phaseStartedAt, activePomodoro?.isBreak, activePomodoro?.pausedAt, activePomodoro?.mode, isOut]);

  const toggleCamera = () => {
    unlockAudio();
    const next = !cameraEnabled;
    setCameraEnabled(next);
    try {
      localStorage.setItem(CAMERA_PREF_KEY, next ? '1' : '0');
    } catch {
      /* ignore */
    }
  };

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
    if (isBreakFinished || isOut) {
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
    if (!activePomodoro || isOut) return;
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
    ? activePomodoro.breakMinutes * 60
    : activePomodoro.workMinutes * 60;
  const progress = isStopwatch
    ? (elapsedSec % 60) / 60
    : phaseDuration > 0
      ? timeLeft / phaseDuration
      : 0;
  const totalMinutes = activePomodoro.isBreak
    ? activePomodoro.breakMinutes
    : activePomodoro.workMinutes;
  const progressPct = Math.max(0, Math.min(100, Math.round(progress * 100)));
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

  const ringColor = isOut
    ? 'var(--red)'
    : isStopwatch
      ? 'var(--orange)'
      : activePomodoro.isBreak
        ? 'var(--green)'
        : 'var(--accent)';

  const auraBg =
    monitor.mascotState === 'out'
      ? 'rgba(217, 72, 72, 0.16)'
      : monitor.mascotState === 'warning'
        ? 'rgba(217, 119, 54, 0.18)'
        : monitor.mascotState === 'celebrate' || activePomodoro.isBreak
          ? 'rgba(34, 160, 107, 0.15)'
          : 'var(--accent-soft)';

  return (
    <div
      className={`ht-page min-h-dvh flex flex-col items-center justify-center px-4 pt-16 pb-24 relative overflow-hidden transition-shadow duration-300 ${
        monitor.mascotState === 'warning' ? 'ring-inset ring-4 ring-[var(--orange)]/45' : ''
      }`}
    >
      <div className="ht-paper-grain" aria-hidden="true" />

      {/* State-reactive diffused ambient aura halo */}
      <div
        className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[26rem] h-[26rem] rounded-full blur-3xl transition-colors duration-700"
        style={{ background: auraBg }}
      />

      {/* Silent hidden front-camera feed (kept in viewport so Chrome never throttles decoding) */}
      <video
        ref={monitor.videoRef}
        playsInline
        muted
        width={640}
        height={480}
        className="fixed bottom-0 right-0 w-16 h-12 opacity-[0.01] pointer-events-none"
      />

      {/* Top minimal frosted bar */}
      <header className="fixed top-0 inset-x-0 z-20 flex items-center justify-between px-4 h-14 max-w-lg mx-auto">
        <button
          type="button"
          onClick={handleBack}
          className="ht-floating-nav inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium"
          style={{ color: 'var(--text)' }}
        >
          <UiIcon name="chevron-left" size={15} />
          <span>{t('common.back')}</span>
        </button>

        <div className="flex items-center gap-1.5">
          {wakeLock.active && (
            <span
              className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium border"
              style={{
                background: 'var(--surface)',
                borderColor: 'var(--border)',
                color: 'var(--text-2)',
              }}
            >
              <UiIcon name="sun" size={12} />
              <span>{t('timer.keepScreenOn')}</span>
            </span>
          )}
          {!isOut && !isBreakFinished && !activePomodoro.isBreak && (
            <button
              type="button"
              onClick={toggleCamera}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border backdrop-blur-md transition-all"
              style={
                cameraEnabled
                  ? {
                      background: 'var(--accent-soft)',
                      borderColor: 'var(--accent-border)',
                      color: 'var(--accent)',
                    }
                  : {
                      background: 'var(--card-glass)',
                      borderColor: 'var(--border)',
                      color: 'var(--text-2)',
                    }
              }
            >
              {cameraEnabled && monitor.phase !== 'initializing' && (
                <span className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ background: 'var(--accent)' }} />
              )}
              <UiIcon name="camera" size={14} />
              <span>
                {cameraEnabled
                  ? monitor.phase === 'initializing'
                    ? t('timer.guardLoading')
                    : t('timer.guardOn')
                  : t('timer.guardOff')}
              </span>
            </button>
          )}
        </div>
      </header>

      <div className="relative z-10 flex flex-col items-center w-full max-w-md">
        <div className="text-center mb-3">
          <div className="inline-flex items-center justify-center gap-2">
            <span
              className="w-8 h-8 rounded-xl flex items-center justify-center border shrink-0"
              style={{
                background: 'var(--card)',
                borderColor: 'var(--border)',
                color: ringColor,
                boxShadow: 'var(--shadow-card)',
              }}
            >
              <HabitIcon emoji={activePomodoro.habitEmoji} size={17} />
            </span>
            <h1 className="ht-display text-lg font-bold tracking-tight" style={{ color: 'var(--text)' }}>
              {activePomodoro.habitName}
            </h1>
          </div>
          <p className="text-xs mt-1" style={{ color: 'var(--muted)' }}>
            {isOut
              ? t('timer.outSub')
              : isStopwatch
                ? t('timer.subtitleStopwatch')
                : activePomodoro.isBreak
                  ? t('timer.subtitleBreak')
                  : t('timer.subtitleWork')}
          </p>
        </div>

        {/* Original Hand-Drawn Study Cat Mascot with dynamic FX & Tap-to-Pet */}
        <FocusMascot
          state={monitor.mascotState}
          locale={lang}
          strikes={monitor.strikes}
          maxStrikes={monitor.maxStrikes}
          violationReason={monitor.violationReason}
          outReason={monitor.outReason}
          graceCountdown={monitor.graceCountdown}
          recoveryCountdown={monitor.recoveryCountdown}
          cameraEnabled={cameraEnabled && !activePomodoro.isBreak && !isBreakFinished}
          bubbleSeed={bubbleSeed}
        />

        {/* Direction-A 60-tick Precision Horological Luminous Porcelain Dial + Timer */}
        <div className="relative w-56 h-56 sm:w-60 sm:h-60 my-3.5 flex items-center justify-center">
          <div className="ht-dial-bg absolute inset-1.5 z-[1] rounded-full" aria-hidden="true" />
          <div className="ht-dial-core absolute inset-[20.5%] z-[1] rounded-full" aria-hidden="true" />
          <PrecisionDial
            progress={progress}
            color={ringColor}
            animate={!(isStopwatch && elapsedSec % 60 === 0)}
            className="relative z-[2] w-full h-full"
          />
          <div className="absolute inset-0 z-[3] flex flex-col items-center justify-center px-6 text-center">
            <span
              className={`ht-display ht-num font-bold tracking-tight leading-none ${
                elapsedSec >= 3600 && isStopwatch ? 'text-3xl' : 'text-[38px] sm:text-[42px]'
              }`}
              style={{ color: isOut ? 'var(--red)' : 'var(--text)' }}
            >
              {fmt(isStopwatch ? elapsedSec : timeLeft)}
            </span>
            {!isOut && (
              <span
                className="text-[11px] mt-1 tracking-wide leading-tight ht-num"
                style={{ color: 'var(--muted)' }}
              >
                {isStopwatch
                  ? t('timer.dialMetaStopwatch')
                  : t('timer.dialMeta', { total: totalMinutes, pct: progressPct })}
              </span>
            )}
            <span
              className="inline-flex items-center gap-1.5 text-[11px] font-semibold mt-1.5 px-2.5 py-0.5 rounded-full border"
              style={{
                background: 'var(--surface)',
                borderColor: 'var(--border)',
                color: isOut ? 'var(--red)' : isPaused ? 'var(--orange)' : ringColor,
              }}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  isOut || isPaused || isBreakFinished ? 'opacity-80' : 'ht-dial-dot'
                }`}
                style={{
                  background: isOut ? 'var(--red)' : isPaused ? 'var(--orange)' : ringColor,
                }}
              />
              <span>
                {isOut
                  ? t('timer.outLabel')
                  : isPaused
                    ? t('timer.labelPaused')
                    : isStopwatch
                      ? t('timer.labelElapsed')
                      : activePomodoro.isBreak
                        ? t('timer.labelBreak')
                        : t('timer.labelWork')}
              </span>
            </span>
          </div>
        </div>

        {/* Action Controls */}
        {isOut ? (
          <div className="flex gap-3 relative z-10 mt-1">
            <button
              type="button"
              onClick={handleCancel}
              className="ht-btn-primary !px-7 !py-2.5 !rounded-full !text-sm"
              style={{ background: 'var(--red)', color: '#ffffff' }}
            >
              {t('timer.outRetry')}
            </button>
          </div>
        ) : isStopwatch ? (
          <div className="flex flex-wrap justify-center gap-2.5 relative z-10">
            <button
              type="button"
              onClick={handlePause}
              className="ht-btn-primary !px-5 !py-2.5 !rounded-full !text-sm"
              style={isPaused ? undefined : { background: 'var(--orange)', color: '#ffffff' }}
            >
              {isPaused ? t('timer.resume') : t('timer.pause')}
            </button>
            <button
              type="button"
              onClick={handleFinishStopwatch}
              className="ht-btn-primary !px-5 !py-2.5 !rounded-full !text-sm"
              style={{ background: 'var(--green)', color: '#ffffff' }}
            >
              {elapsedSec >= 60
                ? t('timer.finishStopwatch', { mins: stopwatchSaveMinutes })
                : t('timer.finishShort')}
            </button>
            <button
              type="button"
              onClick={handleCancel}
              className="ht-btn !px-5 !py-2.5 !rounded-full !text-sm"
            >
              {t('timer.discard')}
            </button>
          </div>
        ) : !isBreakFinished ? (
          <div className="flex gap-3 relative z-10">
            <button
              type="button"
              onClick={handlePause}
              className="ht-btn-primary !px-7 !py-2.5 !rounded-full !text-sm"
              style={isPaused ? undefined : { background: 'var(--orange)', color: '#ffffff' }}
            >
              {isPaused ? t('timer.resume') : t('timer.pause')}
            </button>
            <button
              type="button"
              onClick={handleCancel}
              className="ht-btn !px-6 !py-2.5 !rounded-full !text-sm"
            >
              {t('timer.end')}
            </button>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3 relative z-10">
            <p className="text-sm font-semibold" style={{ color: 'var(--green)' }}>
              {t('timer.completed')}
            </p>
            <button
              type="button"
              onClick={handleCancel}
              className="ht-btn-primary !px-8 !py-2.5 !rounded-full !text-sm"
            >
              {t('common.back')}
            </button>
          </div>
        )}
      </div>

      {/* Collapsible Bottom Floating Soundscape Capsule & Drawer */}
      {!isOut && <MusicPicker isBreak={activePomodoro.isBreak} collapsible />}
    </div>
  );
}
