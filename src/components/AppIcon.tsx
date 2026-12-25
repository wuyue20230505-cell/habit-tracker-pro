// 统一双色（Duotone）矢量图标系统（零外部依赖，1.8px 精密描边 + 半透明内层体积感 + 兼容历史 Emoji）

import type { ReactNode } from 'react';
import type { SoundscapeType } from '../utils/audio';

export type UiIconName =
  | 'checkin'
  | 'habits'
  | 'goals'
  | 'countdowns'
  | 'stats'
  | 'focus'
  | 'stopwatch'
  | 'share'
  | 'feedback'
  | 'settings'
  | 'calendar'
  | 'layers'
  | 'list'
  | 'check'
  | 'more'
  | 'undo'
  | 'shield'
  | 'note'
  | 'flame'
  | 'clock'
  | 'bell'
  | 'chevron-left'
  | 'chevron-right'
  | 'trophy'
  | 'gem'
  | 'award'
  | 'cloud'
  | 'lock'
  | 'leaf'
  | 'plus'
  | 'arrow-up'
  | 'arrow-down'
  | 'trash'
  | 'archive'
  | 'edit'
  | 'headphones'
  | 'stop'
  | 'replace'
  | 'pin'
  | 'eye'
  | 'eye-off'
  | 'camera'
  | 'sparkles'
  | 'heart'
  | 'chevron-up'
  | 'chevron-down'
  | 'sun';

interface UiIconProps {
  name: UiIconName;
  size?: number;
  className?: string;
  strokeWidth?: number;
}

