// 统一矢量图标系统（零外部依赖，1.75px 统一描边 + 自动兼容历史 Emoji 数据）

import type { ReactNode } from 'react';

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
  | 'edit';

interface UiIconProps {
  name: UiIconName;
  size?: number;
  className?: string;
  strokeWidth?: number;
}

function Svg({
  size = 18,
  strokeWidth = 1.75,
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

export function UiIcon({ name, size = 18, className = '', strokeWidth = 1.75 }: UiIconProps) {
  switch (name) {
    case 'checkin':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <circle cx="12" cy="12" r="9" />
          <path d="m8.5 12.2 2.4 2.4 4.8-5.2" />
        </Svg>
      );
    case 'habits':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <rect x="4" y="4" width="6.5" height="6.5" rx="1.5" />
          <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" />
          <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" />
          <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" />
        </Svg>
      );
    case 'goals':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <circle cx="12" cy="12" r="9" />
          <circle cx="12" cy="12" r="5" />
          <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
        </Svg>
      );
    case 'countdowns':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" />
          <path d="M8 3v4M16 3v4M3.5 10h17" />
          <path d="M9.5 14.5h5" />
        </Svg>
      );
    case 'stats':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <path d="M4.5 19.5h15" />
          <path d="M7.5 16v-5" />
          <path d="M12 16V7" />
          <path d="M16.5 16v-8" />
        </Svg>
      );
    case 'focus':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <circle cx="12" cy="13" r="8" />
          <path d="M12 9v4l2.5 1.5" />
          <path d="M9.5 3h5" />
        </Svg>
      );
    case 'stopwatch':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <circle cx="12" cy="13.5" r="7.5" />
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
          <path d="M4.5 6.5A2.5 2.5 0 0 1 7 4h10a2.5 2.5 0 0 1 2.5 2.5v7A2.5 2.5 0 0 1 17 16h-5.5L7 20v-4A2.5 2.5 0 0 1 4.5 13.5z" />
        </Svg>
      );
    case 'settings':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </Svg>
      );
    case 'calendar':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <rect x="3.5" y="4.5" width="17" height="16" rx="2.5" />
          <path d="M8 2.5v4M16 2.5v4M3.5 9.5h17" />
        </Svg>
      );
    case 'layers':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <path d="m12 3.5 8.5 4.5-8.5 4.5L3.5 8z" />
          <path d="m3.5 12.5 8.5 4.5 8.5-4.5" />
          <path d="m3.5 16.5 8.5 4.5 8.5-4.5" />
        </Svg>
      );
    case 'list':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <path d="M8.5 6.5h11M8.5 12h11M8.5 17.5h11" />
          <circle cx="4.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
          <circle cx="4.5" cy="12" r="1" fill="currentColor" stroke="none" />
          <circle cx="4.5" cy="17.5" r="1" fill="currentColor" stroke="none" />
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
          <path d="M12 3.5 5 6.5v5.2c0 4.4 3 7.7 7 8.8 4-1.1 7-4.4 7-8.8V6.5z" />
        </Svg>
      );
    case 'note':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <path d="M12 20h7.5" />
          <path d="M16.5 3.8a2.1 2.1 0 0 1 3 3L8.2 18.1 4 19.3l1.2-4.2z" />
        </Svg>
      );
    case 'flame':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <path d="M12.5 3c.5 3.2-2.2 4.8-2.2 7.2 0 1.4 1 2.3 2.2 2.3 1.4 0 2.5-1.2 2.5-3.2 2.3 1.5 3.5 3.7 3.5 6.2a6.5 6.5 0 1 1-13 0c0-3.2 2-6 4.5-8.5.7-.7 1.7-2.2 2.5-4z" />
        </Svg>
      );
    case 'clock':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M12 7.5V12l3 2" />
        </Svg>
      );
    case 'bell':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <path d="M6 10a6 6 0 1 1 12 0c0 4.5 2 6 2 6H4s2-1.5 2-6" />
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
          <path d="M7 4h10v5a5 5 0 0 1-10 0z" />
          <path d="M7 6H4.5a2 2 0 0 0 0 4H7M17 6h2.5a2 2 0 0 1 0 4H17" />
        </Svg>
      );
    case 'gem':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <path d="M6.5 4.5h11L21 9.5l-9 10.5L3 9.5z" />
          <path d="M3 9.5h18M9 4.5l3 15.5 3-15.5" />
        </Svg>
      );
    case 'award':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <circle cx="12" cy="9" r="5.5" />
          <path d="m8.5 13.5-1.5 7 5-2.5 5 2.5-1.5-7" />
        </Svg>
      );
    case 'cloud':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <path d="M7 18.5h10.5a4 4 0 0 0 .8-7.9A5.5 5.5 0 0 0 7.7 8.8 4.2 4.2 0 0 0 7 18.5z" />
        </Svg>
      );
    case 'lock':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <rect x="5" y="10.5" width="14" height="9.5" rx="2" />
          <path d="M8.5 10.5V7.5a3.5 3.5 0 1 1 7 0v3" />
        </Svg>
      );
    case 'leaf':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <path d="M19 5c-6.5 0-12 3.5-13 11 4.5 1 10-1 12-5.5A12 12 0 0 0 19 5z" />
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
          <rect x="3.5" y="4.5" width="17" height="4" rx="1" />
          <path d="M5.5 8.5v10a1.5 1.5 0 0 0 1.5 1.5h10a1.5 1.5 0 0 0 1.5-1.5v-10M10 13h4" />
        </Svg>
      );
    case 'edit':
      return (
        <Svg size={size} strokeWidth={strokeWidth} className={className}>
          <path d="M15.5 4.5a2.1 2.1 0 0 1 3 3L8.5 17.5l-4 1 1-4z" />
        </Svg>
      );
  }
}

