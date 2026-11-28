import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { today } from '../utils/date';

type Mode = 'work' | 'break';

export default function PomodoroPage() {
  const navigate = useNavigate();
  const { startPomodoro } = useApp();
  const [mode, setMode] = useState<Mode>('work');
  const [workDuration, setWorkDuration] = useState(25);
  const [breakDuration, setBreakDuration] = useState(5);

  const handleStart = () => {
    startPomodoro(
      {
        id: 'free-focus',
        name: mode === 'break' ? '自由休息' : '自由专注',
        emoji: mode === 'break' ? '☕' : '🍅',
        color: mode === 'break' ? '#10b981' : '#6366f1',
        frequency: { type: 'daily' },
        createdAt: new Date().toISOString(),
        archived: false,
        usePomodoro: true,
        pomodoroMinutes: workDuration,
        breakMinutes: breakDuration,
      },
      today(),
      mode === 'break',
    );
    navigate('/pomodoro-timer');
  };

  const fmt = (minutes: number) => `${String(minutes).padStart(2, '0')}:00`;
  const isBreak = mode === 'break';

  return (
    <div className="ht-page">
      <div className="ht-wrap">
        <div className="mb-4">
          <h1 className="ht-title">番茄钟</h1>
          <p className="ht-sub mt-0.5">自由专注计时，不计入习惯打卡</p>
        </div>

        {/* 模式切换：真正联动计时模式 */}
        <div className="ht-card p-1.5 grid grid-cols-2 gap-1.5 mb-5">
          <button
            type="button"
            onClick={() => setMode('work')}
            className={`py-2 rounded-xl text-sm font-semibold transition-all ${
              !isBreak
                ? 'bg-[var(--accent)] text-white shadow-sm'
                : 'text-[var(--text-2)] hover:bg-[var(--surface)]'
            }`}
          >
            🍅 专注
          </button>
          <button
            type="button"
            onClick={() => setMode('break')}
            className={`py-2 rounded-xl text-sm font-semibold transition-all ${
              isBreak
                ? 'bg-emerald-500 text-white shadow-sm'
                : 'text-[var(--text-2)] hover:bg-[var(--surface)]'
            }`}
          >
            ☕ 休息
          </button>
        </div>

        {/* 计时预览圆环 */}
        <div className="ht-card py-8 px-4 flex flex-col items-center mb-4">
          <div className="relative w-52 h-52 mb-6">
            <svg className="w-full h-full -rotate-90" viewBox="0 0 200 200">
              <circle
                cx="100"
                cy="100"
                r="88"
                fill="none"
                stroke={isBreak ? 'var(--break-grad-2)' : 'var(--work-grad-2)'}
                strokeWidth="12"
              />
              <circle
                cx="100"
                cy="100"
                r="88"
                fill="none"
                stroke={isBreak ? '#10b981' : '#6366f1'}
                strokeWidth="12"
                strokeLinecap="round"
                strokeDasharray={2 * Math.PI * 88}
                strokeDashoffset={0}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span
                className="text-5xl font-mono font-bold tracking-tight"
                style={{ color: isBreak ? '#10b981' : 'var(--accent)' }}
              >
                {fmt(isBreak ? breakDuration : workDuration)}
              </span>
              <span className="text-xs mt-1.5" style={{ color: 'var(--muted)' }}>
                {isBreak ? '休息时间' : '专注时间'}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleStart}
            className={`px-10 py-3 rounded-2xl font-semibold text-white shadow-md transition-all ${
              isBreak ? 'bg-emerald-500 hover:bg-emerald-600' : 'bg-[var(--accent)] hover:bg-indigo-600'
            }`}
          >
            {isBreak ? '☕ 开始休息' : '▶ 开始专注'}
          </button>
        </div>

        {/* 时长设置 */}
        <div className="ht-card p-4">
          <h3 className="text-xs font-semibold mb-3" style={{ color: 'var(--text-2)' }}>时长设置（分钟）</h3>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs mb-1.5 block" style={{ color: 'var(--muted)' }}>专注时间</label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setWorkDuration((p) => Math.max(5, p - 5))}
                  className="w-8 h-8 rounded-lg border border-[var(--border-2)] bg-[var(--surface)] text-sm font-medium"
                >
                  −
                </button>
                <input
                  type="number"
                  value={workDuration}
                  onChange={(e) => setWorkDuration(Math.max(1, Math.min(120, Number(e.target.value) || 1)))}
                  className="ht-input !w-14 !text-center !py-1.5 !px-1"
                  min={1}
                  max={120}
                />
                <button
                  type="button"
                  onClick={() => setWorkDuration((p) => Math.min(120, p + 5))}
                  className="w-8 h-8 rounded-lg border border-[var(--border-2)] bg-[var(--surface)] text-sm font-medium"
                >
                  +
                </button>
              </div>
            </div>
            <div>
              <label className="text-xs mb-1.5 block" style={{ color: 'var(--muted)' }}>休息时间</label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setBreakDuration((p) => Math.max(1, p - 1))}
                  className="w-8 h-8 rounded-lg border border-[var(--border-2)] bg-[var(--surface)] text-sm font-medium"
                >
                  −
                </button>
                <input
                  type="number"
                  value={breakDuration}
                  onChange={(e) => setBreakDuration(Math.max(1, Math.min(60, Number(e.target.value) || 1)))}
                  className="ht-input !w-14 !text-center !py-1.5 !px-1"
                  min={1}
                  max={60}
                />
                <button
                  type="button"
                  onClick={() => setBreakDuration((p) => Math.min(60, p + 1))}
                  className="w-8 h-8 rounded-lg border border-[var(--border-2)] bg-[var(--surface)] text-sm font-medium"
                >
                  +
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
