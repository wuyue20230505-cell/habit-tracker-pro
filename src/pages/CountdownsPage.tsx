// 倒数日列表页：彩色卡片 + FAB 新建按钮 + 已过倒数日切换

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { useI18n } from '../i18n';
import { calcDays, formatCountdownDate, isTomorrow } from '../utils/countdown';
import { solarToLunar, formatLunarDate } from '../utils/lunar';
import { UiIcon } from '../components/AppIcon';
import type { Countdown } from '../types';

export default function CountdownsPage() {
  const { state } = useApp();
  const { t, lang, isEn } = useI18n();
  const navigate = useNavigate();
  const [showPast, setShowPast] = useState(false);

  const skipOf = (c: Countdown) => ({ holidays: c.skipHolidays, weekends: c.skipWeekends });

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

  const sortActive = (list: Countdown[]) => [...list].sort((a, b) => {
    if (a.pinned && !b.pinned) return -1;
    if (!a.pinned && b.pinned) return 1;
    const da = calcDays(a.targetDate, a.repeat, skipOf(a), a.calendarType, undefined, lang);
    const db = calcDays(b.targetDate, b.repeat, skipOf(b), b.calendarType, undefined, lang);
    return da.days - db.days;
  });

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
        type="button"
        onClick={() => navigate(`/countdowns/${c.id}`)}
        className={`relative rounded-[1.35rem] overflow-hidden px-5 py-4 text-white text-left w-full transition-all active:scale-[0.99] ${
          isPast ? 'opacity-70' : ''
        }`}
        style={{
          background: c.image ? undefined : c.color,
          backgroundImage: c.image ? `url(${c.image})` : undefined,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          borderColor: c.borderColor || 'rgba(255,255,255,0.14)',
          borderWidth: c.borderColor ? '3px' : '1px',
          borderStyle: 'solid',
          boxShadow: 'var(--shadow-card)',
          textShadow: c.image ? '0 2px 10px rgba(0,0,0,.45)' : undefined,
        }}
      >
        {/* Soft bottom gradient scrim for legible white text over photos & vibrant fills */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background: c.image
              ? 'linear-gradient(180deg, rgba(0,0,0,0.08) 0%, rgba(0,0,0,0.56) 100%)'
              : 'linear-gradient(180deg, rgba(255,255,255,0.08) 0%, rgba(0,0,0,0.18) 100%)',
          }}
          aria-hidden="true"
        />

        {c.pinned && (
          <span
            className="absolute top-3 left-3.5 z-[1] w-6 h-6 rounded-full flex items-center justify-center backdrop-blur-sm"
            style={{ background: 'rgba(0,0,0,0.24)' }}
          >
            <UiIcon name="pin" size={13} />
          </span>
        )}
        {tomorrow && c.remindEnabled && (
          <span
            className="absolute top-3 right-3.5 z-[1] w-6 h-6 rounded-full flex items-center justify-center backdrop-blur-sm"
            style={{ background: 'rgba(0,0,0,0.24)' }}
          >
            <UiIcon name="bell" size={13} />
          </span>
        )}

        <div className="relative z-[1] flex items-baseline justify-center gap-1.5 py-1.5">
          <span className="ht-display text-5xl font-bold leading-none ht-num">{days}</span>
          <span className="text-sm font-medium opacity-90">
            {skipActive
              ? t(days === 1 ? 'countdown.unitWorkday' : 'countdown.unitWorkdays')
              : t(days === 1 ? 'countdown.unitDay' : 'countdown.unitDays')}
          </span>
        </div>

        <div className="relative z-[1] flex items-end justify-between gap-2 mt-2">
          <p className="font-semibold text-sm truncate">{c.name}</p>
          <p className="text-xs opacity-85 shrink-0 ht-num">{showPast ? label : (isPast ? label : dateDisplay)}</p>
        </div>
      </button>
    );
  };

  return (
    <div className="ht-page">
      <div className="ht-wrap">
        <div className="flex flex-wrap items-center gap-2 sm:gap-3 mb-4">
          <h1 className="ht-title flex-1 min-w-0">{t('countdowns.title')}</h1>
          <div className="flex gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowPast(false)}
              className="text-xs px-3 py-1.5 rounded-lg font-semibold transition-colors"
              style={
                !showPast
                  ? { background: 'var(--accent)', color: 'var(--accent-fg)' }
                  : { background: 'var(--surface)', color: 'var(--muted)', border: '1px solid var(--border)' }
              }
            >
              {t('countdowns.tabActive', { count: activeSorted.length })}
            </button>
            <button
              type="button"
              onClick={() => setShowPast(true)}
              className="text-xs px-3 py-1.5 rounded-lg font-semibold transition-colors"
              style={
                showPast
                  ? { background: 'var(--accent)', color: 'var(--accent-fg)' }
                  : { background: 'var(--surface)', color: 'var(--muted)', border: '1px solid var(--border)' }
              }
            >
              {t('countdowns.tabPast', { count: pastSorted.length })}
            </button>
          </div>
        </div>

        {displayList.length === 0 ? (
          <div className="ht-card p-8 flex flex-col items-center gap-2.5 mt-12 text-center">
            <div
              className="w-12 h-12 rounded-2xl flex items-center justify-center"
              style={{ background: 'var(--surface)', color: 'var(--muted)' }}
            >
              <UiIcon name={showPast ? 'archive' : 'countdowns'} size={22} />
            </div>
            <span className="text-sm font-medium" style={{ color: 'var(--text)' }}>
              {showPast ? t('countdowns.emptyPast') : t('countdowns.emptyActive')}
            </span>
            {!showPast && <span className="text-xs" style={{ color: 'var(--muted)' }}>{t('countdowns.emptyHint')}</span>}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {displayList.map(renderCard)}
          </div>
        )}

        {!showPast && (
          <button
            type="button"
            onClick={() => navigate('/countdowns/new')}
            className="fixed bottom-28 right-6 z-20 w-13 h-13 rounded-full flex items-center justify-center active:scale-95 transition-transform"
            style={{ background: 'var(--accent)', color: 'var(--accent-fg)', boxShadow: 'var(--shadow-float)' }}
            aria-label={t('countdowns.newAria')}
          >
            <UiIcon name="plus" size={24} strokeWidth={2.2} />
          </button>
        )}
      </div>
    </div>
  );
}
