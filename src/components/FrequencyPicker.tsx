import type { Frequency } from '../types';

interface Props {
  value: Frequency;
  onChange: (freq: Frequency) => void;
  excludeRest?: boolean;
  onExcludeRestChange?: (v: boolean) => void;
}

export default function FrequencyPicker({ value, onChange, excludeRest, onExcludeRestChange }: Props) {
  return (
    <div>
      <label className="block text-sm font-medium text-[var(--text-2)] mb-2">频率</label>
      <div className="grid grid-cols-3 gap-2 mb-3">
        {([
          { type: 'daily' as const, label: '每天' },
          { type: 'weekly' as const, label: '每周' },
          { type: 'monthly' as const, label: '每月' },
        ]).map(({ type, label }) => (
          <button
            type="button"
            key={type}
            onClick={() => {
              if (type === 'daily') onChange({ type: 'daily' });
              else if (type === 'weekly') onChange({ type: 'weekly', count: 3 });
              else onChange({ type: 'monthly', count: 10 });
            }}
            className={`px-3 py-2 rounded-xl text-sm font-medium border transition-colors ${
              value.type === type
                ? 'bg-[var(--accent)] border-[var(--accent)] text-white shadow-sm'
                : 'bg-[var(--surface)] border-[var(--border-2)] text-[var(--text-2)] hover:bg-[var(--surface-2)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {(value.type === 'weekly' || value.type === 'monthly') && (
        <div className="flex items-center gap-2">
          <span className="text-xs text-[var(--muted)]">
            {value.type === 'weekly' ? '每周' : '每月'}
          </span>
          <button
            type="button"
            onClick={() => onChange({ ...value, count: Math.max(1, value.count - 1) })}
            className="w-8 h-8 rounded-lg border border-[var(--border-2)] bg-[var(--surface)] text-sm text-[var(--text)]"
          >
            −
          </button>
          <input
            type="number"
            value={value.count}
            onChange={(e) =>
              onChange({
                ...value,
                count: Math.max(1, Math.min(value.type === 'weekly' ? 7 : 30, Number(e.target.value))),
              })
            }
            className="ht-input !w-16 !text-center !py-1.5"
            min={1}
            max={value.type === 'weekly' ? 7 : 30}
          />
          <button
            type="button"
            onClick={() =>
              onChange({
                ...value,
                count: Math.min(value.type === 'weekly' ? 7 : 30, value.count + 1),
              })
            }
            className="w-8 h-8 rounded-lg border border-[var(--border-2)] bg-[var(--surface)] text-sm text-[var(--text)]"
          >
            +
          </button>
          <span className="text-xs text-[var(--muted)]">天</span>
        </div>
      )}

      {/* 跳过开关：仅每天频率显示（每周/每月不需要） */}
      {value.type === 'daily' && onExcludeRestChange && (
        <label className="flex items-center gap-2 cursor-pointer mt-3">
          <input
            type="checkbox"
            checked={excludeRest ?? false}
            onChange={(e) => onExcludeRestChange(e.target.checked)}
            className="w-4 h-4 accent-indigo-500"
          />
          <span className="text-sm text-[var(--text-2)]">跳过法定节假日和周末</span>
          <span className="text-xs text-[var(--muted)]">跳过日不中断连续</span>
        </label>
      )}
    </div>
  );
}
