// 年 / 月 / 日 选择弹框（与小程序 MonthDayPicker 的 date 模式一致）
// 顶部可整年切换，不用在原生日期控件里一个月一个月地划。

import { useEffect, useState } from 'react';
import { useI18n } from '../i18n';
import { getMonthName } from '../utils/date';

interface Props {
  open: boolean;
  title?: string;
  value: string;   // YYYY-MM-DD，空串时从 min/今天 开始
  min?: string;    // YYYY-MM-DD
  max?: string;    // YYYY-MM-DD
  onClose: () => void;
  onConfirm: (date: string) => void;
}

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function fmt(y: number, m: number, d: number): string {
  return `${y}-${pad(m)}-${pad(d)}`;
}

function parseDate(s?: string): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
  if (!match) return null;
  return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) };
}

function todayLocal(): string {
  const d = new Date();
  return fmt(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

function daysInMonth(y: number, m: number): number {
  return new Date(y, m, 0).getDate();
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

export default function DatePicker({ open, title, value, min, max, onClose, onConfirm }: Props) {
  const { t, lang } = useI18n();
  const currentYear = new Date().getFullYear();
  const minParts = parseDate(min);
  const maxParts = parseDate(max);
  const yearMin = minParts?.y ?? currentYear - 100;
  const yearMax = maxParts?.y ?? currentYear + 100;

  const [year, setYear] = useState(currentYear);
  const [month, setMonth] = useState(1);
  const [day, setDay] = useState(1);

  useEffect(() => {
    if (!open) return;
    const seed = parseDate(value) || minParts || parseDate(todayLocal())!;
    setYear(clamp(seed.y, yearMin, yearMax));
    setMonth(seed.m);
    setDay(seed.d);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, value, min, max]);

  if (!open) return null;

  const maxDay = daysInMonth(year, month);
  const selected = fmt(year, month, Math.min(day, maxDay));
  const outOfRange = (!!min && selected < min) || (!!max && selected > max);

  const pickYear = (delta: number) => {
    const nextYear = clamp(year + delta, yearMin, yearMax);
    setYear(nextYear);
    setDay((d) => Math.min(d, daysInMonth(nextYear, month)));
  };

  const pickMonth = (m: number) => {
    setMonth(m);
    setDay((d) => Math.min(d, daysInMonth(year, m)));
  };

  const monthDisabled = (m: number): boolean => {
    const start = fmt(year, m, 1);
    const end = fmt(year, m, daysInMonth(year, m));
    return (!!min && end < min) || (!!max && start > max);
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-2xl p-4 shadow-2xl max-h-[85vh] overflow-y-auto"
        style={{ background: 'var(--card)', border: '1px solid var(--border)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-3">
          <button type="button" onClick={onClose} className="text-sm px-1 py-1" style={{ color: 'var(--muted)' }}>
            {t('common.cancel')}
          </button>
          <span className="text-base font-bold" style={{ color: 'var(--text)' }}>
            {title || t('datePicker.title')}
          </span>
          <button
            type="button"
            disabled={outOfRange}
            onClick={() => onConfirm(selected)}
            className="text-sm font-semibold px-1 py-1 disabled:opacity-30"
            style={{ color: 'var(--accent)' }}
          >
            {t('common.ok')}
          </button>
        </div>

        {/* 年份整年切换 */}
        <div className="flex items-center justify-center gap-4 mb-3">
          <button
            type="button"
            onClick={() => pickYear(-1)}
            disabled={year <= yearMin}
            className="text-2xl px-3 leading-none disabled:opacity-20"
            style={{ color: 'var(--muted)' }}
            aria-label={t('datePicker.prevYear')}
          >
            ‹
          </button>
          <span className="text-base font-semibold tabular-nums" style={{ color: 'var(--text)' }}>
            {t('common.yearSuffix', { year })}
          </span>
          <button
            type="button"
            onClick={() => pickYear(1)}
            disabled={year >= yearMax}
            className="text-2xl px-3 leading-none disabled:opacity-20"
            style={{ color: 'var(--muted)' }}
            aria-label={t('datePicker.nextYear')}
          >
            ›
          </button>
        </div>

        {/* 月份网格 */}
        <div className="grid grid-cols-4 gap-1.5 mb-3">
          {MONTHS.map((m) => (
            <button
              key={m}
              type="button"
              disabled={monthDisabled(m)}
              onClick={() => pickMonth(m)}
              className={`py-2 rounded-lg text-sm transition-colors disabled:opacity-25 ${
                month === m ? 'font-semibold' : ''
              }`}
              style={
                month === m
                  ? { background: 'var(--accent)', color: '#fff' }
                  : { color: 'var(--text-2)', background: 'var(--surface)' }
              }
            >
              {getMonthName(m - 1, lang)}
            </button>
          ))}
        </div>

        {/* 日期网格 */}
        <div className="grid grid-cols-7 gap-1">
          {Array.from({ length: maxDay }, (_, i) => i + 1).map((d) => {
            const ds = fmt(year, month, d);
            const disabled = (!!min && ds < min) || (!!max && ds > max);
            return (
              <button
                key={d}
                type="button"
                disabled={disabled}
                onClick={() => setDay(d)}
                className={`h-9 rounded-lg text-sm transition-colors disabled:opacity-25 ${
                  day === d ? 'font-semibold' : ''
                }`}
                style={
                  day === d
                    ? { background: 'var(--accent)', color: '#fff' }
                    : { color: 'var(--text-2)', background: 'var(--surface)' }
                }
              >
                {d}
              </button>
            );
          })}
        </div>

        <p className="text-[11px] mt-3 text-center" style={{ color: 'var(--muted-2)' }}>
          {t('datePicker.selected', { date: selected })}
        </p>
      </div>
    </div>
  );
}
