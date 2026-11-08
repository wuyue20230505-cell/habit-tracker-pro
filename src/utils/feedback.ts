// 全局按钮点击反馈：轻微震动（Android WebView 支持 navigator.vibrate，其他平台静默忽略）
// 视觉按压反馈在 index.css 中（button:active 亮度变化）

let initialized = false;

export function initTapFeedback(): void {
  if (initialized || typeof document === 'undefined') return;
  initialized = true;

  document.addEventListener('click', (e) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    // 覆盖所有常见可点击元素；小程序 tapFeedback 用的是 light 级短震
    const el = target.closest(
      'button, a, [role="button"], [data-tap], input, select, textarea, label, .cursor-pointer',
    );
    if (!el) return;
    try {
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        navigator.vibrate(15);
      }
    } catch {
      /* 不支持的环境静默忽略 */
    }
  });
}
