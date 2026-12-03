// 目标列表页：标签切换 + 目标卡片 + 新建表单

import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { useApp } from '../context/AppContext';
import { useI18n } from '../i18n';
import GoalForm from '../components/GoalForm';
import { showToast } from '../utils/toast';
import { today } from '../utils/date';
import {
  getCategoryColor,
  getGoalCategoryLabel,
  goalProgress,
  formatGoalRange,
  isOverdue,
  goalMode,
  goalModeLabel,
  goalCurrentValue,
  goalUnit,
  goalMet,
  quotaUsed,
  quotaRemaining,
  quotaOver,
} from '../utils/goals';
import type { GoalFormData } from '../components/GoalForm';
import type { GoalStatus } from '../types';

export default function GoalsPage() {
  const { state, addGoal, refreshGoals } = useApp();
  const { t, lang, isEn } = useI18n();
  const navigate = useNavigate();
  const [tab, setTab] = useState<GoalStatus>('active');
  const [showForm, setShowForm] = useState(false);

  // 进入目标页或切回前台跨天时，自动结算到期/达标目标
  useEffect(() => {
    refreshGoals();
    const onVis = () => {
      if (document.visibilityState === 'visible') refreshGoals();
    };
    document.addEventListener('visibilitychange', onVis);
    let capHandle: { remove: () => void } | undefined;
    if (Capacitor.isNativePlatform()) {
      CapacitorApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive) refreshGoals();
      }).then((h) => { capHandle = h; }).catch(() => {});
    }
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      capHandle?.remove();
    };
  }, [refreshGoals]);

  const goals = state.goals.filter((g) => g.status === tab);

  const activeCount = state.goals.filter((g) => g.status === 'active').length;
  const completedCount = state.goals.filter((g) => g.status === 'completed').length;
  const abandonedCount = state.goals.filter((g) => g.status === 'abandoned').length;

  const handleCreate = (data: GoalFormData) => {
    addGoal({ ...data, startDate: today() });
    setShowForm(false);
    showToast(t('common.created'));
  };

  const tabs: { key: GoalStatus; label: string; count: number }[] = [
    { key: 'active', label: t('goals.tabActive'), count: activeCount },
    { key: 'completed', label: t('goals.tabCompleted'), count: completedCount },
    { key: 'abandoned', label: t('goals.tabAbandoned'), count: abandonedCount },
  ];

  return (
    <div className="ht-page">
      <div className="ht-wrap">
        {/* 头部 */}
        <div className="flex items-center gap-3 mb-4">
          <h1 className="ht-title">{t('goals.title')}</h1>
          <p className="ht-sub flex-1">{t('goals.activeCount', { count: activeCount })}</p>
          <button onClick={() => setShowForm(true)} className="ht-btn-primary">{t('common.new')}</button>
        </div>

        {/* 状态标签 */}
        <div className="flex gap-2 mb-4">
          {tabs.map((item) => (
            <button
              key={item.key}
              onClick={() => setTab(item.key)}
              className={`ht-tab ${tab === item.key ? 'ht-tab-active' : ''}`}
            >
              {item.label} {item.count}
            </button>
          ))}
        </div>

        {/* 目标列表 */}
        {goals.length === 0 ? (
          <div className="flex flex-col items-center gap-3 mt-24">
            <span className="text-5xl opacity-60">🎯</span>
            <span className="text-sm" style={{ color: 'var(--text-2)' }}>
              {tab === 'active'
                ? t('goals.emptyActive')
                : tab === 'completed'
                  ? t('goals.emptyCompleted')
                  : t('goals.emptyAbandoned')}
            </span>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            {goals.map((g) => {
              const mode = goalMode(g);
              const catColor = getCategoryColor(g.category);
              const overNow = mode === 'quit-quota' && quotaOver(g) > 0;
              const exceeded = (g.status === 'completed' && !goalMet(g)) || overNow;
              const pct = g.status === 'completed' && goalMet(g) ? 100 : goalProgress(g);
              const overdue = isOverdue(g);
              const unit = goalUnit(g, lang);
              const unitSuffix = unit ? (isEn ? ` ${unit}` : unit) : '';
              const line = mode === 'quit-streak'
                ? t('goals.lineStreak', { current: goalCurrentValue(g), target: g.targetValue })
                : mode === 'quit-quota'
                  ? (g.status === 'completed'
                      ? t('goals.lineQuotaEnded', { used: quotaUsed(g), target: g.targetValue })
                      : overNow
                        ? t('goals.lineQuotaOver', { over: quotaOver(g), used: quotaUsed(g), target: g.targetValue })
                        : g.targetValue === 0
                          ? t('goals.lineQuotaZero')
                          : t('goals.lineQuotaActive', {
                              used: quotaUsed(g),
                              target: g.targetValue,
                              remaining: quotaRemaining(g),
                            }))
                  : `${g.currentValue}/${g.targetValue}${unitSuffix} · ${pct}%`;
              return (
                <button
                  key={g.id}
                  onClick={() => navigate(`/goals/${g.id}`)}
                  className={`flex items-center gap-3 p-4 rounded-2xl text-left transition-all active:scale-[0.99] ${
                    g.status === 'abandoned' ? 'opacity-55' : ''
                  }`}
                  style={{
                    background: 'var(--card)',
                    border: '1px solid var(--border)',
                    boxShadow: '0 2px 8px rgba(180,150,90,.06)',
                  }}
                >
                  {/* 图标 */}
                  <div
                    className="w-11 h-11 rounded-xl flex items-center justify-center text-xl shrink-0 overflow-hidden"
                    style={{ background: catColor + '22' }}
                  >
                    {g.iconImage ? (
                      <img src={g.iconImage} className="w-full h-full object-cover" alt="" />
                    ) : (
                      <span>{g.emoji}</span>
                    )}
                  </div>

                  {/* 信息 */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 mb-1.5">
                      <span className="font-semibold text-sm truncate" style={{ color: 'var(--text)' }}>{g.name}</span>
                      {mode !== 'build' && (
                        <span
                          className="text-[10px] px-1.5 py-0.5 rounded shrink-0"
                          style={{
                            color: mode === 'quit-quota' ? '#6366f1' : '#f97316',
                            background: mode === 'quit-quota' ? 'rgba(99,102,241,.12)' : 'rgba(249,115,22,.12)',
                          }}
                        >
                          {goalModeLabel(g, lang)}
                        </span>
                      )}
                      <span
                        className="text-[10px] px-1.5 py-0.5 rounded-full text-white shrink-0"
                        style={{ background: catColor }}
                      >
                        {getGoalCategoryLabel(g.category, lang)}
                      </span>
                    </div>

                    {/* 进度条 */}
                    <div className="h-1.5 rounded-full overflow-hidden mb-1.5" style={{ background: 'var(--border)' }}>
                      <div
                        className="h-full rounded-full transition-all"
                        style={{ width: `${pct}%`, background: exceeded ? '#ef4444' : catColor }}
                      />
                    </div>

                    <div className="flex items-center gap-2 text-[11px]">
                      <span className="font-semibold" style={{ color: '#6366f1' }}>{line}</span>
                      <div className="flex items-center gap-1 flex-1 justify-end min-w-0">
                        {exceeded && (
                          <span className="text-red-500 px-1 py-0.5 rounded" style={{ background: 'rgba(239,68,68,.1)' }}>
                            {t('goals.badgeExceeded')}
                          </span>
                        )}
                        {overdue && !exceeded && (
                          <span className="text-red-500 px-1 py-0.5 rounded" style={{ background: 'rgba(239,68,68,.1)' }}>
                            {t('goals.badgeOverdue')}
                          </span>
                        )}
                        <span className="truncate" style={{ color: 'var(--muted)' }}>{formatGoalRange(g, lang)}</span>
                      </div>
                    </div>
                  </div>

                  <span className="text-xl shrink-0" style={{ color: 'var(--muted-2)' }}>›</span>
                </button>
              );
            })}
          </div>
        )}

        {/* 新建表单 */}
        <GoalForm open={showForm} onClose={() => setShowForm(false)} onSubmit={handleCreate} />
      </div>
    </div>
  );
}
