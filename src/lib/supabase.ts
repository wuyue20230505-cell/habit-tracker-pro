import { createClient, type SupabaseClient } from '@supabase/supabase-js';
export type { SupabaseClient, User } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

let cachedClient: SupabaseClient | null | undefined;
let testOverride: SupabaseClient | null | undefined;

export function hasSupabaseConfig(): boolean {
  return Boolean(url && key && !url.startsWith('your-') && !key.startsWith('your-'));
}

/**
 * 惰性创建 Supabase 客户端：
 * 避免模块加载时立即实例化并在用户同意隐私政策前发起后台 token 刷新请求。
 * 只有在 PrivacyGate 放行后业务层真正调用时才会创建。
 */
export function getSupabase(): SupabaseClient | null {
  if (testOverride !== undefined) return testOverride;
  if (cachedClient !== undefined) return cachedClient;
  if (!hasSupabaseConfig()) {
    cachedClient = null;
    return null;
  }
  try {
    cachedClient = createClient(url!, key!);
  } catch {
    cachedClient = null;
  }
  return cachedClient;
}

/** 仅供单元测试注入 Mock 客户端 */
export function setSupabaseClientForTest(client: SupabaseClient | null | undefined): void {
  testOverride = client;
}