function Svg({
  size = 18,
  strokeWidth = 1.8,
  className = '',
  children,
}: {
  size?: number;
  strokeWidth?: number;
  className?: string;
  children: ReactNode;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export function UiIcon({ name, size = 18, className = '', strokeWidth = 1.8 }: UiIconProps) {
  switch (name) {
    case 'checkin':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <circle cx="12" cy="12" r="9" fill="currentColor" fillOpacity="0.12" />
          <path d="m8.5 12.2 2.4 2.4 4.8-5.2" />
        </Svg>
      );
    case 'habits':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <rect x="4" y="4" width="6.5" height="6.5" rx="1.6" fill="currentColor" fillOpacity="0.14" />
          <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.6" />
          <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.6" />
          <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.6" fill="currentColor" fillOpacity="0.14" />
        </Svg>
      );
    case 'goals':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <circle cx="12" cy="12" r="9" fill="currentColor" fillOpacity="0.1" />
          <circle cx="12" cy="12" r="5" />
          <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
        </Svg>
      );
    case 'countdowns':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" fill="currentColor" fillOpacity="0.1" />
          <path d="M8 3v4M16 3v4M3.5 10h17" />
          <path d="M9.5 14.5h5" />
        </Svg>
      );
    case 'stats':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <path d="M4.5 19.5h15" />
          <rect x="6" y="11" width="3" height="5.5" rx="0.8" fill="currentColor" fillOpacity="0.18" />
          <rect x="10.5" y="6.5" width="3" height="10" rx="0.8" fill="currentColor" fillOpacity="0.28" />
          <rect x="15" y="9" width="3" height="7.5" rx="0.8" fill="currentColor" fillOpacity="0.18" />
        </Svg>
      );
    case 'focus':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <circle cx="12" cy="13" r="8" fill="currentColor" fillOpacity="0.12" />
          <path d="M12 9v4l2.5 1.5" />
          <path d="M9.5 3h5" />
        </Svg>
      );
    case 'stopwatch':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <circle cx="12" cy="13.5" r="7.5" fill="currentColor" fillOpacity="0.12" />
          <path d="M12 10v3.5l2 2" />
          <path d="M10 3h4M17.5 7.5 19 6" />
        </Svg>
      );
    case 'share':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <path d="M12 3.5v11" />
          <path d="m8 7.5 4-4 4 4" />
          <path d="M5 13.5v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" />
        </Svg>
      );
    case 'feedback':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <path d="M4.5 6.5A2.5 2.5 0 0 1 7 4h10a2.5 2.5 0 0 1 2.5 2.5v7A2.5 2.5 0 0 1 17 16h-5.5L7 20v-4A2.5 2.5 0 0 1 4.5 13.5z" fill="currentColor" fillOpacity="0.12" />
        </Svg>
      );
    case 'settings':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <circle cx="12" cy="12" r="3" fill="currentColor" fillOpacity="0.18" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </Svg>
      );
    case 'calendar':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <rect x="3.5" y="4.5" width="17" height="16" rx="2.5" fill="currentColor" fillOpacity="0.1" />
          <path d="M8 2.5v4M16 2.5v4M3.5 9.5h17" />
        </Svg>
      );
    case 'layers':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <path d="m12 3.5 8.5 4.5-8.5 4.5L3.5 8z" fill="currentColor" fillOpacity="0.14" />
          <path d="m3.5 12.5 8.5 4.5 8.5-4.5" />
          <path d="m3.5 16.5 8.5 4.5 8.5-4.5" />
        </Svg>
      );
    case 'list':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <path d="M8.5 6.5h11M8.5 12h11M8.5 17.5h11" />
          <circle cx="4.5" cy="6.5" r="1.2" fill="currentColor" stroke="none" />
          <circle cx="4.5" cy="12" r="1.2" fill="currentColor" stroke="none" />
          <circle cx="4.5" cy="17.5" r="1.2" fill="currentColor" stroke="none" />
        </Svg>
      );
    case 'check':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <path d="m5 12.5 4.5 4.5L19 7.5" />
        </Svg>
      );
    case 'more':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <circle cx="6" cy="12" r="1.4" fill="currentColor" stroke="none" />
          <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
          <circle cx="18" cy="12" r="1.4" fill="currentColor" stroke="none" />
        </Svg>
      );
    case 'undo':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <path d="M9 7H4v5" />
          <path d="M4.5 11.5A7.5 7.5 0 1 1 7 18" />
        </Svg>
      );
    case 'shield':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <path d="M12 3.5 5 6.5v5.2c0 4.4 3 7.7 7 8.8 4-1.1 7-4.4 7-8.8V6.5z" fill="currentColor" fillOpacity="0.16" />
        </Svg>
      );
    case 'note':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <path d="M12 20h7.5" />
          <path d="M16.5 3.8a2.1 2.1 0 0 1 3 3L8.2 18.1 4 19.3l1.2-4.2z" fill="currentColor" fillOpacity="0.14" />
        </Svg>
      );
    case 'flame':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <path d="M12.5 3c.5 3.2-2.2 4.8-2.2 7.2 0 1.4 1 2.3 2.2 2.3 1.4 0 2.5-1.2 2.5-3.2 2.3 1.5 3.5 3.7 3.5 6.2a6.5 6.5 0 1 1-13 0c0-3.2 2-6 4.5-8.5.7-.7 1.7-2.2 2.5-4z" fill="currentColor" fillOpacity="0.18" />
        </Svg>
      );
    case 'clock':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <circle cx="12" cy="12" r="8.5" fill="currentColor" fillOpacity="0.1" />
          <path d="M12 7.5V12l3 2" />
        </Svg>
      );
    case 'bell':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <path d="M6 10a6 6 0 1 1 12 0c0 4.5 2 6 2 6H4s2-1.5 2-6" fill="currentColor" fillOpacity="0.14" />
          <path d="M10.2 19.5a2 2 0 0 0 3.6 0" />
        </Svg>
      );
    case 'chevron-left':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <path d="m14.5 6-6 6 6 6" />
        </Svg>
      );
    case 'chevron-right':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <path d="m9.5 6 6 6-6 6" />
        </Svg>
      );
    case 'trophy':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <path d="M8 20h8M12 16v4" />
          <path d="M7 4h10v5a5 5 0 0 1-10 0z" fill="currentColor" fillOpacity="0.16" />
          <path d="M7 6H4.5a2 2 0 0 0 0 4H7M17 6h2.5a2 2 0 0 1 0 4H17" />
        </Svg>
      );
    case 'gem':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <path d="M6.5 4.5h11L21 9.5l-9 10.5L3 9.5z" fill="currentColor" fillOpacity="0.16" />
          <path d="M3 9.5h18M9 4.5l3 15.5 3-15.5" />
        </Svg>
      );
    case 'award':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <circle cx="12" cy="9" r="5.5" fill="currentColor" fillOpacity="0.16" />
          <path d="m8.5 13.5-1.5 7 5-2.5 5 2.5-1.5-7" />
        </Svg>
      );
    case 'cloud':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <path d="M7 18.5h10.5a4 4 0 0 0 .8-7.9A5.5 5.5 0 0 0 7.7 8.8 4.2 4.2 0 0 0 7 18.5z" fill="currentColor" fillOpacity="0.14" />
        </Svg>
      );
    case 'lock':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <rect x="5" y="10.5" width="14" height="9.5" rx="2" fill="currentColor" fillOpacity="0.14" />
          <path d="M8.5 10.5V7.5a3.5 3.5 0 1 1 7 0v3" />
        </Svg>
      );
    case 'leaf':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <path d="M19 5c-6.5 0-12 3.5-13 11 4.5 1 10-1 12-5.5A12 12 0 0 0 19 5z" fill="currentColor" fillOpacity="0.16" />
          <path d="M5 19c2-3.5 5.5-6.5 10-8.5" />
        </Svg>
      );
    case 'plus':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <path d="M12 5v14M5 12h14" />
        </Svg>
      );
    case 'arrow-up':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <path d="M12 19V5M6 11l6-6 6 6" />
        </Svg>
      );
    case 'arrow-down':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <path d="M12 5v14M6 13l6 6 6-6" />
        </Svg>
      );
    case 'trash':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <path d="M4.5 6.5h15M9.5 4h5M7 6.5l1 13h8l1-13" />
        </Svg>
      );
    case 'archive':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <rect x="3.5" y="4.5" width="17" height="4" rx="1" fill="currentColor" fillOpacity="0.14" />
          <path d="M5.5 8.5v10a1.5 1.5 0 0 0 1.5 1.5h10a1.5 1.5 0 0 0 1.5-1.5v-10M10 13h4" />
        </Svg>
      );
    case 'edit':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <path d="M15.5 4.5a2.1 2.1 0 0 1 3 3L8.5 17.5l-4 1 1-4z" fill="currentColor" fillOpacity="0.14" />
        </Svg>
      );
    case 'headphones':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <path d="M4 13a8 8 0 0 1 16 0" />
          <rect x="3.5" y="13" width="3.5" height="6.5" rx="1.5" fill="currentColor" fillOpacity="0.18" />
          <rect x="17" y="13" width="3.5" height="6.5" rx="1.5" fill="currentColor" fillOpacity="0.18" />
        </Svg>
      );
    case 'stop':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <rect x="6" y="6" width="12" height="12" rx="2.5" fill="currentColor" fillOpacity="0.2" />
        </Svg>
      );
    case 'replace':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <path d="M17 4.5 20 7.5 17 10.5" />
          <path d="M4 11V9.5a2 2 0 0 1 2-2h14" />
          <path d="M7 19.5 4 16.5 7 13.5" />
          <path d="M20 13v1.5a2 2 0 0 1-2 2H4" />
        </Svg>
      );
    case 'pin':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <path d="M12 17v5M8.5 4.5h7l-1 5.5 2.5 3H7l2.5-3z" fill="currentColor" fillOpacity="0.18" />
        </Svg>
      );
    case 'eye':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" fill="currentColor" fillOpacity="0.1" />
          <circle cx="12" cy="12" r="3" fill="currentColor" fillOpacity="0.18" />
        </Svg>
      );
    case 'eye-off':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
          <path d="M10.7 5.1A10.4 10.4 0 0 1 12 5c6.5 0 10 7 10 7a13 13 0 0 1-1.7 2.7" />
          <path d="M6.6 6.6A13.5 13.5 0 0 0 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6" />
          <path d="M2 2 22 22" />
        </Svg>
      );
    case 'camera':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h2L10 4h4l1.5 2h2A2.5 2.5 0 0 1 20 8.5v9A2.5 2.5 0 0 1 17.5 20h-11A2.5 2.5 0 0 1 4 17.5z" fill="currentColor" fillOpacity="0.12" />
          <circle cx="12" cy="12.5" r="3.5" fill="currentColor" fillOpacity="0.18" />
        </Svg>
      );
    case 'sparkles':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <path d="m12 3 1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7z" fill="currentColor" fillOpacity="0.16" />
          <path d="M18.5 17.5 19.3 20l2.5.8-2.5.8-.8 2.5-.8-2.5-2.5-.8 2.5-.8z" strokeWidth={1.5} />
        </Svg>
      );
    case 'heart':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <path d="M12 20s-7-4.4-8.8-9C2 7.8 4 4.5 7.5 4.5c2 0 3.5 1.1 4.5 2.6 1-1.5 2.5-2.6 4.5-2.6 3.5 0 5.5 3.3 4.3 6.5-1.8 4.6-8.8 9-8.8 9Z" fill="currentColor" fillOpacity="0.18" />
        </Svg>
      );
    case 'chevron-up':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <path d="m6 14.5 6-6 6 6" />
        </Svg>
      );
    case 'chevron-down':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <path d="m6 9.5 6 6 6-6" />
        </Svg>
      );
    case 'sun':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <circle cx="12" cy="12" r="4" fill="currentColor" fillOpacity="0.18" />
          <path d="M12 3v2M12 19v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M3 12h2M19 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
        </Svg>
      );
  }
}

