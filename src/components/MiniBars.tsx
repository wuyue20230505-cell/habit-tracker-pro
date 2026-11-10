// 与小程序一致的年度 12 月柱状图

interface Item {
  label: string;
  value: number;
}

interface Props {
  data: Item[];
  variant: 'checkin' | 'pomo';
}

export default function MiniBars({ data, variant }: Props) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const gradient = variant === 'pomo'
    ? 'linear-gradient(180deg,#34d399,#10b981)'
    : 'linear-gradient(180deg,#818cf8,#6366f1)';

  return (
    <div className="flex items-end gap-[2px]">
      {data.map((d, i) => (
        <div key={i} className="flex-1 min-w-0 flex flex-col items-center">
          <div className="w-full h-[100px] flex items-end justify-center">
            <div
              className="w-full max-w-[22px] rounded-t-[3px] transition-[height]"
              style={{
                height: `${(d.value / max) * 100}%`,
                minHeight: 2,
                background: gradient,
              }}
            />
          </div>
          <span className="h-[13px] leading-[13px] text-[9px]" style={{ color: 'var(--muted)' }}>
            {d.value > 0 ? d.value : ''}
          </span>
          <span className="text-[9px] leading-tight" style={{ color: 'var(--muted-2)' }}>{d.label}</span>
        </div>
      ))}
    </div>
  );
}
