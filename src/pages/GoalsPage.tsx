// 目标列表页：标签切换 + 目标卡片 + 新建表单

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import GoalForm from '../components/GoalForm';
import { showToast } from '../utils/toast';
import { today } from '../utils/date';
import {
  CATEGORY_COLORS,
  goalProgress,
  formatGoalRange,
  isOverdue,
  goalMode,
  goalModeLabel,
  goalCurrentValue,
  goalMet,
  quotaUsed,
  quotaRemaining,
} from '../utils/goals';
import type { GoalFormData } from '../components/GoalForm';
import type { GoalStatus } from '../types';

export default function GoalsPage() {
  const { state, addGoal } = useApp();
  const navigate = useNavigate();
  const [tab, setTab] = useState<GoalStatus>('active');
  const [showForm, setShowForm] = useState(false);

  const goals = state.goals.filter((g) => g.status === tab);

  const activeCount = state.goals.filter((g) => g.status === 'active').length;
  const completedCount = state.goals.filter((g) => g.status === 'completed').length;
  const abandonedCount = state.goals.filter((g) => g.status === 'abandoned').length;

  const handleCreate = (data: GoalFormData) => {
    addGoal({ ...data, startDate: today() });
    setShowForm(false);
    showToast('已创建');
  };

  const tabs: { key: GoalStatus; label: string; count: number }[] = [
    { key: 'active', label: '进行中', count: activeCount },
    { key: 'completed', label: '已结束', count: completedCount },
    { key: 'abandoned', label: '已放弃', count: abandonedCount },
  ];

  return (
    <div className="ht-page">
      <div className="ht-wrap">
        {/* 头部 */}
        <div className="flex items-center gap-3 mb-4">
          <h1 className="ht-title">我的目标</h1>
          <p className="ht-sub flex-1">{activeCount} 个进行中</p>
          <button onClick={() => setShowForm(true)} className="ht-btn-primary">+ 新建</button>
        </div>

        {/* 状态标签 */}
        <div className="flex gap-2 mb-4">
          {tabs.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`ht-tab ${tab === t.key ? 'ht-tab-active' : ''}`}
            >
              {t.label} {t.count}
            </button>
          ))}
        </div>

        {/* 目标列表 */}
        {goals.length === 0 ? (
          <div className="flex flex-col items-center gap-3 mt-24">
            <span className="text-5xl opacity-60">🎯</span>
            <span className="text-sm" style={{ color: 'var(--text-2)' }}>
              {tab === 'active' ? '还没有进行中的目标' : tab === 'completed' ? '还没有结束的目标' : '还没有放弃的目标'}
            </span>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            {goals.map((g) => {
              const mode = goalMode(g);
              const exceeded = g.status === 'completed' && !goalMet(g);
              const pct = g.status === 'completed' && goalMet(g) ? 100 : goalProgress(g);
              const overdue = isOverdue(g);
              const line = mode === 'quit-streak'
                ? `连续 ${goalCurrentValue(g)} 天 · 目标 ${g.targetValue} 天`
                : mode === 'quit-quota'
                  ? (g.status === 'completed'
                      ? `周期结束 · 用 ${quotaUsed(g)}/${g.targetValue} 次`
                      : `已用 ${quotaUsed(g)}/${g.targetValue} 次 · 剩 ${quotaRemaining(g)} 次`)
                  : `${g.currentValue}/${g.targetValue}${g.unit} · ${pct}%`;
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
                    style={{ background: CATEGORY_COLORS[g.category] + '22' }}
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
                          {goalModeLabel(g)}
                        </span>
                      )}
                      <span
                        className="text-[10px] px-1.5 py-0.5 rounded-full text-white shrink-0"
                        style={{ background: CATEGORY_COLORS[g.category] }}
                      >
                        {g.category}
                      </span>
                    </div>

                    {/* 进度条 */}
                    <div className="h-1.5 rounded-full overflow-hidden mb-1.5" style={{ background: 'var(--border)' }}>
                      <div
                        className="h-full rounded-full transition-all"
                        style={{ width: `${pct}%`, background: exceeded ? '#ef4444' : CATEGORY_COLORS[g.category] }}
                      />
                    </div>

                    <div className="flex items-center gap-2 text-[11px]">
                      <span className="font-semibold" style={{ color: '#6366f1' }}>{line}</span>
                      <div className="flex items-center gap-1 flex-1 justify-end min-w-0">
                        {exceeded && <span className="text-red-500 px-1 py-0.5 rounded" style={{ background: 'rgba(239,68,68,.1)' }}>未达标</span>}
                        {overdue && !exceeded && <span className="text-red-500 px-1 py-0.5 rounded" style={{ background: 'rgba(239,68,68,.1)' }}>已到期</span>}
                        <span className="truncate" style={{ color: 'var(--muted)' }}>{formatGoalRange(g)}</span>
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
