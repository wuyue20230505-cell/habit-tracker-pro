// 倒数日详情页

import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import ConfirmDialog from '../components/ConfirmDialog';
import { formatDate } from '../utils/date';
import { calcDays, formatRepeat, formatCountdownDate } from '../utils/countdown';
import { solarToLunar, formatLunarDate } from '../utils/lunar';

export default function CountdownDetailPage() {
  const { state, deleteCountdown } = useApp();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const cd = state.countdowns.find((c) => c.id === id);
  const [showDelete, setShowDelete] = useState(false);

  if (!cd) {
    return (
      <div className="ht-page">
        <div className="flex flex-col items-center justify-center min-h-dvh gap-4">
          <span className="text-5xl">🔍</span>
          <p className="text-[var(--muted)]">事件不存在</p>
          <button onClick={() => navigate(-1)} className="px-4 py-2 rounded-xl bg-indigo-500 text-white">返回</button>
        </div>
      </div>
    );
  }

  const { days, label, nextDate } = calcDays(cd.targetDate, cd.repeat, { holidays: cd.skipHolidays, weekends: cd.skipWeekends });
  const displayDate = cd.repeat !== 'none' ? nextDate : cd.targetDate;
  const skipActive = !!(cd.skipHolidays || cd.skipWeekends);

  // 农历显示
  let lunarText = '';
  if (cd.calendarType === 'lunar') {
    try {
      const lunar = solarToLunar(displayDate);
      lunarText = formatLunarDate(lunar);
    } catch { /* ignore */ }
  }

  const handleDelete = () => {
    deleteCountdown(cd.id);
    navigate(-1);
  };

  // Hero 样式
  const heroStyle: React.CSSProperties = { background: cd.color };
  if (cd.image) {
    heroStyle.backgroundImage = `url(${cd.image})`;
    heroStyle.backgroundSize = 'cover';
    heroStyle.backgroundPosition = 'center';
  }

  return (
    <div className="ht-page">
      <div className="ht-wrap">
        {/* 返回 */}
        <button onClick={() => navigate(-1)} className="text-[var(--text-2)] text-sm mb-4 hover:underline">← 返回</button>

        {/* Hero 区 */}
        <div
          className={`rounded-2xl p-8 mb-5 shadow-lg text-center ${cd.image ? 'text-white' : 'text-white'}`}
          style={heroStyle}
        >
          <div className="mb-2">
            <span className="text-6xl font-extrabold">{days}</span>
            <span className={`${skipActive ? 'text-base' : 'text-2xl'} ml-1 opacity-80`}>
              {skipActive ? '个工作日' : '天'}
            </span>
          </div>
          <h1 className="text-xl font-bold mb-1">{cd.name}</h1>
          <p className="text-sm opacity-70">{label}</p>
        </div>

        {/* 信息卡片 */}
        <div
          className="ht-card p-4 mb-5 space-y-3"
          style={cd.borderColor ? { borderColor: cd.borderColor, borderWidth: '3px' } : {}}
        >
          <div className="flex justify-between text-sm">
            <span className="text-[var(--muted)]">目标日期</span>
            <span className="text-[var(--text)]">
              {cd.calendarType === 'lunar' && lunarText
                ? `${formatCountdownDate(displayDate)}（公历）`
                : formatCountdownDate(displayDate)}
            </span>
          </div>
          {cd.calendarType === 'lunar' && lunarText && (
            <div className="flex justify-between text-sm">
              <span className="text-[var(--muted)]">农历日期</span>
              <span className="text-[var(--text)]">{lunarText}</span>
            </div>
          )}
          <div className="flex justify-between text-sm">
            <span className="text-[var(--muted)]">日历类型</span>
            <span className="text-[var(--text)]">{cd.calendarType === 'lunar' ? '农历' : '公历'}</span>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-[var(--muted)]">重复</span>
            <span className="text-[var(--text)]">{formatRepeat(cd.repeat)}</span>
          </div>
          {skipActive && (
            <div className="flex justify-between text-sm">
              <span className="text-[var(--muted)]">跳过休息日</span>
              <span className="text-[var(--text)]">
                {[cd.skipHolidays && '法定节假日', cd.skipWeekends && '周末'].filter(Boolean).join('、')}
              </span>
            </div>
          )}
          {cd.note && (
            <div className="flex justify-between text-sm">
              <span className="text-[var(--muted)]">备注</span>
              <span className="text-[var(--text)]">{cd.note}</span>
            </div>
          )}
          <div className="flex justify-between text-sm">
            <span className="text-[var(--muted)]">创建于</span>
            <span className="text-[var(--text)]">{formatDate(cd.createdAt.slice(0, 10))}</span>
          </div>
          {cd.pinned && (
            <div className="flex justify-between text-sm">
              <span className="text-[var(--muted)]">📌 已置顶</span>
            </div>
          )}
          {cd.remindEnabled && (
            <div className="flex justify-between text-sm">
              <span className="text-[var(--muted)]">⏰ 已开启提醒</span>
            </div>
          )}
        </div>

        {/* 操作按钮 */}
        <div className="flex gap-3">
          <button
            onClick={() => navigate(`/countdowns/${cd.id}/edit`)}
            className="flex-1 py-2.5 rounded-xl bg-indigo-500 text-white font-medium hover:bg-indigo-600 transition-colors"
          >
            编辑
          </button>
          <button
            onClick={() => setShowDelete(true)}
            className="flex-1 py-2.5 rounded-xl bg-[var(--surface)] text-red-400 hover:bg-[var(--surface-2)] transition-colors"
          >
            删除
          </button>
        </div>

        <ConfirmDialog
          open={showDelete}
          title="删除倒数日"
          message={`确定删除「${cd.name}」吗？不可恢复。`}
          onConfirm={handleDelete}
          onCancel={() => setShowDelete(false)}
        />
      </div>
    </div>
  );
}
