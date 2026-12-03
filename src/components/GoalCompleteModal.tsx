// 目标完成书签弹窗 —— 展示完成时间、进度详情、励志名言

import { useMemo } from 'react';
import { useI18n } from '../i18n';
import { getRandomQuote, goalUnit } from '../utils/goals';
import { diffDays, formatDate, formatDateTime, today } from '../utils/date';
import type { Goal } from '../types';

interface Props {
  open: boolean;
  goal: Goal | null;
  onClose: () => void;
}

export default function GoalCompleteModal({ open, goal, onClose }: Props) {
  const { t, lang } = useI18n();
  const quote = useMemo(() => getRandomQuote(lang), [lang, open]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!open || !goal) return null;

  const timeStr = formatDateTime(new Date(), lang);
  const days = Math.max(1, diffDays(goal.startDate, today()));
  const durStr = days >= 30
    ? t('common.durationMonthsDays', { months: Math.floor(days / 30), days: days % 30 })
    : t('common.durationDays', { days });

  return (
    <div className="ht-overlay" onClick={onClose}>
      <div className="ht-sheet !max-w-sm mx-4" onClick={(e) => e.stopPropagation()}>
        {/* 书签顶部装饰 */}
        <div className="h-1.5 rounded-full bg-indigo-500 mb-4" />

        <div className="text-center mb-4">
          <span className="text-5xl">🏆</span>
          <h2 className="text-xl font-bold text-[var(--text)] mt-2">{t('goalComplete.title')}</h2>
        </div>

        <p className="text-center text-[var(--text)] font-medium text-lg mb-4">
          {goal.emoji} {goal.name}
        </p>

        <div className="space-y-2 mb-4">
          <div className="flex justify-between text-sm">
            <span className="text-[var(--muted)]">{t('goalComplete.progress')}</span>
            <span className="text-[var(--text-2)]">{goal.targetValue} / {goal.targetValue} {goalUnit(goal, lang)}</span>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-[var(--muted)]">{t('goalComplete.duration')}</span>
            <span className="text-[var(--text-2)]">{durStr}</span>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-[var(--muted)]">{t('goalComplete.completedAt')}</span>
            <span className="text-[var(--text-2)]">{timeStr}</span>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-[var(--muted)]">{t('goalComplete.startDate')}</span>
            <span className="text-[var(--text-2)]">{formatDate(goal.startDate, lang)}</span>
          </div>
        </div>

        {/* 名人名言 */}
        <div className="bg-[var(--surface)] rounded-xl p-3 mb-4 text-center">
          <span className="text-indigo-400 text-2xl leading-none">"</span>
          <p className="text-[var(--text-2)] text-sm italic">{quote}</p>
        </div>

        <button
          onClick={onClose}
          className="w-full py-2.5 rounded-xl bg-indigo-500 text-white font-medium hover:bg-indigo-600 transition-colors"
        >
          {t('common.gotIt')}
        </button>
      </div>
    </div>
  );
}
