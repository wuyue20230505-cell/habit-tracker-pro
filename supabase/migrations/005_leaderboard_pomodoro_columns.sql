-- 005_leaderboard_pomodoro_columns.sql
-- 幂等增量迁移：补全 leaderboard 表中代码已读写的 4 个排行统计字段（含非空规范与默认值）及降序索引
-- 可重复执行，请在 Supabase Dashboard -> SQL Editor 中运行。

ALTER TABLE public.leaderboard
  ADD COLUMN IF NOT EXISTS daily_checkins   INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS daily_pomodoro   INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS weekly_pomodoro  INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS monthly_pomodoro INTEGER NOT NULL DEFAULT 0;

UPDATE public.leaderboard
SET
  daily_checkins   = COALESCE(daily_checkins, 0),
  daily_pomodoro   = COALESCE(daily_pomodoro, 0),
  weekly_pomodoro  = COALESCE(weekly_pomodoro, 0),
  monthly_pomodoro = COALESCE(monthly_pomodoro, 0)
WHERE
  daily_checkins IS NULL
  OR daily_pomodoro IS NULL
  OR weekly_pomodoro IS NULL
  OR monthly_pomodoro IS NULL;

ALTER TABLE public.leaderboard
  ALTER COLUMN daily_checkins   SET DEFAULT 0,
  ALTER COLUMN daily_checkins   SET NOT NULL,
  ALTER COLUMN daily_pomodoro   SET DEFAULT 0,
  ALTER COLUMN daily_pomodoro   SET NOT NULL,
  ALTER COLUMN weekly_pomodoro  SET DEFAULT 0,
  ALTER COLUMN weekly_pomodoro  SET NOT NULL,
  ALTER COLUMN monthly_pomodoro SET DEFAULT 0,
  ALTER COLUMN monthly_pomodoro SET NOT NULL;

CREATE INDEX IF NOT EXISTS idx_lb_daily_pomo   ON public.leaderboard (daily_pomodoro DESC);
CREATE INDEX IF NOT EXISTS idx_lb_weekly_pomo  ON public.leaderboard (weekly_pomodoro DESC);
CREATE INDEX IF NOT EXISTS idx_lb_monthly_pomo ON public.leaderboard (monthly_pomodoro DESC);
CREATE INDEX IF NOT EXISTS idx_lb_total_pomo   ON public.leaderboard (total_pomodoro DESC);
CREATE INDEX IF NOT EXISTS idx_lb_updated_at   ON public.leaderboard (updated_at DESC);