/** 36 个预设 Emoji（18 养成 + 18 戒除）的精致矢量图标映射，保持底层数据结构 100% 兼容 */
function renderHabitVector(emoji: string, size: number) {
  const sw = 1.75;
  switch (emoji) {
    // ===== 18 养成类 =====
    case '💪': // 力量训练
      return (
        <Svg size={size} strokeWidth={sw}>
          <path d="M6.5 9v6M17.5 9v6M4 10.5v3M20 10.5v3M6.5 12h11" />
        </Svg>
      );
    case '🏃': // 跑步/有氧
      return (
        <Svg size={size} strokeWidth={sw}>
          <circle cx="15" cy="5.5" r="1.8" />
          <path d="m7 19.5 3.5-5 2.5 1.5 1.5 3.5M10 10.5l3-1.5 2.5 2.5 3 .5M9.5 13l-3-1.5" />
        </Svg>
      );
    case '🧘': // 冥想/拉伸
      return (
        <Svg size={size} strokeWidth={sw}>
          <circle cx="12" cy="5.5" r="1.8" />
          <path d="M12 9.5v4.5M7 13c1.8-1.5 3.3-2 5-2s3.2.5 5 2" />
          <path d="M6 18.5c2-1.5 4-2 6-2s4 .5 6 2" />
        </Svg>
      );
    case '💧': // 饮水
      return (
        <Svg size={size} strokeWidth={sw}>
          <path d="M12 3.5S6.5 10 6.5 14a5.5 5.5 0 0 0 11 0c0-4-5.5-10.5-5.5-10.5z" />
          <path d="M9.5 14.5a2.5 2.5 0 0 0 2.5 2.5" opacity="0.55" />
        </Svg>
      );
    case '🥗': // 健康饮食
      return (
        <Svg size={size} strokeWidth={sw}>
          <path d="M4.5 13h15a7.5 7.5 0 0 1-15 0z" />
          <path d="M8.5 13c0-3 1.5-5.5 3.5-6.5 2 1 3.5 3.5 3.5 6.5" />
        </Svg>
      );
    case '🌅': // 早起/日出
      return (
        <Svg size={size} strokeWidth={sw}>
          <path d="M4 17.5h16M7 17.5a5 5 0 0 1 10 0" />
          <path d="M12 6.5v2.5M6.2 9.2l1.8 1.8M17.8 9.2 16 11" />
        </Svg>
      );
    case '📚': // 阅读
      return (
        <Svg size={size} strokeWidth={sw}>
          <path d="M4 6.5A2.5 2.5 0 0 1 6.5 4H12v15.5H6.5A2.5 2.5 0 0 0 4 21z" />
          <path d="M20 6.5A2.5 2.5 0 0 0 17.5 4H12v15.5h5.5A2.5 2.5 0 0 1 20 21z" />
        </Svg>
      );
    case '✍️': // 写作/复盘
      return (
        <Svg size={size} strokeWidth={sw}>
          <path d="M12 19.5h7.5" />
          <path d="M16.2 4.2a2.1 2.1 0 0 1 3 3L8.2 18.2 4.5 19.2l1-3.7z" />
        </Svg>
      );
    case '💻': // 编程/深度工作
      return (
        <Svg size={size} strokeWidth={sw}>
          <rect x="4" y="5" width="16" height="11" rx="2" />
          <path d="M2.5 19h19" />
        </Svg>
      );
    case '🧠': // 学习/思考
      return (
        <Svg size={size} strokeWidth={sw}>
          <path d="M9.5 4.5a3 3 0 0 0-3 3c-1.5.5-2.5 2-2.5 3.5s1 3 2.5 3.5a3 3 0 0 0 3 3h2.5V4.5z" />
          <path d="M14.5 4.5a3 3 0 0 1 3 3c1.5.5 2.5 2 2.5 3.5s-1 3-2.5 3.5a3 3 0 0 1-3 3H12V4.5z" />
        </Svg>
      );
    case '🎨': // 创作/设计
      return (
        <Svg size={size} strokeWidth={sw}>
          <path d="M12 3.5a8.5 8.5 0 1 0 0 17h1.2a2.2 2.2 0 0 0 1.6-3.7 1.8 1.8 0 0 1 1.3-3H18a3 3 0 0 0 2.5-4.7A8.5 8.5 0 0 0 12 3.5z" />
          <circle cx="8" cy="10" r="1" fill="currentColor" stroke="none" />
          <circle cx="12" cy="7.5" r="1" fill="currentColor" stroke="none" />
          <circle cx="16" cy="9.5" r="1" fill="currentColor" stroke="none" />
        </Svg>
      );
    case '🎵': // 音乐/练琴
      return (
        <Svg size={size} strokeWidth={sw}>
          <path d="M9 17.5V6.5l10-2v11" />
          <circle cx="6.5" cy="17.5" r="2.5" />
          <circle cx="16.5" cy="15.5" r="2.5" />
        </Svg>
      );
    case '💰': // 存钱/理财
      return (
        <Svg size={size} strokeWidth={sw}>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M12 7.5v9M14.5 9.8c0-1-1.1-1.8-2.5-1.8s-2.5.8-2.5 1.8 1 1.6 2.5 2 2.5.9 2.5 2-1.1 1.9-2.5 1.9-2.5-.8-2.5-1.9" />
        </Svg>
      );
    case '🧹': // 整理/极简
      return (
        <Svg size={size} strokeWidth={sw}>
          <path d="M12 3.5v4M5.5 7.5h13l-1.5 12H7z" />
          <path d="M10 11.5v4.5M14 11.5v4.5" />
        </Svg>
      );
    case '🛏️': // 早睡/睡眠
      return (
        <Svg size={size} strokeWidth={sw}>
          <path d="M3.5 17.5v-8M3.5 14h17v3.5M20.5 14v-2a2.5 2.5 0 0 0-2.5-2.5h-6.5V14" />
          <circle cx="7.5" cy="11" r="1.5" />
        </Svg>
      );
    case '🎯': // 核心目标
      return <UiIcon name="goals" size={size} strokeWidth={sw} />;
    case '🌱': // 成长/习惯
      return <UiIcon name="leaf" size={size} strokeWidth={sw} />;
    case '⭐': // 重点/精选
      return (
        <Svg size={size} strokeWidth={sw}>
          <path d="m12 3.5 2.6 5.3 5.9.9-4.2 4.1 1 5.8L12 16.8l-5.3 2.8 1-5.8-4.2-4.1 5.9-.9z" />
        </Svg>
      );

    // ===== 18 戒除/限额类 =====
    case '🚫': // 通用戒除
      return (
        <Svg size={size} strokeWidth={sw}>
          <circle cx="12" cy="12" r="8.5" />
          <path d="m6 6 12 12" />
        </Svg>
      );
    case '🚭': // 戒烟
      return (
        <Svg size={size} strokeWidth={sw}>
          <path d="M4 15.5h12v3H4zM19 15.5v3M16.5 9c0 1.5 1.5 2 1.5 3.5M19.5 7.5c0 1.8 1 2.5 1 4.5" />
          <path d="m4.5 5 15 14.5" />
        </Svg>
      );
    case '🍺':
    case '🍷': // 戒酒
      return (
        <Svg size={size} strokeWidth={sw}>
          <path d="M8 4h8l-.8 6a3.3 3.3 0 0 1-6.4 0z" />
          <path d="M12 13v6.5M8.5 19.5h7" />
        </Svg>
      );
    case '🧋':
    case '🥤': // 控糖/奶茶
      return (
        <Svg size={size} strokeWidth={sw}>
          <path d="M7.5 8h9l-1 11.5h-7z" />
          <path d="M6.5 8h11M13 8l1.5-4.5h2" />
        </Svg>
      );
    case '🍰':
    case '🍟':
    case '🍫':
    case '🍜': // 控零食/宵夜
      return (
        <Svg size={size} strokeWidth={sw}>
          <path d="M4.5 12h15M5.5 12a6.5 6.5 0 0 0 13 0M12 5.5v2M8 7l1 1.5M16 7l-1 1.5" />
        </Svg>
      );
    case '📱': // 戒刷手机
      return (
        <Svg size={size} strokeWidth={sw}>
          <rect x="7" y="3.5" width="10" height="17" rx="2" />
          <path d="M11 17.5h2" />
        </Svg>
      );
    case '🎮': // 戒游戏
      return (
        <Svg size={size} strokeWidth={sw}>
          <rect x="3.5" y="7.5" width="17" height="9" rx="4.5" />
          <path d="M8.5 10v4M6.5 12h4" />
          <circle cx="15.5" cy="11" r="0.8" fill="currentColor" stroke="none" />
          <circle cx="17.2" cy="13" r="0.8" fill="currentColor" stroke="none" />
        </Svg>
      );
    case '📺': // 戒刷剧
      return (
        <Svg size={size} strokeWidth={sw}>
          <rect x="4" y="6.5" width="16" height="11.5" rx="2" />
          <path d="m9 4 3 2.5L15 4" />
        </Svg>
      );
    case '🌙':
    case '💤': // 戒熬夜
      return (
        <Svg size={size} strokeWidth={sw}>
          <path d="M18.5 14.5A7 7 0 0 1 9.5 5.5a7 7 0 1 0 9 9z" />
        </Svg>
      );
    case '🛒':
    case '💸': // 戒冲动消费
      return (
        <Svg size={size} strokeWidth={sw}>
          <path d="M6.5 8h11l-1 11.5h-9z" />
          <path d="M9.5 8V6.5a2.5 2.5 0 0 1 5 0V8" />
        </Svg>
      );
    case '☕': // 控咖啡因
      return (
        <Svg size={size} strokeWidth={sw}>
          <path d="M5 9.5h10.5v5.5a4.5 4.5 0 0 1-4.5 4.5H9.5A4.5 4.5 0 0 1 5 15z" />
          <path d="M15.5 10.5h2a2.2 2.2 0 0 1 0 4.4h-2" />
        </Svg>
      );
    case '🍅':
      return <UiIcon name="focus" size={size} strokeWidth={sw} />;
    case '📋':
      return <UiIcon name="habits" size={size} strokeWidth={sw} />;
    case '🌿':
      return <UiIcon name="leaf" size={size} strokeWidth={sw} />;
    default:
      return null;
  }
}

interface HabitIconProps {
  emoji: string;
  iconImage?: string;
  size?: number;
  className?: string;
}

/** 渲染习惯/目标的矢量图标（自动兼容自定义图片与历史 Emoji） */
export function HabitIcon({ emoji, iconImage, size = 20, className = '' }: HabitIconProps) {
  if (iconImage) {
    return <img src={iconImage} alt="" className={`w-full h-full object-cover ${className}`} />;
  }
  const vec = renderHabitVector(emoji, size);
  if (vec) return <span className={`inline-flex items-center justify-center ${className}`}>{vec}</span>;
  // 罕见自定义 Emoji 兜底：保持克制居中
  return <span className={`leading-none select-none ${className}`} style={{ fontSize: size }}>{emoji}</span>;
}
