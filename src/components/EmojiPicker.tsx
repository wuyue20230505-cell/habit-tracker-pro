// 精简预设图标：养成好习惯与戒除目标完全区分，底层保持 Emoji 键值兼容，视觉升级为统一矢量图标

import { useI18n } from '../i18n';
import { HabitIcon } from './AppIcon';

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
  const isQuit = variant === 'quit';

  return (
    <div>
      {!hideLabel && (
        <label className="block text-sm font-medium text-[var(--text-2)] mb-2">
          {isQuit ? t('habitForm.quitIconLabel') : t('habitForm.iconLabel')}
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
              className="h-11 flex items-center justify-center rounded-xl border transition-all"
              style={
                selected
                  ? {
                      borderColor: isQuit ? 'var(--orange)' : 'var(--accent)',
                      background: isQuit ? 'rgba(234, 88, 12, 0.12)' : 'var(--accent-soft)',
                      color: isQuit ? 'var(--orange)' : 'var(--accent)',
                      transform: 'scale(1.04)',
                    }
                  : {
                      borderColor: 'var(--border)',
                      background: 'var(--surface)',
                      color: 'var(--text-2)',
                    }
              }
            >
              <HabitIcon emoji={e} size={20} />
            </button>
          );
        })}
      </div>
    </div>
  );
}
