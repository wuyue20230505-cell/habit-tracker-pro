// 与小程序一致的 30 天曲线图（SVG 版）
// 平滑折线 + 渐变填充 + 网格 + 每 5 天一个日期标签

import { useEffect, useId, useRef, useState } from 'react';

interface Point {
  label: string;
  value: number;
}

interface Props {
  data: Point[];
  color: string;
  unit: string;
  minStep?: number;
}

function niceScale(maxValue: number, minStep: number, ticks = 4): { top: number; step: number } {
  const top = Math.max(maxValue, minStep * ticks);
  const rawStep = top / ticks;
  const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const norm = rawStep / mag;
  const step = Math.max(minStep, (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag);
  return { top: Math.ceil(top / step) * step, step };
}

export default function MiniTrendChart({ data, color, unit, minStep = 1 }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(320);
  const gradId = useId().replace(/:/g, '');
  const height = 132;

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => setWidth(el.clientWidth || 320);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const pad = { top: 26, right: 10, bottom: 24, left: 36 };
  const pw = Math.max(1, width - pad.left - pad.right);
  const ph = height - pad.top - pad.bottom;
  const len = Math.max(1, data.length);
  const maxValue = Math.max(1, ...data.map((d) => d.value));
  const { top: axisMax, step } = niceScale(maxValue, minStep);
  const tickCount = Math.max(1, Math.round(axisMax / step));

  const points = data.map((d, i) => ({
    x: pad.left + (pw / Math.max(1, len - 1)) * i,
    y: pad.top + ph - (d.value / axisMax) * ph,
  }));

  let line = '';
  if (points.length > 0) {
    line = `M ${points[0].x} ${points[0].y}`;
    for (let i = 0; i < points.length - 1; i++) {
      const cx = (points[i].x + points[i + 1].x) / 2;
      line += ` Q ${points[i].x} ${points[i].y} ${cx} ${(points[i].y + points[i + 1].y) / 2}`;
    }
    line += ` L ${points[points.length - 1].x} ${points[points.length - 1].y}`;
  }

  let area = '';
  if (points.length > 0) {
    const bottom = pad.top + ph;
    area = `M ${points[0].x} ${bottom} L ${points[0].x} ${points[0].y}`;
    for (let i = 0; i < points.length - 1; i++) {
      const cx = (points[i].x + points[i + 1].x) / 2;
      area += ` Q ${points[i].x} ${points[i].y} ${cx} ${(points[i].y + points[i + 1].y) / 2}`;
    }
    area += ` L ${points[points.length - 1].x} ${points[points.length - 1].y}`;
    area += ` L ${points[points.length - 1].x} ${bottom} Z`;
  }

  return (
    <div ref={wrapRef} className="w-full">
      <svg width={width} height={height} className="block" role="img">
        <defs>
          <linearGradient id={`fill-${gradId}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.22} />
            <stop offset="100%" stopColor={color} stopOpacity={0.02} />
          </linearGradient>
        </defs>

        {/* 网格 + 纵轴刻度 */}
        {Array.from({ length: tickCount + 1 }, (_, i) => {
          const y = pad.top + ph - (ph / tickCount) * i;
          return (
            <g key={i}>
              <line x1={pad.left} y1={y} x2={width - pad.right} y2={y} stroke="var(--border)" strokeWidth={0.75} />
              <text x={pad.left - 6} y={y} textAnchor="end" dominantBaseline="middle" fontSize={9} fill="var(--muted)">
                {i * step}
              </text>
            </g>
          );
        })}
        <text x={2} y={pad.top - 8} fontSize={9} fill="var(--muted)">{unit}</text>

        {area && <path d={area} fill={`url(#fill-${gradId})`} />}
        {line && <path d={line} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" />}

        {points.map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r={2.5} fill={color} />
        ))}

        {data.map((d, i) => {
          if (i % 5 !== 0) return null;
          return (
            <text key={i} x={points[i].x} y={height - 4} textAnchor="middle" fontSize={10} fill="var(--muted)">
              {d.label}
            </text>
          );
        })}
      </svg>
    </div>
  );
}
