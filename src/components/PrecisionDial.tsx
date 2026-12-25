import { useId } from 'react';

const DIAL_SIZE = 240;
const DIAL_CENTER = 120;
const DIAL_R = 88;
const DIAL_STROKE = 10;
const DIAL_CIRCUMFERENCE = 2 * Math.PI * DIAL_R;

// 60 格精密机械表刻度：4 个方位主刻度 + 8 个整点刻度 + 48 个分秒细刻度
const DIAL_TICKS = Array.from({ length: 60 }, (_, i) => {
  const angle = (i * 6 - 90) * (Math.PI / 180);
  const isCardinal = i % 15 === 0;
  const isHour = i % 5 === 0;
  const rOuter = 113;
  const rInner = isCardinal ? 101 : isHour ? 103 : 107;
  return {
    i,
    isCardinal,
    isHour,
    x1: Number((DIAL_CENTER + rInner * Math.cos(angle)).toFixed(2)),
    y1: Number((DIAL_CENTER + rInner * Math.sin(angle)).toFixed(2)),
    x2: Number((DIAL_CENTER + rOuter * Math.cos(angle)).toFixed(2)),
    y2: Number((DIAL_CENTER + rOuter * Math.sin(angle)).toFixed(2)),
  };
});

interface PrecisionDialProps {
  /** 0..1 的弧线进度 */
  progress: number;
  /** 主色调（支持 CSS 变量如 var(--accent)） */
  color: string;
  /** 是否启用 500ms 线性平滑过渡 */
  animate?: boolean;
  className?: string;
}

export default function PrecisionDial({
  progress,
  color,
  animate = true,
  className = 'w-full h-full',
}: PrecisionDialProps) {
  const rawId = useId();
  const gradId = `dial-grad-${rawId.replace(/:/g, '')}`;
  const clamped = Math.max(0, Math.min(1, progress));
  const dashOffset = DIAL_CIRCUMFERENCE * (1 - clamped);
  const arcTransitionStyle = {
    transition: animate ? 'stroke-dashoffset 500ms linear' : 'none',
  };

  return (
    <svg
      className={className}
      viewBox={`0 0 ${DIAL_SIZE} ${DIAL_SIZE}`}
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient
          id={gradId}
          gradientUnits="userSpaceOnUse"
          x1="32"
          y1="32"
          x2="208"
          y2="208"
        >
          <stop offset="0%" style={{ stopColor: color, stopOpacity: 0.7 }} />
          <stop offset="100%" style={{ stopColor: color, stopOpacity: 1 }} />
        </linearGradient>
      </defs>

      {/* 外圈 60 格精密刻度 */}
      {DIAL_TICKS.map((t) => (
        <line
          key={t.i}
          x1={t.x1}
          y1={t.y1}
          x2={t.x2}
          y2={t.y2}
          stroke={t.isCardinal ? color : t.isHour ? 'var(--border-2)' : 'var(--border)'}
          strokeOpacity={t.isCardinal ? 0.72 : 1}
          strokeWidth={t.isCardinal ? 2.4 : t.isHour ? 1.7 : 1.0}
          strokeLinecap="round"
        />
      ))}

      {/* 凹槽主轨道底环 + 精致装饰内细圈 */}
      <circle
        cx={DIAL_CENTER}
        cy={DIAL_CENTER}
        r={DIAL_R}
        fill="none"
        stroke="var(--surface-2)"
        strokeWidth={DIAL_STROKE}
      />
      <circle
        cx={DIAL_CENTER}
        cy={DIAL_CENTER}
        r={74}
        fill="none"
        stroke="var(--border)"
        strokeWidth={0.9}
      />

      {/* 柔光外晕弧 + 流光渐变主弧 + 瓷釉高光细弧 + 发光游标圆珠 */}
      {clamped > 0.002 && (
        <>
          <circle
            cx={DIAL_CENTER}
            cy={DIAL_CENTER}
            r={DIAL_R}
            fill="none"
            stroke={color}
            strokeOpacity={0.16}
            strokeWidth={16}
            strokeLinecap="round"
            strokeDasharray={DIAL_CIRCUMFERENCE}
            strokeDashoffset={dashOffset}
            transform={`rotate(-90 ${DIAL_CENTER} ${DIAL_CENTER})`}
            style={arcTransitionStyle}
          />
          <circle
            cx={DIAL_CENTER}
            cy={DIAL_CENTER}
            r={DIAL_R}
            fill="none"
            stroke={`url(#${gradId})`}
            strokeWidth={DIAL_STROKE}
            strokeLinecap="round"
            strokeDasharray={DIAL_CIRCUMFERENCE}
            strokeDashoffset={dashOffset}
            transform={`rotate(-90 ${DIAL_CENTER} ${DIAL_CENTER})`}
            style={arcTransitionStyle}
          />
          <circle
            cx={DIAL_CENTER}
            cy={DIAL_CENTER}
            r={DIAL_R}
            fill="none"
            stroke="#ffffff"
            strokeOpacity={0.22}
            strokeWidth={2.6}
            strokeLinecap="round"
            strokeDasharray={DIAL_CIRCUMFERENCE}
            strokeDashoffset={dashOffset}
            transform={`rotate(-90 ${DIAL_CENTER} ${DIAL_CENTER})`}
            style={arcTransitionStyle}
          />
          <g
            style={{
              transform: `rotate(${clamped * 360}deg)`,
              transformOrigin: '120px 120px',
              transition: animate ? 'transform 500ms linear' : 'none',
            }}
          >
            <circle cx={120} cy={32} r={9} fill={color} fillOpacity={0.24} />
            <circle cx={120} cy={32} r={5.6} fill={color} />
            <circle cx={120} cy={32} r={2.3} fill="#ffffff" />
          </g>
        </>
      )}
    </svg>
  );
}
