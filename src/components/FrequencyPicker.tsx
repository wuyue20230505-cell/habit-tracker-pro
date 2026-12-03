import { useEffect, useState } from 'react';
import type { Frequency, WeekStartDay } from '../types';
import { useI18n } from '../i18n';
import { getWeekdayOrder } from '../utils/date';
import {
  DEFAULT_WEEKDAYS,
  getWeekdaySingleLabel,
  normalizeWeekdays,
} from '../utils/habitSchedule';

interface Props {
  value: Frequency;
  onChange: (freq: Frequency) => void;
  excludeRest?: boolean;
  onExcludeRestChange?: (v: boolean) => void;
  weekStartsOn?: WeekStartDay;
}

export default function FrequencyPicker({
  value,
  onChange,
  excludeRest,
  onExcludeRestChange,
  weekStartsOn = 'monday',
}: Props) {
  const { t, lang, isEn } = useI18n();
  const maxCount = value.type === 'weekly' ? 7 : 30;
  const currentCount = value.type === 'weekly' || value.type === 'monthly' ? value.count : 1;
  const [countDraft, setCountDraft] = useState(String(currentCount));

  useEffect(() => {
    if (value.type === 'weekly' || value.type === 'monthly') {
      setCountDraft(String(currentCount));
    }
  }, [value.type, currentCount]);

  const commitCount = (rawText = countDraft) => {
    if (value.type !== 'weekly' && value.type !== 'monthly') return;
    const raw = Number(rawText);
    const clamped = Number.isFinite(raw) && raw >= 1
      ? Math.max(1, Math.min(maxCount, Math.round(raw)))
      : value.count;
    setCountDraft(String(clamped));
    if (clamped !== value.count) {
      onChange({ ...value, count: clamped });
    }
  };

  const stepCount = (delta: number) => {
    if (value.type !== 'weekly' && value.type !== 'monthly') return;
    const raw = Number(countDraft);
    const base = Number.isFinite(raw) && raw >= 1 ? Math.round(raw) : value.count;
    const next = Math.max(1, Math.min(maxCount, base + delta));
    setCountDraft(String(next));
    onChange({ ...value, count: next });
  };

  const selectedWeekdays = value.type === 'weekdays' ? normalizeWeekdays(value.days) : [];
  const weekdayOrder = getWeekdayOrder(weekStartsOn);

  const weekdayPresets: { label: string; days: number[] }[] = [
    { label: t('freq.presetWorkdays'), days: [1, 2, 3, 4, 5] },
    { label: t('freq.presetMwf'), days: [1, 3, 5] },
    { label: t('freq.presetTts'), days: [2, 4, 6] },
    { label: t('freq.presetWeekend'), days: [6, 0] },
  ];

  const toggleWeekday = (dow: number) => {
    if (value.type !== 'weekdays') return;
    const exists = selectedWeekdays.includes(dow);
    if (exists && selectedWeekdays.length <= 1) return; // 至少保留 1 天
    const next = exists
      ? selectedWeekdays.filter((d) => d !== dow)
      : normalizeWeekdays([...selectedWeekdays, dow]);
    onChange({ type: 'weekdays', days: next });
  };

  return (
    <div>
      <label className="block text-sm font-medium text-[var(--text-2)] mb-2">{t('freq.label')}</label>
      <div className="grid grid-cols-4 gap-1.5 mb-3">
        {([
          { type: 'daily' as const, label: t('freq.daily') },
          { type: 'weekdays' as const, label: t('freq.weekdays') },
          { type: 'weekly' as const, label: t('freq.weekly') },
          { type: 'monthly' as const, label: t('freq.monthly') },
        ]).map(({ type, label }) => (
          <button
            type="button"
            key={type}
            onClick={() => {
              if (type === 'daily') onChange({ type: 'daily' });
              else if (type === 'weekdays') {
                onChange({
                  type: 'weekdays',
                  days: value.type === 'weekdays' ? selectedWeekdays : [...DEFAULT_WEEKDAYS],
                });
              } else if (type === 'weekly') onChange({ type: 'weekly', count: 3 });
              else onChange({ type: 'monthly', count: 10 });
            }}
            className={`px-1 py-2 rounded-xl text-[11px] sm:text-xs font-medium border transition-colors whitespace-nowrap ${
              value.type === type
                ? 'bg-[var(--accent)] border-[var(--accent)] text-white shadow-sm'
                : 'bg-[var(--surface)] border-[var(--border-2)] text-[var(--text-2)] hover:bg-[var(--surface-2)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {value.type === 'weekdays' && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-7 gap-1.5">
            {weekdayOrder.map((dow) => {
              const active = selectedWeekdays.includes(dow);
              return (
                <button
                  key={dow}
                  type="button"
                  onClick={() => toggleWeekday(dow)}
                  className="h-9 rounded-xl text-[11px] font-semibold border transition-colors"
                  style={
                    active
                      ? { background: 'var(--accent)', borderColor: 'var(--accent)', color: '#fff' }
                      : { background: 'var(--surface)', borderColor: 'var(--border-2)', color: 'var(--text-2)' }
                  }
                >
                  {getWeekdaySingleLabel(dow, lang)}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {weekdayPresets.map((preset) => {
              const presetKey = normalizeWeekdays(preset.days).join(',');
              const curKey = selectedWeekdays.join(',');
              const active = presetKey === curKey;
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => onChange({ type: 'weekdays', days: normalizeWeekdays(preset.days) })}
                  className="text-[11px] px-2.5 py-1 rounded-full border transition-colors"
                  style={
                    active
                      ? { background: 'var(--accent-soft)', borderColor: 'var(--accent-border)', color: 'var(--accent)' }
                      : { background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--muted)' }
                  }
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-[var(--muted)]">
            {t('freq.weekdaysHint')}
          </p>
        </div>
      )}

      {(value.type === 'weekly' || value.type === 'monthly') && (
        <div className="flex items-center gap-2">
          <span className="text-xs text-[var(--muted)]">
            {value.type === 'weekly' ? t('freq.weeklyPrefix') : t('freq.monthlyPrefix')}
          </span>
          <button
            type="button"
            onClick={() => stepCount(-1)}
            className="w-8 h-8 rounded-lg border border-[var(--border-2)] bg-[var(--surface)] text-sm text-[var(--text)]"
          >
            −
          </button>
          <input
            type="text"
            inputMode="numeric"
            value={countDraft}
            onChange={(e) => {
              const cleaned = e.target.value.replace(/[^\d]/g, '').slice(0, 2);
              setCountDraft(cleaned);
              const parsed = Number(cleaned);
              if (cleaned && Number.isFinite(parsed) && parsed >= 1 && parsed <= maxCount) {
                onChange({ ...value, count: parsed });
              }
            }}
            onBlur={() => commitCount()}
            className="ht-input !w-16 !text-center !py-1.5"
          />
          <button
            type="button"
            onClick={() => stepCount(1)}
            className="w-8 h-8 rounded-lg border border-[var(--border-2)] bg-[var(--surface)] text-sm text-[var(--text)]"
          >
            +
          </button>
          <span className="text-xs text-[var(--muted)]">{t('freq.daysSuffix')}</span>
        </div>
      )}

      {/* 跳过开关：仅每天频率显示（英文模式展示 Skip Weekends，隐藏中国法定节假日） */}
      {value.type === 'daily' && onExcludeRestChange && (
        <label className="flex items-center gap-2 cursor-pointer mt-3 flex-wrap">
          <input
            type="checkbox"
            checked={excludeRest ?? false}
            onChange={(e) => onExcludeRestChange(e.target.checked)}
            className="w-4 h-4 accent-[var(--accent)]"
          />
          <span className="text-sm text-[var(--text-2)]">
            {isEn ? t('freq.skipWeekendsOnly') : t('freq.skipHolidaysWeekends')}
          </span>
          <span className="text-xs text-[var(--muted)]">{t('freq.skipHint')}</span>
        </label>
      )}
    </div>
  );
}
