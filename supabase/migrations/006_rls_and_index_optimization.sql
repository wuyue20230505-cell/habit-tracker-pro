-- 006_rls_and_index_optimization.sql
-- 幂等性能优化迁移：
-- 1. 将 8 条 RLS 策略中的 auth.uid() 原地优化为 (select auth.uid())，消除 auth_rls_initplan 逐行求值告警；
-- 2. 清理与复合主键 PRIMARY KEY (user_id, id) 完全重复的历史 UNIQUE 约束/索引，降低写入放大。

-- 1. 已通过 Supabase MCP 在线生效：8 条 RLS 策略 InitPlan 优化
ALTER POLICY "用户只能更新自己的数据" ON public.leaderboard
  WITH CHECK ((select auth.uid()) = user_id);

ALTER POLICY "用户只能修改自己的数据" ON public.leaderboard
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

ALTER POLICY "用户只能读写自己的习惯" ON public.user_habits
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

ALTER POLICY "用户只能读写自己的打卡" ON public.user_checkins
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

ALTER POLICY "用户只能读写自己的番茄" ON public.user_pomodoro
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

ALTER POLICY "用户只能读写自己的目标" ON public.user_goals
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

ALTER POLICY "用户只能读写自己的倒数日" ON public.user_countdowns
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

ALTER POLICY "用户只能读写自己的设置" ON public.user_settings
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

-- 2. 删除与复合主键重复的 3 个历史唯一约束（保留 PRIMARY KEY (user_id, id)）
ALTER TABLE public.user_habits   DROP CONSTRAINT IF EXISTS user_habits_user_id_id_key;
ALTER TABLE public.user_checkins DROP CONSTRAINT IF EXISTS user_checkins_user_id_id_key;
ALTER TABLE public.user_pomodoro DROP CONSTRAINT IF EXISTS user_pomodoro_unique;
ALTER TABLE public.user_pomodoro DROP CONSTRAINT IF EXISTS user_pomodoro_user_id_id_key;
