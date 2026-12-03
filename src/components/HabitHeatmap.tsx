// 习惯全年 365 天 GitHub 风格热力图组件（支持点选任意一天查看/补卡/写笔记）

import { useEffect, useMemo, useRef } from 'react';
import type { Checkin, Habit, WeekStartDay } from '../types';
import { useI18n } from '../i18n';
import { normalizeHabitColor } from '../utils/colors';
import { getCalendarWeekdayLabels } from '../utils/date';
import { buildYearHeatmapData, type HeatmapCell } from '../utils/heatmap';

interface Props {
  habit: Habit;
  checkins: Checkin[];
  todayStr: string;
  selectedDate: string;
  onSelectDate: (date: string) => void;
  weekStartsOn?: WeekStartDay;
}

const CELL_BG_ALPHA: Record<1 | 2 | 3 | 4, string> = {
  1: '45',
  2: '7d',
  3: 'ba',
  4: 'ff',
};

function cellStyle(cell: HeatmapCell, habitHex: string, isSelected: boolean): React.CSSProperties {
  const base: React.CSSProperties = {
    outline: isSelected ? '2px solid var(--text)' : cell.isToday ? '1.5px solid var(--accent)' : undefined,
    outlineOffset: isSelected ? '1px' : undefined,
  };

  if (cell.isFuture) {
    return { ...base, background: 'var(--surface)', opacity: 0.28 };
  }
  if (cell.skipped) {
    return {
      ...base,
      background: 'rgba(245, 158, 11, 0.28)',
      border: '1px dashed #f59e0b',
    };
  }
  if (cell.level === 0) {
    return { ...base, background: 'var(--surface-2)' };
  }
  return {
    ...base,
    background: `${habitHex}${CELL_BG_ALPHA[cell.level]}`,
  };
}

export default function HabitHeatmap({
  habit,
  checkins,
  todayStr,
  selectedDate,
  onSelectDate,
  weekStartsOn = 'monday',
}: Props) {
  const { t, lang, isEn } = useI18n();
  const scrollRef = useRef<HTMLDivElement>(null);
  const habitHex = normalizeHabitColor(habit.color);

  const data = useMemo(
    () => buildYearHeatmapData(habit, checkins, todayStr, weekStartsOn, lang),
    [habit, checkins, todayStr, weekStartsOn, lang],
  );

  const weekdayLabels = useMemo(
    () => getCalendarWeekdayLabels(weekStartsOn, lang),
    [weekStartsOn, lang],
  );

  // 默认滚动到最右侧（最近几个月），切换习惯或周起始日时也保持对齐最新列
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const rafId = window.requestAnimationFrame(() => {
      el.scrollLeft = el.scrollWidth;
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [habit.id, weekStartsOn]);

  const monthByWeek = useMemo(() => {
    const map = new Map<number, string>();
    for (const m of data.monthLabels) {
      map.set(m.weekIndex, m.label);
    }
    return map;
  }, [data.monthLabels]);

  return (
    <div>
      <div className="flex items-center justify-between mb-2 gap-2">
        <h2 className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
          {t('heatmap.title')}
        </h2>
        <span className="text-[11px] truncate" style={{ color: 'var(--muted)' }}>
          {t('heatmap.hint')}
        </span>
      </div>

      <div className="flex items-start gap-1.5">
        {/* 左侧星期轴 */}
        <div className="flex flex-col gap-[3px] pt-[20px] shrink-0 select-none">
          {weekdayLabels.map((lbl, idx) => (
            <span
              key={`${lbl}-${idx}`}
              className={`h-3.5 leading-[14px] text-[9px] text-center ${isEn ? 'w-5' : 'w-3.5'}`}
              style={{ color: idx % 2 === 0 ? 'var(--muted)' : 'transparent' }}
            >
              {lbl}
            </span>
          ))}
        </div>

        {/* 横向可滚动 53 周网格 */}
        <div ref={scrollRef} className="overflow-x-auto pb-1.5 flex-1">
          <div className="inline-flex gap-[3px] px-0.5 pt-0.5 pr-4">
            {data.weeks.map((week, wIdx) => {
              const monthLabel = monthByWeek.get(wIdx);
              return (
                <div key={week[0].date} className="flex flex-col gap-[3px]">
                  <div className="h-[15px] text-[9px] leading-[15px] whitespace-nowrap overflow-visible" style={{ color: 'var(--muted)' }}>
                    {monthLabel || ''}
                  </div>
                  {week.map((cell) => {
                    const isSelected = cell.date === selectedDate;
                    const statusText = cell.isFuture
                      ? t('heatmap.statusFuture')
                      : cell.skipped
                        ? t('heatmap.statusSkipped')
                        : cell.count > 0
                          ? t('heatmap.statusChecked', { count: cell.count, goal: cell.goal })
                          : t('heatmap.statusNone');
                    return (
                      <button
                        key={cell.date}
                        type="button"
                        disabled={cell.isFuture}
                        onClick={() => !cell.isFuture && onSelectDate(cell.date)}
                        title={`${cell.date} · ${statusText}${cell.notes.length > 0 ? t('heatmap.noteTooltip', { note: cell.notes[0] }) : ''}`}
                        aria-label={`${cell.date} ${statusText}`}
                        className="relative w-3.5 h-3.5 rounded-[3px] p-0 flex items-center justify-center shrink-0 transition-transform"
                        style={cellStyle(cell, habitHex, isSelected)}
                      >
                        {cell.notes.length > 0 && !cell.isFuture && (
                          <span
                            className="w-1.5 h-1.5 rounded-full"
                            style={{
                              background: cell.level >= 3 ? 'rgba(255,255,255,0.92)' : 'var(--text)',
                            }}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* 底部图例 */}
      <div className="flex flex-wrap items-center justify-between gap-2 mt-2 pt-2 border-t border-[var(--border)]">
        <div className="text-[10px]" style={{ color: 'var(--muted)' }}>
          {data.activeDaysCount === 1
            ? t('heatmap.activeSummaryOne')
            : t('heatmap.activeSummary', { count: data.activeDaysCount })}
          {data.skippedDaysCount > 0 ? t('heatmap.skippedSummary', { count: data.skippedDaysCount }) : ''}
        </div>
        <div className="flex items-center gap-1.5 text-[10px]" style={{ color: 'var(--muted)' }}>
          <span className="inline-flex items-center gap-1 mr-1">
            <span
              className="w-2.5 h-2.5 rounded-[2px] inline-block"
              style={{ background: 'rgba(245, 158, 11, 0.28)', border: '1px dashed #f59e0b' }}
            />
            {t('heatmap.leaveLegend')}
          </span>
          <span>{t('common.less')}</span>
          <span className="w-2.5 h-2.5 rounded-[2px]" style={{ background: 'var(--surface-2)' }} />
          {([1, 2, 3, 4] as const).map((lvl) => (
            <span
              key={lvl}
              className="w-2.5 h-2.5 rounded-[2px]"
              style={{ background: `${habitHex}${CELL_BG_ALPHA[lvl]}` }}
            />
          ))}
          <span>{t('common.more')}</span>
        </div>
      </div>
    </div>
  );
}
