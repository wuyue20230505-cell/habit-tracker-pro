// 精简预设图标：养成好习惯与戒除目标完全区分，每个图标带清晰框线

import { useI18n } from '../i18n';

export type EmojiVariant = 'habit' | 'build' | 'quit';

// 养成好习惯 / 养成型目标（18 个，正向行为与成长）
export const BUILD_EMOJIS = [
  '💪', '🏃', '🧘', '💧', '🥗', '🌅',
  '📚', '✍️', '💻', '🧠', '🎨', '🎵',
  '💰', '🧹', '🛏️', '🎯', '🌱', '⭐',
];

// 限额戒除 / 连续戒除目标（18 个，与养成完全区分，聚焦常见戒除场景）
export const QUIT_EMOJIS = [
  '🚫', '🚭', '🍺', '🍷', '🧋', '🥤',
  '🍰', '🍟', '🍫', '🍜', '📱', '🎮',
  '📺', '🌙', '💤', '🛒', '💸', '☕',
];

export function getEmojisForVariant(variant: EmojiVariant): string[] {
  return variant === 'quit' ? QUIT_EMOJIS : BUILD_EMOJIS;
}

interface Props {
  value: string;
  onChange: (emoji: string) => void;
  variant?: EmojiVariant;
  hideLabel?: boolean;
}

export default function EmojiPicker({ value, onChange, variant = 'habit', hideLabel = false }: Props) {
  const { t } = useI18n();
  const emojis = getEmojisForVariant(variant);
  return (
    <div>
      {!hideLabel && (
        <label className="block text-sm font-medium text-[var(--text-2)] mb-2">
          {variant === 'quit' ? t('habitForm.quitIconLabel') : t('habitForm.iconLabel')}
        </label>
      )}
      <div className="grid grid-cols-6 gap-2">
        {emojis.map((e) => {
          const selected = value === e;
          return (
            <button
              key={e}
              type="button"
              onClick={() => onChange(e)}
              className={`h-11 flex items-center justify-center text-xl rounded-xl border transition-all ${
                selected
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] ring-2 ring-[var(--accent)]/35 scale-105 shadow-sm'
                  : 'border-[var(--border-2)] bg-[var(--surface)] hover:bg-[var(--surface-2)]'
              }`}
            >
              {e}
            </button>
          );
        })}
      </div>
    </div>
  );
}
