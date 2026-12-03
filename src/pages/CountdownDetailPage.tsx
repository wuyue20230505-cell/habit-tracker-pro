// 倒数日详情页

import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { useI18n } from '../i18n';
import ConfirmDialog from '../components/ConfirmDialog';
import { formatDate, toLocalDateString } from '../utils/date';
import { calcDays, formatRepeat, formatCountdownDate } from '../utils/countdown';
import { solarToLunar, formatLunarDate } from '../utils/lunar';

export default function CountdownDetailPage() {
  const { state, deleteCountdown } = useApp();
  const { t, lang, isEn } = useI18n();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const cd = state.countdowns.find((c) => c.id === id);
  const [showDelete, setShowDelete] = useState(false);

  if (!cd) {
    return (
      <div className="ht-page">
        <div className="flex flex-col items-center justify-center min-h-dvh gap-4">
          <span className="text-5xl">🔍</span>
          <p className="text-[var(--muted)]">{t('countdownDetail.notFound')}</p>
          <button onClick={() => navigate(-1)} className="px-4 py-2 rounded-xl bg-indigo-500 text-white">
            {t('common.back')}
          </button>
        </div>
      </div>
    );
  }

  const { days, label, nextDate } = calcDays(
    cd.targetDate,
    cd.repeat,
    { holidays: cd.skipHolidays, weekends: cd.skipWeekends },
    cd.calendarType,
    undefined,
    lang,
  );
  const displayDate = cd.repeat !== 'none' ? nextDate : cd.targetDate;
  const skipActive = !!(cd.skipHolidays || cd.skipWeekends);

  // 农历显示（仅中文模式展示）
  let lunarText = '';
  if (!isEn && cd.calendarType === 'lunar') {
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
        <button onClick={() => navigate(-1)} className="text-[var(--text-2)] text-sm mb-4 hover:underline">
          ← {t('common.back')}
        </button>

        {/* Hero 区 */}
        <div
          className={`rounded-2xl p-8 mb-5 shadow-lg text-center ${cd.image ? 'text-white' : 'text-white'}`}
          style={heroStyle}
        >
          <div className="mb-2">
            <span className="text-6xl font-extrabold">{days}</span>
            <span className={`${skipActive ? 'text-base' : 'text-2xl'} ml-1 opacity-80`}>
              {skipActive
                ? t(days === 1 ? 'countdown.unitWorkday' : 'countdown.unitWorkdays')
                : t(days === 1 ? 'countdown.unitDay' : 'countdown.unitDays')}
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
            <span className="text-[var(--muted)]">{t('countdownDetail.targetDate')}</span>
            <span className="text-[var(--text)]">
              {!isEn && cd.calendarType === 'lunar' && lunarText
                ? t('countdownDetail.solarSuffix', { date: formatCountdownDate(displayDate) })
                : formatCountdownDate(displayDate)}
            </span>
          </div>
          {!isEn && cd.calendarType === 'lunar' && lunarText && (
            <div className="flex justify-between text-sm">
              <span className="text-[var(--muted)]">{t('countdownDetail.lunarDate')}</span>
              <span className="text-[var(--text)]">{lunarText}</span>
            </div>
          )}
          {!isEn && (
            <div className="flex justify-between text-sm">
              <span className="text-[var(--muted)]">{t('countdownDetail.calendarType')}</span>
              <span className="text-[var(--text)]">
                {cd.calendarType === 'lunar' ? t('countdownDetail.lunar') : t('countdownDetail.solar')}
              </span>
            </div>
          )}
          <div className="flex justify-between text-sm">
            <span className="text-[var(--muted)]">{t('countdownDetail.repeat')}</span>
            <span className="text-[var(--text)]">{formatRepeat(cd.repeat, lang)}</span>
          </div>
          {skipActive && (
            <div className="flex justify-between text-sm">
              <span className="text-[var(--muted)]">{t('countdownDetail.skipRest')}</span>
              <span className="text-[var(--text)]">
                {[
                  cd.skipHolidays && t('countdownDetail.skipHolidays'),
                  cd.skipWeekends && t('countdownDetail.skipWeekends'),
                ]
                  .filter(Boolean)
                  .join(isEn ? ', ' : '、')}
              </span>
            </div>
          )}
          {cd.note && (
            <div className="flex justify-between text-sm">
              <span className="text-[var(--muted)]">{t('countdownDetail.note')}</span>
              <span className="text-[var(--text)]">{cd.note}</span>
            </div>
          )}
          <div className="flex justify-between text-sm">
            <span className="text-[var(--muted)]">{t('countdownDetail.createdAt')}</span>
            <span className="text-[var(--text)]">{formatDate(toLocalDateString(cd.createdAt), lang)}</span>
          </div>
          {cd.pinned && (
            <div className="flex justify-between text-sm">
              <span className="text-[var(--muted)]">{t('countdownDetail.pinned')}</span>
            </div>
          )}
          {cd.remindEnabled && (
            <div className="flex justify-between text-sm">
              <span className="text-[var(--muted)]">{t('countdownDetail.reminded')}</span>
            </div>
          )}
        </div>

        {/* 操作按钮 */}
        <div className="flex gap-3">
          <button
            onClick={() => navigate(`/countdowns/${cd.id}/edit`)}
            className="flex-1 py-2.5 rounded-xl bg-indigo-500 text-white font-medium hover:bg-indigo-600 transition-colors"
          >
            {t('common.edit')}
          </button>
          <button
            onClick={() => setShowDelete(true)}
            className="flex-1 py-2.5 rounded-xl bg-[var(--surface)] text-red-400 hover:bg-[var(--surface-2)] transition-colors"
          >
            {t('common.delete')}
          </button>
        </div>

        <ConfirmDialog
          open={showDelete}
          title={t('countdownDetail.deleteTitle')}
          message={t('countdownDetail.deleteMsg', { name: cd.name })}
          onConfirm={handleDelete}
          onCancel={() => setShowDelete(false)}
        />
      </div>
    </div>
  );
}
