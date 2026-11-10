import { useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { today, formatDate, shiftDate } from '../utils/date';
import HabitCard from '../components/HabitCard';
import EmptyState from '../components/EmptyState';
import { useNavigate } from 'react-router-dom';

export default function TodayPage() {
  const { state, isCheckedIn } = useApp();
  const navigate = useNavigate();
  const [selectedDate, setSelectedDate] = useState(today());
  const [showCal, setShowCal] = useState(false);
  const [calMonth, setCalMonth] = useState(today().slice(0, 7));
  const activeHabits = state.habits.filter((h) => !h.archived);

  const isToday = selectedDate === today();

  const completedCount = activeHabits.filter((h) => isCheckedIn(h.id, selectedDate)).length;

  // 每日完成习惯数（按 dailyGoal 判断），用于月历热力图
  const doneByDay = useMemo(() => {
    const map = new Map<string, number>();
    activeHabits.forEach((h) => {
      const counts = new Map<string, number>();
      state.checkins.forEach((c) => {
        if (c.habitId === h.id) counts.set(c.date, (counts.get(c.date) || 0) + 1);
      });
      counts.forEach((n, d) => {
        if (n >= (h.dailyGoal ?? 1)) map.set(d, (map.get(d) || 0) + 1);
      });
    });
    return map;
  }, [state.checkins, activeHabits]);

  const [calYear, calMon] = calMonth.split('-').map(Number);
  const firstWeekday = new Date(calYear, calMon - 1, 1).getDay();
  const daysInMonth = new Date(calYear, calMon, 0).getDate();
  const calCells: (string | null)[] = [
    ...Array(firstWeekday).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => `${calMonth}-${String(i + 1).padStart(2, '0')}`),
  ];

  const shift = (delta: number) => {
    const next = shiftDate(selectedDate, delta);
    if (next > today()) return;
    setSelectedDate(next);
  };

  const shiftMonth = (n: number) => {
    const d = new Date(`${calMonth}-01T00:00:00`);
    d.setMonth(d.getMonth() + n);
    const next = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    if (next > today().slice(0, 7)) return;
    setCalMonth(next);
  };

  return (
    <div className="ht-page">
      <div className="ht-wrap">
        {/* 日期切换 */}
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-1 flex-1 justify-center">
            <button
              onClick={() => shift(-1)}
              className="text-3xl leading-none px-3 py-1"
              style={{ color: 'var(--muted-2)' }}
              aria-label="前一天"
            >
              ‹
            </button>
            <div className="text-center min-w-[9rem]">
              <div className="text-lg font-bold" style={{ color: 'var(--text)' }}>{formatDate(selectedDate)}</div>
              <div className="ht-sub mt-0.5">
                {activeHabits.length > 0
                  ? `${isToday ? '今日完成' : '当日完成'} ${completedCount}/${activeHabits.length}`
                  : '还没有习惯'}
              </div>
            </div>
            <button
              onClick={() => shift(1)}
              disabled={isToday}
              className={`text-3xl leading-none px-3 py-1 ${isToday ? 'opacity-20' : ''}`}
              style={{ color: 'var(--muted-2)' }}
              aria-label="后一天"
            >
              ›
            </button>
          </div>
          <button onClick={() => setShowCal(!showCal)} className="ht-btn !text-[11px] shrink-0">
            📅 日历
          </button>
        </div>

        {/* 月历热力图 */}
        {showCal && (
          <div className="ht-card p-4 mb-3">
            <div className="flex items-center justify-between mb-2">
              <button onClick={() => shiftMonth(-1)} className="text-2xl px-3" style={{ color: 'var(--muted-2)' }}>‹</button>
              <span className="text-sm font-semibold" style={{ color: 'var(--text)' }}>{calYear}年{calMon}月</span>
              <button
                onClick={() => shiftMonth(1)}
                className={`text-2xl px-3 ${calMonth >= today().slice(0, 7) ? 'opacity-30' : ''}`}
                style={{ color: 'var(--muted-2)' }}
              >
                ›
              </button>
            </div>
            <div className="grid grid-cols-7 mb-1">
              {['日', '一', '二', '三', '四', '五', '六'].map((w) => (
                <span key={w} className="text-center text-[10px]" style={{ color: 'var(--muted-2)' }}>{w}</span>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {calCells.map((d, i) => {
                if (!d) return <div key={`e${i}`} />;
                const done = doneByDay.get(d) ?? 0;
                const ratio = activeHabits.length ? done / activeHabits.length : 0;
                const bg = ratio >= 1 ? '#10b981' : ratio >= 0.67 ? '#4cc38a' : ratio >= 0.34 ? '#9be3c0' : ratio > 0 ? '#d8f3e4' : 'var(--surface-2)';
                const light = ratio >= 0.67;
                return (
                  <button
                    key={d}
                    onClick={() => d <= today() && setSelectedDate(d)}
                    className={`h-9 rounded-lg flex items-center justify-center text-[11px] border-2 ${
                      d > today() ? 'opacity-30' : ''
                    }`}
                    style={{
                      background: bg,
                      color: light ? '#fff' : 'var(--text)',
                      borderColor: d === selectedDate ? '#6366f1' : d === today() ? '#f97316' : 'transparent',
                    }}
                  >
                    {Number(d.slice(8))}
                  </button>
                );
              })}
            </div>

            {/* 少 → 多 渐变图例 */}
            <div className="flex items-center justify-end gap-1 mt-2">
              <span className="text-[10px]" style={{ color: 'var(--muted-2)' }}>少</span>
              {['var(--surface-2)', '#d8f3e4', '#9be3c0', '#4cc38a', '#10b981'].map((c) => (
                <span key={c} className="w-[11px] h-[11px] rounded-[3px]" style={{ background: c }} />
              ))}
              <span className="text-[10px]" style={{ color: 'var(--muted-2)' }}>多</span>
            </div>
          </div>
        )}

        {activeHabits.length === 0 ? (
          <EmptyState
            icon="🎯"
            title="没有打卡任务"
            description="先创建一个习惯吧"
            action={{ label: '创建习惯', onClick: () => navigate('/habits') }}
          />
        ) : (
          <div className="space-y-2.5">
            {activeHabits.map((h) => (
              <HabitCard key={h.id} habit={h} selectedDate={selectedDate} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
