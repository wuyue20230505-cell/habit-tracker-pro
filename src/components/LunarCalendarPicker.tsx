// 农历日历选择框：弹出农历月视图（初一~三十），点击日期直接选中
import { useState, useEffect } from 'react';
import { useI18n } from '../i18n';
import {
  lunarToSolar,
  solarToLunar,
  getLunarLeapMonth,
  getLunarMonthDays,
  getLunarMonthName,
  getLunarDayName,
} from '../utils/lunar';
import { getCalendarWeekdayLabels, getDayOfWeek, today as todayLocal } from '../utils/date';

const MIN_YEAR = 1900;
const MAX_YEAR = 2100;

interface Props {
  open: boolean;
  initialYear?: number;
  initialMonth?: number;
  initialIsLeap?: boolean;
  onClose: () => void;
  onSelect: (year: number, month: number, day: number, isLeap: boolean, solar: string) => void;
}

export default function LunarCalendarPicker({ open, initialYear, initialMonth, initialIsLeap, onClose, onSelect }: Props) {
  const { t, lang } = useI18n();
  const weekHeads = getCalendarWeekdayLabels('monday', lang);
  const [year, setYear] = useState(() => solarToLunar(todayLocal()).year);
  const [month, setMonth] = useState(1);
  const [isLeap, setIsLeap] = useState(false);

  // 打开时初始化到已选日期
  useEffect(() => {
    if (!open) return;
    setYear(initialYear || solarToLunar(todayLocal()).year);
    setMonth(initialMonth || 1);
    setIsLeap(!!initialIsLeap);
  }, [open, initialYear, initialMonth, initialIsLeap]);

  const leapMonth = getLunarLeapMonth(year);
  const days = getLunarMonthDays(year, month, isLeap);
  // 该月初一对应的公历日 → 计算星期偏移（周一起始）
  const firstSolar = lunarToSolar(year, month, 1, isLeap);
  const offset = firstSolar ? (getDayOfWeek(firstSolar) + 6) % 7 : 0;

  const changeMonth = (delta: number) => {
    if (isLeap) {
      setIsLeap(false);
      return;
    }
    let m = month + delta;
    let y = year;
    if (m < 1) { m = 12; y -= 1; }
    if (m > 12) { m = 1; y += 1; }
    setYear(Math.max(MIN_YEAR, Math.min(MAX_YEAR, y)));
    setMonth(m);
  };

  const changeYear = (delta: number) => {
    const y = Math.max(MIN_YEAR, Math.min(MAX_YEAR, year + delta));
    setYear(y);
    if (isLeap && getLunarLeapMonth(y) !== month) setIsLeap(false);
  };

  const handleDay = (day: number) => {
    const solar = lunarToSolar(year, month, day, isLeap);
    if (solar) onSelect(year, month, day, isLeap, solar);
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div
        className="rounded-2xl p-4 w-full max-w-sm shadow-2xl"
        style={{ background: 'var(--card)', border: '1px solid var(--border)', color: 'var(--text)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* 标题 */}
        <div className="flex items-center justify-between mb-3">
          <span className="text-base font-bold" style={{ color: 'var(--text)' }}>{t('lunarPicker.title')}</span>
          <button onClick={onClose} className="text-lg leading-none" style={{ color: 'var(--muted)' }}>✕</button>
        </div>

        {/* 年份导航 */}
        <div className="flex items-center justify-center gap-4 mb-2">
          <button
            type="button"
            onClick={() => changeYear(-1)}
            className="w-8 h-8 rounded-lg"
            style={{ background: 'var(--surface)', color: 'var(--text-2)' }}
          >
            ◀
          </button>
          <span className="text-sm font-medium" style={{ color: 'var(--text)' }}>{t('common.yearSuffix', { year })}</span>
          <button
            type="button"
            onClick={() => changeYear(1)}
            className="w-8 h-8 rounded-lg"
            style={{ background: 'var(--surface)', color: 'var(--text-2)' }}
          >
            ▶
          </button>
        </div>

        {/* 月份导航 + 闰月切换 */}
        <div className="flex items-center justify-center gap-4 mb-3">
          <button
            type="button"
            onClick={() => changeMonth(-1)}
            className="w-8 h-8 rounded-lg"
            style={{ background: 'var(--surface)', color: 'var(--text-2)' }}
          >
            ◀
          </button>
          <span className="text-sm font-medium" style={{ color: 'var(--text)' }}>
            {getLunarMonthName(month, isLeap)}
            {leapMonth === month && !isLeap && (
              <button
                type="button"
                onClick={() => setIsLeap(true)}
                className="ml-2 px-1.5 py-0.5 rounded text-xs"
                style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                {t('lunarPicker.hasLeap')}
              </button>
            )}
            {isLeap && (
              <button
                type="button"
                onClick={() => setIsLeap(false)}
                className="ml-2 px-1.5 py-0.5 rounded text-xs"
                style={{ background: 'var(--surface)', color: 'var(--muted)' }}
              >
                {t('lunarPicker.normalMonth')}
              </button>
            )}
          </span>
          <button
            type="button"
            onClick={() => changeMonth(1)}
            className="w-8 h-8 rounded-lg"
            style={{ background: 'var(--surface)', color: 'var(--text-2)' }}
          >
            ▶
          </button>
        </div>

        {/* 星期表头 */}
        <div className="grid grid-cols-7 mb-1">
          {weekHeads.map((w) => (
            <span key={w} className="text-center text-xs py-1" style={{ color: 'var(--muted)' }}>{w}</span>
          ))}
        </div>

        {/* 日期网格：农历日为主，公历日为辅 */}
        <div className="grid grid-cols-7 gap-1">
          {Array.from({ length: offset }).map((_, i) => <span key={`b${i}`} />)}
          {Array.from({ length: days }, (_, i) => i + 1).map((day) => {
            const solar = lunarToSolar(year, month, day, isLeap) || '';
            const isToday = solar === todayLocal();
            return (
              <button
                key={day}
                type="button"
                onClick={() => handleDay(day)}
                className="flex flex-col items-center py-1.5 rounded-lg transition-colors"
                style={
                  isToday
                    ? { background: 'var(--accent)', color: '#fff' }
                    : { background: 'var(--surface)', color: 'var(--text)' }
                }
              >
                <span className="text-sm">{getLunarDayName(day)}</span>
                <span className="text-[10px]" style={{ color: isToday ? 'rgba(255,255,255,0.8)' : 'var(--muted)' }}>
                  {solar ? solar.slice(5).replace('-', '/') : ''}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
