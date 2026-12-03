import { useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { useApp } from '../context/AppContext';
import { resolveWeekStartsOn } from '../config/app';
import { useI18n } from '../i18n';
import {
  today,
  formatDate,
  formatYearMonth,
  getCalendarWeekdayLabels,
  getMonthDays,
  getMonthLeadingBlanks,
  shiftDate,
} from '../utils/date';
import { groupHabitsByTimeOfDay, isHabitScheduledOnDate } from '../utils/habitSchedule';
import HabitCard from '../components/HabitCard';
import EmptyState from '../components/EmptyState';
import { useNavigate } from 'react-router-dom';

export default function TodayPage() {
  const { state, isCheckedIn, updateSettings } = useApp();
  const { t, lang } = useI18n();
  const navigate = useNavigate();
  const [currentToday, setCurrentToday] = useState(() => today());
  const [selectedDate, setSelectedDate] = useState(() => today());
  const [showCal, setShowCal] = useState(false);
  const [showUnscheduled, setShowUnscheduled] = useState(false);
  const [calMonth, setCalMonth] = useState(() => today().slice(0, 7));
  const [nowMs, setNowMs] = useState(() => Date.now());
  const currentTodayRef = useRef(currentToday);
  currentTodayRef.current = currentToday;

  const weekStartsOn = resolveWeekStartsOn(state.settings?.weekStartsOn, lang);
  const groupByTime = state.settings?.todayGroupByTime === true;
  const activePomo = state.activePomodoro;

  const isPomoTicking = Boolean(activePomo && !activePomo.pausedAt);
  useEffect(() => {
    if (!isPomoTicking) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [isPomoTicking, activePomo?.phaseStartedAt]);

  useEffect(() => {
    const syncToday = () => {
      const latest = today();
      const prev = currentTodayRef.current;
      if (latest !== prev) {
        currentTodayRef.current = latest;
        setCurrentToday(latest);
        setSelectedDate((sel) => (sel === prev ? latest : sel));
        setCalMonth((m) => (m === prev.slice(0, 7) ? latest.slice(0, 7) : m));
      }
    };

    const scheduleMidnight = () => {
      const now = new Date();
      const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
      const delay = Math.max(1000, nextMidnight.getTime() - now.getTime());
      return window.setTimeout(() => {
        syncToday();
        timerId = scheduleMidnight();
      }, delay);
    };

    let timerId = scheduleMidnight();
    const onVis = () => {
      if (document.visibilityState === 'visible') syncToday();
    };
    document.addEventListener('visibilitychange', onVis);

    let capHandle: { remove: () => void } | undefined;
    if (Capacitor.isNativePlatform()) {
      CapacitorApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive) syncToday();
      }).then((h) => { capHandle = h; }).catch(() => {});
    }

    return () => {
      clearTimeout(timerId);
      document.removeEventListener('visibilitychange', onVis);
      capHandle?.remove();
    };
  }, []);

  const activeHabits = useMemo(
    () => state.habits.filter((h) => !h.archived),
    [state.habits],
  );

  const scheduledHabits = useMemo(
    () => activeHabits.filter((h) => isHabitScheduledOnDate(h, selectedDate)),
    [activeHabits, selectedDate],
  );

  const unscheduledHabits = useMemo(
    () => activeHabits.filter((h) => !isHabitScheduledOnDate(h, selectedDate)),
    [activeHabits, selectedDate],
  );

  const timeGroups = useMemo(
    () => (groupByTime ? groupHabitsByTimeOfDay(scheduledHabits, lang) : []),
    [groupByTime, scheduledHabits, lang],
  );

  const isToday = selectedDate === currentToday;
  const completedCount = scheduledHabits.filter((h) => isCheckedIn(h.id, selectedDate)).length;

  const { doneByDay, skippedSet } = useMemo(() => {
    const map = new Map<string, number>();
    const skipped = new Set<string>();
    state.checkins.forEach((c) => {
      if (c.skipped) skipped.add(`${c.habitId}__${c.date}`);
    });
    activeHabits.forEach((h) => {
      const counts = new Map<string, number>();
      state.checkins.forEach((c) => {
        if (c.habitId === h.id && !c.skipped) {
          counts.set(c.date, (counts.get(c.date) || 0) + 1);
        }
      });
      counts.forEach((n, d) => {
        if (n >= (h.dailyGoal ?? 1)) map.set(d, (map.get(d) || 0) + 1);
      });
    });
    return { doneByDay: map, skippedSet: skipped };
  }, [state.checkins, activeHabits]);

  const [calYear, calMon] = calMonth.split('-').map(Number);
  const leadingBlanks = getMonthLeadingBlanks(calYear, calMon, weekStartsOn);
  const daysInMonth = getMonthDays(calYear, calMon);
  const calWeekdayLabels = getCalendarWeekdayLabels(weekStartsOn, lang);
  const calCells: (string | null)[] = [
    ...Array(leadingBlanks).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => `${calMonth}-${String(i + 1).padStart(2, '0')}`),
  ];

  const shift = (delta: number) => {
    const next = shiftDate(selectedDate, delta);
    if (next > currentToday) return;
    setSelectedDate(next);
  };

  const shiftMonth = (n: number) => {
    const d = new Date(`${calMonth}-01T00:00:00`);
    d.setMonth(d.getMonth() + n);
    const next = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    if (next > currentToday.slice(0, 7)) return;
    setCalMonth(next);
  };

  const activePomoLabel = useMemo(() => {
    if (!activePomo) return null;
    const refNow = activePomo.pausedAt ?? nowMs;
    const elapsedSec = Math.max(0, Math.floor((refNow - activePomo.phaseStartedAt) / 1000));
    if (activePomo.mode === 'stopwatch') {
      const m = Math.floor(elapsedSec / 60);
      const s = elapsedSec % 60;
      return `⏱️ ${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    }
    const dur = (activePomo.isBreak ? activePomo.breakMinutes : activePomo.workMinutes) * 60;
    const rem = Math.max(0, dur - elapsedSec);
    const m = Math.floor(rem / 60);
    const s = rem % 60;
    return `${activePomo.isBreak ? '☕' : '🍅'} ${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }, [activePomo, nowMs]);

  return (
    <div className="ht-page">
      <div className="ht-wrap">
        {/* 日期切换 */}
        <div className="flex items-center justify-between mb-2.5">
          <div className="flex items-center gap-1 flex-1 justify-center">
            <button
              onClick={() => shift(-1)}
              className="text-3xl leading-none px-3 py-1"
              style={{ color: 'var(--muted-2)' }}
              aria-label={t('today.prevDay')}
            >
              ‹
            </button>
            <div className="text-center min-w-[9rem]">
              <div className="text-lg font-bold" style={{ color: 'var(--text)' }}>{formatDate(selectedDate, lang)}</div>
              <div className="ht-sub mt-0.5">
                {activeHabits.length === 0
                  ? t('today.noHabits')
                  : scheduledHabits.length === 0
                    ? t('today.noScheduled')
                    : isToday
                      ? t('today.todayDone', { done: completedCount, total: scheduledHabits.length })
                      : t('today.dayDone', { done: completedCount, total: scheduledHabits.length })}
              </div>
            </div>
            <button
              onClick={() => shift(1)}
              disabled={isToday}
              className={`text-3xl leading-none px-3 py-1 ${isToday ? 'opacity-20' : ''}`}
              style={{ color: 'var(--muted-2)' }}
              aria-label={t('today.nextDay')}
            >
              ›
            </button>
          </div>
        </div>

        {/* 快捷操作栏：自由番茄钟 / 按时段切换 / 日历 */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 mb-3">
          <button
            type="button"
            onClick={() => navigate(activePomo ? '/pomodoro-timer' : '/pomodoro')}
            className="ht-btn !text-[11px] !px-2.5 !py-1.5 flex items-center gap-1"
            style={
              activePomo
                ? { background: 'var(--accent-soft)', color: 'var(--accent)', borderColor: 'var(--accent-border)' }
                : undefined
            }
          >
            {activePomo ? (
              <>
                <span className="tabular-nums font-semibold">{activePomoLabel}</span>
                <span>{t('today.returnFocus')}</span>
              </>
            ) : (
              <>{t('today.freePomodoro')}</>
            )}
          </button>

          <div className="flex items-center gap-1.5">
            {activeHabits.length > 0 && (
              <button
                type="button"
                onClick={() => updateSettings({ todayGroupByTime: !groupByTime })}
                className="ht-btn !text-[11px] !px-2.5 !py-1.5"
                style={
                  groupByTime
                    ? { background: 'var(--accent-soft)', color: 'var(--accent)', borderColor: 'var(--accent-border)' }
                    : undefined
                }
              >
                {groupByTime ? t('today.viewGroup') : t('today.viewList')}
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowCal(!showCal)}
              className="ht-btn !text-[11px] !px-2.5 !py-1.5 shrink-0"
              style={
                showCal
                  ? { background: 'var(--accent-soft)', color: 'var(--accent)', borderColor: 'var(--accent-border)' }
                  : undefined
              }
            >
              {t('today.calendar')}
            </button>
          </div>
        </div>

        {/* 月历热力图 */}
        {showCal && (
          <div className="ht-card p-4 mb-3">
            <div className="flex items-center justify-between mb-2">
              <button onClick={() => shiftMonth(-1)} className="text-2xl px-3" style={{ color: 'var(--muted-2)' }}>‹</button>
              <span className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
                {formatYearMonth(calYear, calMon, lang)}
              </span>
              <button
                onClick={() => shiftMonth(1)}
                className={`text-2xl px-3 ${calMonth >= currentToday.slice(0, 7) ? 'opacity-30' : ''}`}
                style={{ color: 'var(--muted-2)' }}
              >
                ›
              </button>
            </div>
            <div className="grid grid-cols-7 mb-1">
              {calWeekdayLabels.map((w) => (
                <span key={w} className="text-center text-[10px]" style={{ color: 'var(--muted-2)' }}>{w}</span>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {calCells.map((d, i) => {
                if (!d) return <div key={`e${i}`} />;
                const done = doneByDay.get(d) ?? 0;
                const scheduledOnDay = activeHabits.filter(
                  (h) => isHabitScheduledOnDate(h, d) && !skippedSet.has(`${h.id}__${d}`),
                ).length;
                const denom = scheduledOnDay > 0 ? scheduledOnDay : (done > 0 ? done : 0);
                const ratio = denom > 0 ? Math.min(1, done / denom) : 0;
                const bg = ratio >= 1 ? '#10b981' : ratio >= 0.67 ? '#4cc38a' : ratio >= 0.34 ? '#9be3c0' : ratio > 0 ? '#d8f3e4' : 'var(--surface-2)';
                const light = ratio >= 0.67;
                return (
                  <button
                    key={d}
                    onClick={() => d <= currentToday && setSelectedDate(d)}
                    className={`h-9 rounded-lg flex items-center justify-center text-[11px] border-2 ${
                      d > currentToday ? 'opacity-30' : ''
                    }`}
                    style={{
                      background: bg,
                      color: light ? '#fff' : 'var(--text)',
                      borderColor: d === selectedDate ? 'var(--accent)' : d === currentToday ? '#f97316' : 'transparent',
                    }}
                  >
                    {Number(d.slice(8))}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-end gap-1 mt-2">
              <span className="text-[10px]" style={{ color: 'var(--muted-2)' }}>{t('common.less')}</span>
              {['var(--surface-2)', '#d8f3e4', '#9be3c0', '#4cc38a', '#10b981'].map((c) => (
                <span key={c} className="w-[11px] h-[11px] rounded-[3px]" style={{ background: c }} />
              ))}
              <span className="text-[10px]" style={{ color: 'var(--muted-2)' }}>{t('common.more')}</span>
            </div>
          </div>
        )}

        {activeHabits.length === 0 ? (
          <EmptyState
            icon="🎯"
            title={t('today.emptyTitle')}
            description={t('today.emptyDesc')}
            action={{ label: t('today.emptyAction'), onClick: () => navigate('/habits') }}
          />
        ) : (
          <div className="space-y-4">
            {scheduledHabits.length === 0 ? (
              <div className="ht-card p-6 text-center">
                <div className="text-3xl mb-1.5">🌿</div>
                <div className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
                  {isToday ? t('today.restTitleToday') : t('today.restTitleDay')}
                </div>
                <p className="text-xs mt-1" style={{ color: 'var(--muted)' }}>
                  {t('today.restDesc')}
                </p>
              </div>
            ) : groupByTime ? (
              <div className="space-y-4">
                {timeGroups.map((group) => {
                  const groupDone = group.habits.filter((h) => isCheckedIn(h.id, selectedDate)).length;
                  return (
                    <div key={group.key}>
                      <div className="flex items-center justify-between px-1 mb-2">
                        <span className="text-xs font-semibold" style={{ color: 'var(--text-2)' }}>
                          {group.icon} {group.label}
                        </span>
                        <span className="text-[11px] tabular-nums" style={{ color: 'var(--muted)' }}>
                          {groupDone}/{group.habits.length}
                        </span>
                      </div>
                      <div className="space-y-2.5">
                        {group.habits.map((h) => (
                          <HabitCard key={h.id} habit={h} selectedDate={selectedDate} />
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-2.5">
                {scheduledHabits.map((h) => (
                  <HabitCard key={h.id} habit={h} selectedDate={selectedDate} />
                ))}
              </div>
            )}

            {unscheduledHabits.length > 0 && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setShowUnscheduled((v) => !v)}
                  className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-medium transition-colors"
                  style={{
                    background: 'var(--surface)',
                    color: 'var(--muted)',
                    border: '1px solid var(--border)',
                  }}
                >
                  <span>
                    {isToday
                      ? t('today.unscheduledToday', { count: unscheduledHabits.length })
                      : t('today.unscheduledDay', { count: unscheduledHabits.length })}
                  </span>
                  <span>{showUnscheduled ? t('today.collapse') : t('today.expand')}</span>
                </button>
                {showUnscheduled && (
                  <div className="space-y-2.5 mt-2.5 opacity-85">
                    {unscheduledHabits.map((h) => (
                      <HabitCard key={h.id} habit={h} selectedDate={selectedDate} />
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
