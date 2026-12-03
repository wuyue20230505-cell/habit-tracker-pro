// 倒数日列表页：彩色卡片 + FAB 新建按钮 + 已过倒数日切换

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { useI18n } from '../i18n';
import { calcDays, formatCountdownDate, isTomorrow } from '../utils/countdown';
import { solarToLunar, formatLunarDate } from '../utils/lunar';
import type { Countdown } from '../types';

export default function CountdownsPage() {
  const { state } = useApp();
  const { t, lang, isEn } = useI18n();
  const navigate = useNavigate();
  const [showPast, setShowPast] = useState(false);

  // 跳过设置 → calcDays 参数
  const skipOf = (c: Countdown) => ({ holidays: c.skipHolidays, weekends: c.skipWeekends });

  // 分类：进行中（未来+重复） vs 已过（仅不重复且已过期）
  const activeList: Countdown[] = [];
  const pastList: Countdown[] = [];

  for (const c of state.countdowns) {
    const { isPast } = calcDays(c.targetDate, c.repeat, skipOf(c), c.calendarType, undefined, lang);
    if (isPast && c.repeat === 'none') {
      pastList.push(c);
    } else {
      activeList.push(c);
    }
  }

  // 各自排序
  const sortActive = (list: Countdown[]) => [...list].sort((a, b) => {
    if (a.pinned && !b.pinned) return -1;
    if (!a.pinned && b.pinned) return 1;
    const da = calcDays(a.targetDate, a.repeat, skipOf(a), a.calendarType, undefined, lang);
    const db = calcDays(b.targetDate, b.repeat, skipOf(b), b.calendarType, undefined, lang);
    return da.days - db.days;
  });

  // 最近过期的排前面（已过天数越少越靠前）
  const sortPast = (list: Countdown[]) => [...list].sort((a, b) => {
    const da = calcDays(a.targetDate, a.repeat, skipOf(a), a.calendarType, undefined, lang);
    const db = calcDays(b.targetDate, b.repeat, skipOf(b), b.calendarType, undefined, lang);
    return da.days - db.days;
  });

  const activeSorted = sortActive(activeList);
  const pastSorted = sortPast(pastList);
  const displayList = showPast ? pastSorted : activeSorted;

  const renderCard = (c: Countdown) => {
    const { days, isPast, label, nextDate } = calcDays(
      c.targetDate,
      c.repeat,
      skipOf(c),
      c.calendarType,
      undefined,
      lang,
    );
    const tomorrow = !isPast && isTomorrow(c.targetDate, c.repeat, c.calendarType);
    const skipActive = !!(c.skipHolidays || c.skipWeekends);

    const displayDate = c.repeat !== 'none' ? nextDate : c.targetDate;
    let dateDisplay = formatCountdownDate(displayDate);
    if (c.calendarType === 'lunar' && !isEn) {
      try {
        const lunar = solarToLunar(displayDate);
        dateDisplay = formatLunarDate(lunar);
      } catch { /* fallback */ }
    }

    return (
      <button
        key={c.id}
        onClick={() => navigate(`/countdowns/${c.id}`)}
        className={`relative rounded-2xl px-5 py-4 text-white text-left w-full transition-all active:scale-[0.99] ${
          isPast ? 'opacity-70' : ''
        } ${c.pinned ? 'shadow-indigo-500/30' : ''}`}
        style={{
          background: c.image ? undefined : c.color,
          backgroundImage: c.image ? `url(${c.image})` : undefined,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          borderColor: c.borderColor || 'transparent',
          borderWidth: c.borderColor ? '4px' : '0',
          borderStyle: 'solid',
          boxShadow: '0 8px 24px rgba(0,0,0,.12)',
          textShadow: c.image ? '0 2px 8px rgba(0,0,0,.4)' : undefined,
        }}
      >
        {c.pinned && <span className="absolute top-3 left-4 text-sm">📌</span>}
        {tomorrow && c.remindEnabled && <span className="absolute top-3 right-4 text-sm">⚠️</span>}

        <div className="flex items-baseline justify-center gap-1 py-1">
          <span className="text-5xl font-extrabold leading-none">{days}</span>
          <span className="text-base font-medium opacity-85">
            {skipActive
              ? t(days === 1 ? 'countdown.unitWorkday' : 'countdown.unitWorkdays')
              : t(days === 1 ? 'countdown.unitDay' : 'countdown.unitDays')}
          </span>
        </div>

        <div className="flex items-end justify-between gap-2 mt-2">
          <p className="font-semibold text-sm truncate">{c.name}</p>
          <p className="text-xs opacity-80 shrink-0">{showPast ? label : (isPast ? label : dateDisplay)}</p>
        </div>
      </button>
    );
  };

  return (
    <div className="ht-page">
      <div className="ht-wrap">
        {/* 头部 */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-3 mb-4">
          <h1 className="ht-title flex-1 min-w-0">{t('countdowns.title')}</h1>
          <div className="flex gap-1.5 shrink-0">
            <button
              onClick={() => setShowPast(false)}
              className={`text-xs px-3 py-1.5 rounded-full font-medium ${
                !showPast ? 'text-white' : ''
              }`}
              style={!showPast ? { background: '#6366f1' } : { background: 'var(--surface)', color: 'var(--muted)' }}
            >
              {t('countdowns.tabActive', { count: activeSorted.length })}
            </button>
            <button
              onClick={() => setShowPast(true)}
              className={`text-xs px-3 py-1.5 rounded-full font-medium ${
                showPast ? 'text-white' : ''
              }`}
              style={showPast ? { background: '#6366f1' } : { background: 'var(--surface)', color: 'var(--muted)' }}
            >
              {t('countdowns.tabPast', { count: pastSorted.length })}
            </button>
          </div>
        </div>

        {/* 列表 */}
        {displayList.length === 0 ? (
          <div className="flex flex-col items-center gap-3 mt-24">
            <span className="text-5xl opacity-60">{showPast ? '📭' : '📅'}</span>
            <span className="text-sm" style={{ color: 'var(--text-2)' }}>
              {showPast ? t('countdowns.emptyPast') : t('countdowns.emptyActive')}
            </span>
            {!showPast && <span className="text-xs" style={{ color: 'var(--muted)' }}>{t('countdowns.emptyHint')}</span>}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {displayList.map(renderCard)}
          </div>
        )}

        {/* FAB */}
        {!showPast && (
          <button
            onClick={() => navigate('/countdowns/new')}
            className="fixed bottom-24 right-6 z-20 w-14 h-14 rounded-full text-white text-3xl flex items-center justify-center shadow-lg shadow-indigo-500/30 active:scale-95 transition-transform"
            style={{ background: '#6366f1' }}
            aria-label={t('countdowns.newAria')}
          >
            +
          </button>
        )}
      </div>
    </div>
  );
}
