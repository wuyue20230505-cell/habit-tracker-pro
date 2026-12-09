import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { useApp } from '../context/AppContext';
import { APP_EDITION } from '../config/app';
import {
  playBreakEndSound,
  playWorkCompleteSound,
  resolvePomodoroPhaseTransition,
  transitionPomodoroAudio,
} from '../utils/audio';

// 后台番茄钟计时器：用户从专注页返回打卡页后，番茄钟继续计时。
// 专注结束 → 自动打卡（仅习惯专注）+ 记录 + 切休息 + 按专注音频状态切换休息音乐；
// 休息结束或锁屏已跨完整个休息期 → 停音乐并清理状态。
export default function PomodoroOverlay() {
  const { state, addCheckin, addPomodoroRecord, startBreak, stopPomodoro } = useApp();
  const location = useLocation();
  const { activePomodoro } = state;
  const intervalRef = useRef<number | null>(null);
  const firedKeyRef = useRef('');
  const pomoRef = useRef(activePomodoro);
  pomoRef.current = activePomodoro;

  const isOnTimerPage = location.pathname === '/pomodoro-timer';

  // 背景计时（专注页有自己的计时器，两者互斥；暂停或正计时模式不触发倒计时自动结束）
  useEffect(() => {
    if (!activePomodoro || isOnTimerPage || activePomodoro.pausedAt || activePomodoro.mode === 'stopwatch') return;

    const tick = () => {
      const p = pomoRef.current;
      if (!p || p.pausedAt || p.mode === 'stopwatch') return;
      const resolution = resolvePomodoroPhaseTransition(p, Date.now());
      if (resolution.outcome === 'stay') return;

      if (intervalRef.current) clearInterval(intervalRef.current);
      const key = `${p.phaseStartedAt}-${p.isBreak ? 'b' : 'w'}`;
      if (firedKeyRef.current === key) return;
      firedKeyRef.current = key;

      if (resolution.completedWork) {
        // 目标专注和自由专注不写入习惯打卡记录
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
        playWorkCompleteSound();
        startBreak(resolution.breakStartedAt);
        transitionPomodoroAudio('focus', 'break', { edition: APP_EDITION });
      } else if (resolution.outcome === 'finish-all') {
        // 锁屏/后台太久，连休息期也已结束：直接停音并完成，不再误放休息音乐
        transitionPomodoroAudio('focus', 'stopped', { edition: APP_EDITION });
        playWorkCompleteSound();
        stopPomodoro();
      } else {
        transitionPomodoroAudio('break', 'stopped', { edition: APP_EDITION });
        playBreakEndSound();
        stopPomodoro();
      }
    };

    tick();
    intervalRef.current = window.setInterval(tick, 1000);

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
      if (intervalRef.current) clearInterval(intervalRef.current);
      document.removeEventListener('visibilitychange', onVisibility);
      capHandle?.remove();
    };
  }, [activePomodoro?.phaseStartedAt, activePomodoro?.isBreak, activePomodoro?.pausedAt, activePomodoro?.mode, isOnTimerPage]);

  return null;
}
