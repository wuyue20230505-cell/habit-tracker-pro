// 月/日选择弹框（倒数日「每年」「每月」用）：
// 每年 = 月份网格 + 日期网格（公历 2 月最多 29 日，4/6/9/11 月最多 30 日）；每月 = 仅日期网格；支持公历/农历
import { useState, useEffect } from 'react';
import { useI18n } from '../i18n';
import { getMonthName } from '../utils/date';
import { getLunarMonthName, getLunarDayName } from '../utils/lunar';
import { maxSolarDayForMonth } from '../utils/countdown';

export type PickerKind = 'yearly' | 'monthly';
export type PickerCalendar = 'solar' | 'lunar';

interface Props {
  open: boolean;
  kind: PickerKind;
  calendar: PickerCalendar;
  month: number; // yearly 时使用
  day: number;
  preview: string; // 下次日期预览（表单实时计算）
  onClose: () => void;
  onSelect: (month: number, day: number) => void;
}

const SOLAR_MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);
const LUNAR_MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);
const LUNAR_DAYS = Array.from({ length: 30 }, (_, i) => i + 1);

export default function MonthDayPicker({ open, kind, calendar, month, day, preview, onClose, onSelect }: Props) {
  const { t, lang } = useI18n();
  const [curMonth, setCurMonth] = useState(month || 1);

  useEffect(() => {
    if (open) setCurMonth(month || 1);
  }, [open, month]);

  const months = calendar === 'solar' ? SOLAR_MONTHS : LUNAR_MONTHS;
  const maxDay = calendar === 'lunar'
    ? 30
    : kind === 'yearly'
      ? maxSolarDayForMonth(curMonth)
      : 31;
  const days = calendar === 'lunar'
    ? LUNAR_DAYS
    : Array.from({ length: maxDay }, (_, i) => i + 1);
  const monthLabel = (m: number) => (calendar === 'solar' ? getMonthName(m - 1, lang) : getLunarMonthName(m, false));
  const dayLabel = (d: number) => (calendar === 'solar' ? `${d}` : getLunarDayName(d));

  if (!open) return null;

  const calTag = calendar === 'lunar' ? t('monthDayPicker.lunarTag') : '';

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div
        className="rounded-2xl p-4 w-full max-w-sm shadow-2xl max-h-[85vh] overflow-y-auto"
        style={{ background: 'var(--card)', border: '1px solid var(--border)', color: 'var(--text)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* 标题 */}
        <div className="flex items-center justify-between mb-3">
          <span className="text-base font-bold" style={{ color: 'var(--text)' }}>
            {kind === 'yearly'
              ? t('monthDayPicker.yearlyTitle', { cal: calTag }).replace(/\s+/g, ' ').trim()
              : t('monthDayPicker.monthlyTitle', { cal: calTag }).replace(/\s+/g, ' ').trim()}
          </span>
          <button onClick={onClose} className="text-lg leading-none" style={{ color: 'var(--muted)' }}>✕</button>
        </div>

        {/* 月份网格（仅每年） */}
        {kind === 'yearly' && (
          <>
            <div className="grid grid-cols-4 gap-1.5 mb-3">
              {months.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setCurMonth(m)}
                  className={`py-1.5 rounded-lg text-sm transition-colors ${curMonth === m ? 'font-semibold' : ''}`}
                  style={
                    curMonth === m
                      ? { background: 'var(--accent)', color: '#fff' }
                      : { background: 'var(--surface)', color: 'var(--text-2)' }
                  }
                >
                  {monthLabel(m)}
                </button>
              ))}
            </div>
            <div className="text-xs mb-1.5" style={{ color: 'var(--muted)' }}>
              {t('monthDayPicker.selectDayInMonth', { month: monthLabel(curMonth) })}
            </div>
          </>
        )}

        {/* 日期网格 */}
        <div className="grid grid-cols-7 gap-1">
          {days.map((d) => {
            const selected = day === d && (kind === 'monthly' || curMonth === month);
            return (
              <button
                key={d}
                type="button"
                onClick={() => onSelect(curMonth, d)}
                className={`py-1.5 rounded-lg text-sm transition-colors ${selected ? 'font-semibold' : ''}`}
                style={
                  selected
                    ? { background: 'var(--accent)', color: '#fff' }
                    : { background: 'var(--surface)', color: 'var(--text-2)' }
                }
              >
                {dayLabel(d)}
              </button>
            );
          })}
        </div>

        {/* 下次日期预览 */}
        {preview && (
          <p className="text-xs mt-3 text-center" style={{ color: 'var(--muted)' }}>
            {t('monthDayPicker.nextPreview', { date: preview })}
          </p>
        )}
      </div>
    </div>
  );
}