/** 为 36 个语义图标配一组精致耐看的宝石色调（浅/深双色模式均清晰） */
export function getHabitIconTint(emoji: string): string {
  switch (emoji) {
    case '💧':
    case '💻':
      return '#0ea5e9';
    case '🏃':
    case '💪':
    case '🌅':
      return '#f97316';
    case '🧘':
    case '🥗':
    case '🌱':
    case '🌿':
      return '#10b981';
    case '📚':
    case '✍️':
    case '🧠':
      return '#8b5cf6';
    case '🎨':
    case '🎵':
      return '#ec4899';
    case '💰':
    case '⭐':
      return '#eab308';
    case '🛏️':
    case '🧹':
    case '🎯':
      return '#6366f1';
    // 戒除类：克制的玫瑰红与琥珀色
    case '🚫':
    case '🚭':
    case '🍺':
    case '🍷':
    case '📱':
    case '🎮':
      return '#e11d48';
    case '🧋':
    case '🥤':
    case '🍰':
    case '🍟':
    case '🍫':
    case '🍜':
    case '☕':
      return '#d97706';
    case '📺':
    case '🌙':
    case '💤':
    case '🛒':
    case '💸':
      return '#f43f5e';
    default:
      return 'var(--accent)';
  }
}

/** 36 个预设 Emoji（18 养成 + 18 戒除）的双色矢量图标映射，底层数据 100% 兼容 */
function renderHabitVector(emoji: string, size: number) {
  const sw = 1.8;
  switch (emoji) {
    case '💪':
      return (
        <Svg size={size} strokeWidth={sw}>
          <rect x="5" y="8.5" width="3" height="7" rx="1" fill="currentColor" fillOpacity="0.2" />
          <rect x="16" y="8.5" width="3" height="7" rx="1" fill="currentColor" fillOpacity="0.2" />
          <path d="M3 10.5v3M21 10.5v3M8 12h8" />
        </Svg>
      );
    case '🏃':
      return (
        <Svg size={size} strokeWidth={sw}>
          <circle cx="15" cy="5.5" r="2" fill="currentColor" fillOpacity="0.22" />
          <path d="m7 19.5 3.5-5 2.5 1.5 1.5 3.5M10 10.5l3-1.5 2.5 2.5 3 .5M9.5 13l-3-1.5" />
        </Svg>
      );
    case '🧘':
      return (
        <Svg size={size} strokeWidth={sw}>
          <circle cx="12" cy="5.5" r="2" fill="currentColor" fillOpacity="0.22" />
          <path d="M12 9.5v4.5M7 13c1.8-1.5 3.3-2 5-2s3.2.5 5 2" />
          <path d="M5.5 18.5c2-1.5 4-2 6.5-2s4.5.5 6.5 2" />
        </Svg>
      );
    case '💧':
      return (
        <Svg size={size} strokeWidth={sw}>
          <path d="M12 3.5S6.5 10 6.5 14a5.5 5.5 0 0 0 11 0c0-4-5.5-10.5-5.5-10.5z" fill="currentColor" fillOpacity="0.18" />
          <path d="M9.5 14.5a2.5 2.5 0 0 0 2.5 2.5" opacity="0.65" />
        </Svg>
      );
    case '🥗':
      return (
        <Svg size={size} strokeWidth={sw}>
          <path d="M4.5 13h15a7.5 7.5 0 0 1-15 0z" fill="currentColor" fillOpacity="0.18" />
          <path d="M8.5 13c0-3 1.5-5.5 3.5-6.5 2 1 3.5 3.5 3.5 6.5" />
        </Svg>
      );
    case '🌅':
      return (
        <Svg size={size} strokeWidth={sw}>
          <path d="M7 17.5a5 5 0 0 1 10 0z" fill="currentColor" fillOpacity="0.2" />
          <path d="M4 17.5h16M12 6v2.5M6.2 9.2l1.8 1.8M17.8 9.2 16 11" />
        </Svg>
      );
    case '📚':
      return (
        <Svg size={size} strokeWidth={sw}>
          <path d="M4 6.5A2.5 2.5 0 0 1 6.5 4H12v15.5H6.5A2.5 2.5 0 0 0 4 21z" fill="currentColor" fillOpacity="0.16" />
          <path d="M20 6.5A2.5 2.5 0 0 0 17.5 4H12v15.5h5.5A2.5 2.5 0 0 1 20 21z" fill="currentColor" fillOpacity="0.08" />
        </Svg>
      );
    case '✍️':
      return (
        <Svg size={size} strokeWidth={sw}>
          <path d="M12 19.5h7.5" />
          <path d="M16.2 4.2a2.1 2.1 0 0 1 3 3L8.2 18.2 4.5 19.2l1-3.7z" fill="currentColor" fillOpacity="0.18" />
        </Svg>
      );
    case '💻':
      return (
        <Svg size={size} strokeWidth={sw}>
          <rect x="4" y="5" width="16" height="11" rx="2" fill="currentColor" fillOpacity="0.16" />
          <path d="M2.5 19h19" />
        </Svg>
      );
    case '🧠':
      return (
        <Svg size={size} strokeWidth={sw}>
          <path d="M9.5 4.5a3 3 0 0 0-3 3c-1.5.5-2.5 2-2.5 3.5s1 3 2.5 3.5a3 3 0 0 0 3 3h2.5V4.5z" fill="currentColor" fillOpacity="0.16" />
          <path d="M14.5 4.5a3 3 0 0 1 3 3c1.5.5 2.5 2 2.5 3.5s-1 3-2.5 3.5a3 3 0 0 1-3 3H12V4.5z" fill="currentColor" fillOpacity="0.1" />
        </Svg>
      );
    case '🎨':
      return (
        <Svg size={size} strokeWidth={sw}>
          <path d="M12 3.5a8.5 8.5 0 1 0 0 17h1.2a2.2 2.2 0 0 0 1.6-3.7 1.8 1.8 0 0 1 1.3-3H18a3 3 0 0 0 2.5-4.7A8.5 8.5 0 0 0 12 3.5z" fill="currentColor" fillOpacity="0.16" />
          <circle cx="8" cy="10" r="1.1" fill="currentColor" stroke="none" />
          <circle cx="12" cy="7.5" r="1.1" fill="currentColor" stroke="none" />
          <circle cx="16" cy="9.5" r="1.1" fill="currentColor" stroke="none" />
        </Svg>
      );
    case '🎵':
      return (
        <Svg size={size} strokeWidth={sw}>
          <path d="M9 17.5V6.5l10-2v11" />
          <circle cx="6.5" cy="17.5" r="2.5" fill="currentColor" fillOpacity="0.22" />
          <circle cx="16.5" cy="15.5" r="2.5" fill="currentColor" fillOpacity="0.22" />
        </Svg>
      );
    case '💰':
      return (
        <Svg size={size} strokeWidth={sw}>
          <circle cx="12" cy="12" r="8.5" fill="currentColor" fillOpacity="0.16" />
          <path d="M12 7.5v9M14.5 9.8c0-1-1.1-1.8-2.5-1.8s-2.5.8-2.5 1.8 1 1.6 2.5 2 2.5.9 2.5 2-1.1 1.9-2.5 1.9-2.5-.8-2.5-1.9" />
        </Svg>
      );
    case '🧹':
      return (
        <Svg size={size} strokeWidth={sw}>
          <path d="M5.5 7.5h13l-1.5 12H7z" fill="currentColor" fillOpacity="0.16" />
          <path d="M12 3.5v4M10 11.5v4.5M14 11.5v4.5" />
        </Svg>
      );
    case '🛏️':
      return (
        <Svg size={size} strokeWidth={sw}>
          <path d="M3.5 14h17v3.5h-17z" fill="currentColor" fillOpacity="0.18" />
          <path d="M3.5 17.5v-8M20.5 14v-2a2.5 2.5 0 0 0-2.5-2.5h-6.5V14" />
          <circle cx="7.5" cy="11" r="1.5" fill="currentColor" fillOpacity="0.22" />
        </Svg>
      );
    case '🎯':
      return <UiIcon name="goals" size={size} strokeWidth={sw} />;
    case '🌱':
    case '🌿':
      return <UiIcon name="leaf" size={size} strokeWidth={sw} />;
    case '⭐':
      return (
        <Svg size={size} strokeWidth={sw}>
          <path d="m12 3.5 2.6 5.3 5.9.9-4.2 4.1 1 5.8L12 16.8l-5.3 2.8 1-5.8-4.2-4.1 5.9-.9z" fill="currentColor" fillOpacity="0.2" />
        </Svg>
      );
    case '🚫':
      return (
        <Svg size={size} strokeWidth={sw}>
          <circle cx="12" cy="12" r="8.5" fill="currentColor" fillOpacity="0.14" />
          <path d="m6 6 12 12" />
        </Svg>
      );
    case '🚭':
      return (
        <Svg size={size} strokeWidth={sw}>
          <path d="M4 15.5h12v3H4z" fill="currentColor" fillOpacity="0.16" />
          <path d="M19 15.5v3M16.5 9c0 1.5 1.5 2 1.5 3.5M19.5 7.5c0 1.8 1 2.5 1 4.5M4.5 5l15 14.5" />
        </Svg>
      );
    case '🍺':
    case '🍷':
      return (
        <Svg size={size} strokeWidth={sw}>
          <path d="M8 4h8l-.8 6a3.3 3.3 0 0 1-6.4 0z" fill="currentColor" fillOpacity="0.18" />
          <path d="M12 13v6.5M8.5 19.5h7" />
        </Svg>
      );
    case '🧋':
    case '🥤':
      return (
        <Svg size={size} strokeWidth={sw}>
          <path d="M7.5 8h9l-1 11.5h-7z" fill="currentColor" fillOpacity="0.16" />
          <path d="M6.5 8h11M13 8l1.5-4.5h2" />
        </Svg>
      );
    case '🍰':
    case '🍟':
    case '🍫':
    case '🍜':
      return (
        <Svg size={size} strokeWidth={sw}>
          <path d="M5.5 12a6.5 6.5 0 0 0 13 0z" fill="currentColor" fillOpacity="0.18" />
          <path d="M4.5 12h15M12 5.5v2M8 7l1 1.5M16 7l-1 1.5" />
        </Svg>
      );
    case '📱':
      return (
        <Svg size={size} strokeWidth={sw}>
          <rect x="7" y="3.5" width="10" height="17" rx="2" fill="currentColor" fillOpacity="0.16" />
          <path d="M11 17.5h2" />
        </Svg>
      );
    case '🎮':
      return (
        <Svg size={size} strokeWidth={sw}>
          <rect x="3.5" y="7.5" width="17" height="9" rx="4.5" fill="currentColor" fillOpacity="0.16" />
          <path d="M8.5 10v4M6.5 12h4" />
          <circle cx="15.5" cy="11" r="0.9" fill="currentColor" stroke="none" />
          <circle cx="17.2" cy="13" r="0.9" fill="currentColor" stroke="none" />
        </Svg>
      );
    case '📺':
      return (
        <Svg size={size} strokeWidth={sw}>
          <rect x="4" y="6.5" width="16" height="11.5" rx="2" fill="currentColor" fillOpacity="0.16" />
          <path d="m9 4 3 2.5L15 4" />
        </Svg>
      );
    case '🌙':
    case '💤':
      return (
        <Svg size={size} strokeWidth={sw}>
          <path d="M18.5 14.5A7 7 0 0 1 9.5 5.5a7 7 0 1 0 9 9z" fill="currentColor" fillOpacity="0.2" />
        </Svg>
      );
    case '🛒':
    case '💸':
      return (
        <Svg size={size} strokeWidth={sw}>
          <path d="M6.5 8h11l-1 11.5h-9z" fill="currentColor" fillOpacity="0.16" />
          <path d="M9.5 8V6.5a2.5 2.5 0 0 1 5 0V8" />
        </Svg>
      );
    case '☕':
      return (
        <Svg size={size} strokeWidth={sw}>
          <path d="M5 9.5h10.5v5.5a4.5 4.5 0 0 1-4.5 4.5H9.5A4.5 4.5 0 0 1 5 15z" fill="currentColor" fillOpacity="0.18" />
          <path d="M15.5 10.5h2a2.2 2.2 0 0 1 0 4.4h-2" />
        </Svg>
      );
    case '🍅':
      return <UiIcon name="focus" size={size} strokeWidth={sw} />;
    case '📋':
      return <UiIcon name="habits" size={size} strokeWidth={sw} />;
    default:
      return null;
  }
}

