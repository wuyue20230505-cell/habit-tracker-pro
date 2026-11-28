import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import {
  startSoundscape,
  stopSoundscape,
  getPlayingState,
  playWorkCompleteSound,
  playBreakEndSound,
} from '../utils/audio';

// 后台番茄钟计时器：用户从专注页返回打卡页后，番茄钟继续计时。
// 2026-08-13 起不再显示悬浮框 UI（用户要求去掉），进度改为显示在对应习惯卡片下（见 HabitCard）。
// 专注结束 → 自动打卡（仅习惯专注）+ 记录 + 切休息；休息结束 → 停音乐并清理状态。
export default function PomodoroOverlay() {
  const { state, addCheckin, addPomodoroRecord, startBreak, stopPomodoro } = useApp();
  const location = useLocation();
  const { activePomodoro } = state;
  const intervalRef = useRef<number | null>(null);
  const firedKeyRef = useRef('');
  const pomoRef = useRef(activePomodoro);
  pomoRef.current = activePomodoro;

  const isOnTimerPage = location.pathname === '/pomodoro-timer';

  // 背景计时（专注页有自己的计时器，两者互斥；暂停时不计时）
  useEffect(() => {
    if (!activePomodoro || isOnTimerPage || activePomodoro.pausedAt) return;

    const phaseDuration = activePomodoro.isBreak
      ? activePomodoro.breakMinutes * 60
      : activePomodoro.workMinutes * 60;

    const tick = () => {
      const p = pomoRef.current;
      if (!p || p.pausedAt) return;
      const elapsed = Math.floor((Date.now() - p.phaseStartedAt) / 1000);
      const left = Math.max(0, phaseDuration - elapsed);
      if (left <= 0) {
        if (intervalRef.current) clearInterval(intervalRef.current);
        const key = `${p.phaseStartedAt}-${p.isBreak ? 'b' : 'w'}`;
        if (firedKeyRef.current === key) return;
        firedKeyRef.current = key;
        if (p.isBreak) {
          stopSoundscape();
          playBreakEndSound();
          stopPomodoro();
        } else {
          // 目标专注和自由专注不写入习惯打卡记录
          if (!p.goalId && p.habitId !== 'free-focus') {
            addCheckin(p.habitId, p.date);
          }
          addPomodoroRecord(p.workMinutes, p.goalId || (p.habitId !== 'free-focus' ? p.habitId : undefined), p.date);
          playWorkCompleteSound();
          startBreak();
        }
      }
    };

    tick();
    intervalRef.current = window.setInterval(tick, 1000);

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [activePomodoro?.phaseStartedAt, activePomodoro?.isBreak, activePomodoro?.pausedAt, isOnTimerPage]);

  // 返回打卡页且番茄钟仍在进行（且未暂停）时，若没在放音乐则自动播放专注白噪音
  useEffect(() => {
    if (activePomodoro && !activePomodoro.pausedAt && !isOnTimerPage && !getPlayingState()) {
      startSoundscape('fire');
    }
  }, [activePomodoro, isOnTimerPage]);

  return null;
}
