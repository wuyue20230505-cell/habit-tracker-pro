-- 修复番茄记录无法按 (user_id,id) upsert 的问题。
-- 旧表只把 id 设为主键，没有 (user_id,id) 唯一约束，客户端 upsert 会报 42P10。
DO $$
BEGIN
  ALTER TABLE user_pomodoro
    ADD CONSTRAINT user_pomodoro_user_id_id_key UNIQUE (user_id, id);
EXCEPTION
  WHEN duplicate_table THEN NULL;
  WHEN duplicate_object THEN NULL;
END $$;