/** 专注音乐 / 白噪音专属高质感双色矢量图标 */
export function SoundscapeIcon({
  type,
  isLocal = false,
  size = 18,
  className = '',
}: {
  type: SoundscapeType;
  isLocal?: boolean;
  size?: number;
  className?: string;
}) {
  const sw = 1.75;
  if (isLocal || type.startsWith('slot')) {
    return (
      <Svg size={size} strokeWidth={sw} className={className}>
        <path d="M9 17.5V6.5l10-2v11" />
        <circle cx="6.5" cy="17.5" r="2.5" fill="currentColor" fillOpacity="0.22" />
        <circle cx="16.5" cy="15.5" r="2.5" fill="currentColor" fillOpacity="0.22" />
      </Svg>
    );
  }
  switch (type) {
    case 'weapp-bird':
      return (
        <Svg size={size} strokeWidth={sw} className={className}>
          <path d="M16 7h.01M3.5 18.5c3.5-1.5 6-4.5 6.5-8.5a4.5 4.5 0 0 1 8.5-1.5L21 9l-2 1.5c-.5 5-4.5 8.5-10.5 8.5-2 0-3.8-.2-5-.5z" fill="currentColor" fillOpacity="0.16" />
        </Svg>
      );
    case 'weapp-rain':
    case 'fire': // /rain.mp3
      return (
        <Svg size={size} strokeWidth={sw} className={className}>
          <path d="M6.5 14.5h11a3.5 3.5 0 0 0 .6-6.9A5 5 0 0 0 8.2 6.5a3.8 3.8 0 0 0-1.7 8z" fill="currentColor" fillOpacity="0.16" />
          <path d="M8.5 17.5 7.5 20M12.5 17.5 11.5 20M16.5 17.5 15.5 20" />
        </Svg>
      );
    case 'rain2':
      return (
        <Svg size={size} strokeWidth={sw} className={className}>
          <path d="M12 4S7 10 7 14a5 5 0 0 0 10 0c0-4-5-10-5-10z" fill="currentColor" fillOpacity="0.18" />
          <path d="M9.8 14.5a2.2 2.2 0 0 0 2.2 2.2" opacity="0.65" />
        </Svg>
      );
    case 'weapp-ocean':
    case 'ocean':
      return (
        <Svg size={size} strokeWidth={sw} className={className}>
          <path d="M3 10.5c2-1.8 4-1.8 6 0s4 1.8 6 0 4-1.8 6 0" />
          <path d="M3 15c2-1.8 4-1.8 6 0s4 1.8 6 0 4-1.8 6 0" />
          <path d="M5 19c1.8-1.2 3.5-1.2 5.2 0s3.4 1.2 5.2 0 3.4-1.2 3.6 0" opacity="0.6" />
        </Svg>
      );
    case 'weapp-fire':
      return <UiIcon name="flame" size={size} strokeWidth={sw} className={className} />;
    case 'weapp-peaceful':
      return <UiIcon name="leaf" size={size} strokeWidth={sw} className={className} />;
    case 'weapp-symphony':
    case 'canon':
      return (
        <Svg size={size} strokeWidth={sw} className={className}>
          <path d="M4 12h2M8 8v8M12 5v14M16 9v6M20 12h0" />
          <circle cx="12" cy="12" r="2" fill="currentColor" fillOpacity="0.22" />
        </Svg>
      );
    case 'fate':
      return (
        <Svg size={size} strokeWidth={sw} className={className}>
          <path d="M5 14v-4l9-4v12z" fill="currentColor" fillOpacity="0.16" />
          <path d="M17.5 9.2a4.5 4.5 0 0 1 0 5.6M19.8 7a7.5 7.5 0 0 1 0 10" />
        </Svg>
      );
    case 'fivehundred':
      return (
        <Svg size={size} strokeWidth={sw} className={className}>
          <circle cx="12" cy="12" r="8.5" fill="currentColor" fillOpacity="0.12" />
          <path d="m14.8 9.2-1.8 4.6-4.6 1.8 1.8-4.6z" fill="currentColor" fillOpacity="0.24" />
        </Svg>
      );
    case 'hometown':
      return (
        <Svg size={size} strokeWidth={sw} className={className}>
          <path d="M4 11 12 4.5 20 11v8.5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z" fill="currentColor" fillOpacity="0.16" />
          <path d="M9.5 20.5V14h5v6.5" />
        </Svg>
      );
    case 'pipa':
      return (
        <Svg size={size} strokeWidth={sw} className={className}>
          <path d="M12 4v16M7 7.5c0 4 2 8.5 5 11.5 3-3 5-7.5 5-11.5" fill="currentColor" fillOpacity="0.14" />
          <path d="M8.5 11.5h7" />
        </Svg>
      );
    case 'mariage':
      return (
        <Svg size={size} strokeWidth={sw} className={className}>
          <rect x="3.5" y="5.5" width="17" height="13" rx="2" fill="currentColor" fillOpacity="0.12" />
          <path d="M8 5.5v8M12 5.5v8M16 5.5v8" />
        </Svg>
      );
    default:
      return <UiIcon name="headphones" size={size} strokeWidth={sw} className={className} />;
  }
}

interface HabitIconProps {
  emoji: string;
  iconImage?: string;
  size?: number;
  className?: string;
}

/** 渲染习惯/目标的双色矢量图标（自动兼容自定义图片与历史 Emoji） */
export function HabitIcon({ emoji, iconImage, size = 20, className = '' }: HabitIconProps) {
  if (iconImage) {
    return <img src={iconImage} alt="" className={`w-full h-full object-cover ${className}`} />;
  }
  const vec = renderHabitVector(emoji, size);
  if (vec) return <span className={`inline-flex items-center justify-center ${className}`}>{vec}</span>;
  return <span className={`leading-none select-none ${className}`} style={{ fontSize: size }}>{emoji}</span>;
}
