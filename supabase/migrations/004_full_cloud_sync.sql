-- 004_full_cloud_sync.sql
-- 幂等全量云同步迁移：
-- 1. 修复 user_habits / user_checkins / user_pomodoro 的复合主键 (user_id, id) 与 updated_at 列，
--    彻底消除多账号导入同一份小程序备份触发 23505 主键冲突的问题。
-- 2. 新建 user_goals / user_countdowns / user_settings 三张表并开启严格 RLS。
--    user_settings 兼存用户设置与自定义头像 (avatar_data)，彻底解决 JWT user_metadata 膨胀问题。
--
-- 可重复执行（幂等），请在 Supabase Dashboard -> SQL Editor 中粘贴运行。

-- ============================================================
-- 1. 现有三表补齐 updated_at（回填历史 created_at）+ 升级复合主键 (user_id, id)
-- ============================================================

DO $$
DECLARE
  tbl TEXT;
  pk_name TEXT;
  pk_cols TEXT[];
BEGIN
  FOREACH tbl IN ARRAY ARRAY['user_habits', 'user_checkins', 'user_pomodoro'] LOOP
    IF to_regclass('public.' || tbl) IS NULL THEN
      CONTINUE;
    END IF;

    -- 1.1 补齐 updated_at 并用历史 created_at 回填，避免老数据伪装成"刚修改"覆盖本机新编辑
    EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ', tbl);
    EXECUTE format('UPDATE public.%I SET updated_at = COALESCE(created_at, NOW()) WHERE updated_at IS NULL', tbl);
    EXECUTE format('ALTER TABLE public.%I ALTER COLUMN updated_at SET DEFAULT NOW()', tbl);
    EXECUTE format('ALTER TABLE public.%I ALTER COLUMN updated_at SET NOT NULL', tbl);

    -- 1.2 若当前主键不是 (user_id, id)，则安全切换为复合主键
    SELECT
      c.conname,
      ARRAY(
        SELECT a.attname
        FROM unnest(c.conkey) WITH ORDINALITY AS k(attnum, ord)
        JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum
        ORDER BY k.ord
      )
    INTO pk_name, pk_cols
    FROM pg_constraint c
    WHERE c.conrelid = ('public.' || tbl)::regclass
      AND c.contype = 'p';

    IF pk_cols IS DISTINCT FROM ARRAY['user_id', 'id'] THEN
      IF pk_name IS NOT NULL THEN
        EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT %I', tbl, pk_name);
      END IF;
      EXECUTE format('ALTER TABLE public.%I ADD PRIMARY KEY (user_id, id)', tbl);
    END IF;

    -- 1.3 开启行级隔离 RLS（仅表存在时执行，确保纯新库幂等）
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
  END LOOP;
END $$;

-- 规范现有三表的严格 RLS 策略（USING + WITH CHECK）
DO $$
BEGIN
  IF to_regclass('public.user_habits') IS NOT NULL THEN
    DROP POLICY IF EXISTS "用户只能读写自己的习惯" ON user_habits;
    CREATE POLICY "用户只能读写自己的习惯"
      ON user_habits FOR ALL
      USING (auth.uid() = user_id)
      WITH CHECK (auth.uid() = user_id);
  END IF;

  IF to_regclass('public.user_checkins') IS NOT NULL THEN
    DROP POLICY IF EXISTS "用户只能读写自己的打卡" ON user_checkins;
    CREATE POLICY "用户只能读写自己的打卡"
      ON user_checkins FOR ALL
      USING (auth.uid() = user_id)
      WITH CHECK (auth.uid() = user_id);
  END IF;

  IF to_regclass('public.user_pomodoro') IS NOT NULL THEN
    DROP POLICY IF EXISTS "用户只能读写自己的番茄" ON user_pomodoro;
    CREATE POLICY "用户只能读写自己的番茄"
      ON user_pomodoro FOR ALL
      USING (auth.uid() = user_id)
      WITH CHECK (auth.uid() = user_id);
  END IF;
END $$;

-- ============================================================
-- 2. 新建缺失业务表：user_goals / user_countdowns / user_settings
-- ============================================================

CREATE TABLE IF NOT EXISTS user_goals (
  user_id    UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  id         UUID NOT NULL,
  goal_data  JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, id)
);

CREATE INDEX IF NOT EXISTS idx_user_goals_user_id ON user_goals (user_id);

CREATE TABLE IF NOT EXISTS user_countdowns (
  user_id        UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  id             UUID NOT NULL,
  countdown_data JSONB NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, id)
);

CREATE INDEX IF NOT EXISTS idx_user_countdowns_user_id ON user_countdowns (user_id);

CREATE TABLE IF NOT EXISTS user_settings (
  user_id       UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  settings_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  avatar_data   TEXT,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- RLS for new tables
ALTER TABLE user_goals      ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_countdowns ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_settings   ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  DROP POLICY IF EXISTS "用户只能读写自己的目标" ON user_goals;
  CREATE POLICY "用户只能读写自己的目标"
    ON user_goals FOR ALL
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

  DROP POLICY IF EXISTS "用户只能读写自己的倒数日" ON user_countdowns;
  CREATE POLICY "用户只能读写自己的倒数日"
    ON user_countdowns FOR ALL
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

  DROP POLICY IF EXISTS "用户只能读写自己的设置" ON user_settings;
  CREATE POLICY "用户只能读写自己的设置"
    ON user_settings FOR ALL
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);
END $$;

-- ============================================================
-- 3. 服务端一次性兜底迁出老账号 JWT 中的 Base64 大图头像 & 清理排行榜大图
--    即使老账号 JWT 已超大导致前端 /auth/v1/user 被 431 拒绝，执行本迁移后
--    下次刷新或重新登录即可立刻恢复轻量 JWT，且不再通过排行榜消耗 5GB 免费月流量。
-- ============================================================

DO $$
BEGIN
  -- 3.1 把 auth.users.raw_user_meta_data.avatar 中的 data:image/* 迁到 user_settings.avatar_data
  INSERT INTO public.user_settings (user_id, settings_data, avatar_data, updated_at)
  SELECT
    u.id,
    '{}'::jsonb,
    u.raw_user_meta_data->>'avatar',
    NOW()
  FROM auth.users u
  WHERE u.raw_user_meta_data->>'avatar' LIKE 'data:image/%'
  ON CONFLICT (user_id) DO UPDATE
    SET avatar_data = COALESCE(public.user_settings.avatar_data, EXCLUDED.avatar_data);

  -- 3.2 将 auth.users.raw_user_meta_data.avatar 替换为短标记 'custom'
  UPDATE auth.users
  SET raw_user_meta_data = jsonb_set(raw_user_meta_data, '{avatar}', '"custom"'::jsonb)
  WHERE raw_user_meta_data->>'avatar' LIKE 'data:image/%';
EXCEPTION
  WHEN insufficient_privilege THEN
    RAISE NOTICE '跳过 auth.users 服务端头像迁移（当前角色无 auth.users 写权限，将由客户端登录时自动迁出）';
END $$;

-- 3.3 清理公共 leaderboard 表中历史残留的 Base64 大图，改为轻量 DiceBear URL
DO $$
BEGIN
  IF to_regclass('public.leaderboard') IS NOT NULL THEN
    UPDATE public.leaderboard
    SET avatar_emoji = 'https://api.dicebear.com/7.x/thumbs/svg?seed=' || substr(user_id::text, 1, 8)
    WHERE avatar_emoji LIKE 'data:%';
  END IF;
END $$;
