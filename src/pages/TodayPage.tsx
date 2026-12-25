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
import { UiIcon } from '../components/AppIcon';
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
  const completionPct = scheduledHabits.length > 0 ? Math.round((completedCount / scheduledHabits.length) * 100) : 0;
  const focusMinutesToday = useMemo(
    () => (state.pomodoroRecords || [])
      .filter((r) => r.date === selectedDate)
      .reduce((sum, r) => sum + r.minutes, 0),
    [state.pomodoroRecords, selectedDate],
  );
  const focusRingPct = Math.min(100, Math.round((focusMinutesToday / 60) * 100));
  const outerRingC = 2 * Math.PI * 28;
  const innerRingC = 2 * Math.PI * 19;
  const isAllDoneToday = scheduledHabits.length > 0 && completedCount === scheduledHabits.length;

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

  const weekStrip = useMemo(() => {
    const anchorEnd = selectedDate > shiftDate(currentToday, -6) ? currentToday : shiftDate(selectedDate, 3) > currentToday ? currentToday : shiftDate(selectedDate, 3);
    const shortDays = lang === 'en' ? ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'] : ['日', '一', '二', '三', '四', '五', '六'];
    return Array.from({ length: 7 }, (_, i) => {
      const ds = shiftDate(anchorEnd, i - 6);
      const dt = new Date(`${ds}T00:00:00`);
      const done = doneByDay.get(ds) ?? 0;
      const scheduled = activeHabits.filter(
        (h) => isHabitScheduledOnDate(h, ds) && !skippedSet.has(`${h.id}__${ds}`),
      ).length;
      const ratio = scheduled > 0 ? Math.min(1, done / scheduled) : done > 0 ? 1 : 0;
      return {
        ds,
        weekday: shortDays[dt.getDay()],
        dayNum: Number(ds.slice(8)),
        ratio,
      };
    });
  }, [selectedDate, currentToday, lang, doneByDay, activeHabits, skippedSet]);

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
      return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    }
    const dur = (activePomo.isBreak ? activePomo.breakMinutes : activePomo.workMinutes) * 60;
    const rem = Math.max(0, dur - elapsedSec);
    const m = Math.floor(rem / 60);
    const s = rem % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }, [activePomo, nowMs]);

  return (
    <div className="ht-page">
      <div className="ht-wrap">
        {/* A + C 合体 Hero 区块：杂志衬线大日期 + Apple 双闭环进度 + 轻盈 7 天条 */}
        <div className="mb-3.5">
          <div className="flex items-start justify-between gap-3 mb-2.5">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="ht-display text-[26px] font-bold tracking-tight leading-tight truncate" style={{ color: 'var(--text)' }}>
                  {formatDate(selectedDate, lang)}
                </h1>
              </div>
              <p className="ht-sub mt-1 ht-num">
                {activeHabits.length === 0
                  ? t('today.noHabits')
                  : scheduledHabits.length === 0
                    ? t('today.noScheduled')
                    : isToday
                      ? t('today.todayDone', { done: completedCount, total: scheduledHabits.length })
                      : t('today.dayDone', { done: completedCount, total: scheduledHabits.length })}
              </p>
              <div className="flex items-center gap-2 mt-2">
                <span className="inline-flex items-center gap-1 text-[11px] font-medium ht-num" style={{ color: 'var(--text-2)' }}>
                  <span className="w-1.5 h-1.5 rounded-full" style={{ background: 'var(--accent)' }} />
                  {t('today.habitRingLabel')} {completionPct}%
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] font-medium ht-num" style={{ color: 'var(--text-2)' }}>
                  <span className="w-1.5 h-1.5 rounded-full" style={{ background: 'var(--green)' }} />
                  {t('today.focusToday', { minutes: focusMinutesToday })}
                </span>
              </div>
            </div>

            <div className="flex flex-col items-end gap-1.5 shrink-0">
              <div className="flex items-center gap-1">
                {activeHabits.length > 0 && (
                  <button
                    type="button"
                    onClick={() => updateSettings({ todayGroupByTime: !groupByTime })}
                    className="ht-icon-btn"
                    style={
                      groupByTime
                        ? { background: 'var(--accent-soft)', color: 'var(--accent)', borderColor: 'var(--accent-border)' }
                        : undefined
                    }
                    title={groupByTime ? t('today.viewGroup') : t('today.viewList')}
                    aria-label={groupByTime ? t('today.viewGroup') : t('today.viewList')}
                  >
                    <UiIcon name={groupByTime ? 'layers' : 'list'} size={17} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowCal(!showCal)}
                  className="ht-icon-btn"
                  style={
                    showCal
                      ? { background: 'var(--accent-soft)', color: 'var(--accent)', borderColor: 'var(--accent-border)' }
                      : undefined
                  }
                  title={t('today.calendar')}
                  aria-label={t('today.calendar')}
                >
                  <UiIcon name="calendar" size={17} />
                </button>
              </div>

              {/* Apple 双闭环：外环习惯完成率 / 内环今日专注时长 */}
              <div className="relative w-16 h-16 flex items-center justify-center">
                <svg width="68" height="68" viewBox="0 0 68 68" className="-rotate-90">
                  <circle cx="34" cy="34" r="28" fill="none" stroke="var(--surface-2)" strokeWidth="5.5" />
                  <circle
                    cx="34"
                    cy="34"
                    r="28"
                    fill="none"
                    stroke="var(--accent)"
                    strokeWidth="5.5"
                    strokeLinecap="round"
                    strokeDasharray={outerRingC}
                    strokeDashoffset={outerRingC * (1 - completionPct / 100)}
                    className="transition-all duration-500 ease-out"
                  />
                  <circle cx="34" cy="34" r="19" fill="none" stroke="var(--surface-2)" strokeWidth="5" />
                  <circle
                    cx="34"
                    cy="34"
                    r="19"
                    fill="none"
                    stroke="var(--green)"
                    strokeWidth="5"
                    strokeLinecap="round"
                    strokeDasharray={innerRingC}
                    strokeDashoffset={innerRingC * (1 - focusRingPct / 100)}
                    className="transition-all duration-500 ease-out"
                  />
                </svg>
                <span className="absolute ht-num text-[11px] font-bold" style={{ color: 'var(--text)' }}>
                  {completionPct}%
                </span>
              </div>
            </div>
          </div>

          {/* 轻盈一体化 7 天横向周历条 */}
          <div
            className="flex items-center gap-0.5 pt-2.5 border-t"
            style={{ borderColor: 'var(--border)' }}
          >
            <button
              type="button"
              onClick={() => shift(-1)}
              className="ht-icon-btn !w-7 !h-10 shrink-0"
              aria-label={t('today.prevDay')}
            >
              <UiIcon name="chevron-left" size={15} />
            </button>
            <div className="grid grid-cols-7 gap-1 flex-1">
              {weekStrip.map((day) => {
                const isSelected = day.ds === selectedDate;
                const isDayToday = day.ds === currentToday;
                return (
                  <button
                    key={day.ds}
                    type="button"
                    onClick={() => setSelectedDate(day.ds)}
                    className="flex flex-col items-center justify-center py-1.5 rounded-2xl transition-all"
                    style={
                      isSelected
                        ? {
                            background: 'var(--accent)',
                            color: 'var(--accent-fg)',
                            boxShadow: '0 4px 12px var(--accent-soft)',
                          }
                        : isDayToday
                          ? { background: 'var(--surface)', color: 'var(--text)', border: '1px solid var(--border-2)' }
                          : { color: 'var(--text-2)' }
                    }
                  >
                    <span className="text-[10px] leading-none opacity-75">{day.weekday}</span>
                    <span className="text-xs font-bold ht-num mt-1 leading-none">{day.dayNum}</span>
                    <span
                      className="w-1 h-1 rounded-full mt-1"
                      style={{
                        background:
                          day.ratio >= 1
                            ? isSelected
                              ? 'currentColor'
                              : 'var(--accent)'
                            : day.ratio > 0
                              ? isSelected
                                ? 'rgba(255,255,255,0.65)'
                                : 'var(--heat-2)'
                              : 'transparent',
                      }}
                    />
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => shift(1)}
              disabled={isToday}
              className={`ht-icon-btn !w-7 !h-10 shrink-0 ${isToday ? 'opacity-25' : ''}`}
              aria-label={t('today.nextDay')}
            >
              <UiIcon name="chevron-right" size={15} />
            </button>
          </div>
        </div>

        {/* 今日全部达成温柔庆祝条 */}
        {isAllDoneToday && (
          <div
            className="ht-card px-3.5 py-2.5 mb-3 flex items-center justify-center gap-1.5 text-xs font-semibold"
            style={{
              background: 'var(--accent-soft)',
              borderColor: 'var(--accent-border)',
              color: 'var(--accent)',
            }}
          >
            <UiIcon name="sparkles" size={14} />
            <span>{t('today.allDoneBanner')}</span>
          </div>
        )}

        {/* 仅在专注进行中展示实时专注状态条 */}
        {activePomo && (
          <button
            type="button"
            onClick={() => navigate('/pomodoro-timer')}
            className="w-full ht-card px-3.5 py-2.5 mb-3 flex items-center justify-between gap-2 text-left"
            style={{ background: 'var(--accent-soft)', borderColor: 'var(--accent-border)' }}
          >
            <span className="inline-flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--accent)' }}>
              <span className="w-2 h-2 rounded-full animate-pulse" style={{ background: 'var(--accent)' }} />
              <UiIcon name={activePomo.mode === 'stopwatch' ? 'stopwatch' : 'focus'} size={15} />
              <span className="ht-num text-sm">{activePomoLabel}</span>
            </span>
            <span className="text-[11px] font-semibold inline-flex items-center gap-0.5" style={{ color: 'var(--accent)' }}>
              {t('today.returnFocus')}
              <UiIcon name="chevron-right" size={14} />
            </span>
          </button>
        )}

        {/* 月历热力图 */}
        {showCal && (
          <div className="ht-card p-4 mb-3">
            <div className="flex items-center justify-between mb-2.5">
              <button onClick={() => shiftMonth(-1)} className="ht-icon-btn" aria-label={t('today.prevDay')}>
                <UiIcon name="chevron-left" size={16} />
              </button>
              <span className="text-sm font-semibold ht-num" style={{ color: 'var(--text)' }}>
                {formatYearMonth(calYear, calMon, lang)}
              </span>
              <button
                onClick={() => shiftMonth(1)}
                className={`ht-icon-btn ${calMonth >= currentToday.slice(0, 7) ? 'opacity-25' : ''}`}
                aria-label={t('today.nextDay')}
              >
                <UiIcon name="chevron-right" size={16} />
              </button>
            </div>
            <div className="grid grid-cols-7 mb-1.5">
              {calWeekdayLabels.map((w) => (
                <span key={w} className="text-center text-[10px] font-medium" style={{ color: 'var(--muted)' }}>{w}</span>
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
                const bg = ratio >= 1
                  ? 'var(--heat-4)'
                  : ratio >= 0.67
                    ? 'var(--heat-3)'
                    : ratio >= 0.34
                      ? 'var(--heat-2)'
                      : ratio > 0
                        ? 'var(--heat-1)'
                        : 'var(--heat-0)';
                const useAccentFg = ratio >= 0.67;
                return (
                  <button
                    key={d}
                    onClick={() => d <= currentToday && setSelectedDate(d)}
                    className={`h-8 rounded-lg flex items-center justify-center text-[11px] font-medium ht-num border ${
                      d > currentToday ? 'opacity-25' : ''
                    }`}
                    style={{
                      background: bg,
                      color: useAccentFg ? 'var(--accent-fg)' : 'var(--text)',
                      borderColor: d === selectedDate ? 'var(--text)' : d === currentToday ? 'var(--accent)' : 'transparent',
                    }}
                  >
                    {Number(d.slice(8))}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-end gap-1 mt-2.5">
              <span className="text-[10px]" style={{ color: 'var(--muted)' }}>{t('common.less')}</span>
              {['var(--heat-0)', 'var(--heat-1)', 'var(--heat-2)', 'var(--heat-3)', 'var(--heat-4)'].map((c) => (
                <span key={c} className="w-[10px] h-[10px] rounded-[2.5px]" style={{ background: c }} />
              ))}
              <span className="text-[10px]" style={{ color: 'var(--muted)' }}>{t('common.more')}</span>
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
          <div className="space-y-3.5">
            {scheduledHabits.length === 0 ? (
              <div className="ht-card p-6 text-center flex flex-col items-center">
                <div
                  className="w-12 h-12 rounded-2xl flex items-center justify-center mb-2.5"
                  style={{ background: 'var(--surface)', color: 'var(--accent)' }}
                >
                  <UiIcon name="leaf" size={22} />
                </div>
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
                        <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                          {group.label}
                        </span>
                        <span className="text-[11px] ht-num font-medium" style={{ color: 'var(--muted)' }}>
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
                  className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-medium transition-colors"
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
