// 全局按钮点击反馈：触感震动 + 轻柔按压音效（pointerdown 即时触发，不拖慢点击）
// 视觉按压缩放/变暗在 index.css 中统一处理（button/[data-tap]:active）

let initialized = false;
let audioCtx: AudioContext | null = null;
let lastFeedbackAt = 0;

function playTapClick(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!audioCtx) audioCtx = new AudioCtx();
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume();
    }
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(900, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.018);
    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.02);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.022);
  } catch {
    /* 不支持或被浏览器拦截时静默忽略 */
  }
}

export function triggerTapFeedback(): void {
  const now = Date.now();
  if (now - lastFeedbackAt < 35) return;
  lastFeedbackAt = now;
  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate(12);
    }
  } catch {
    /* 不支持的环境静默忽略 */
  }
  playTapClick();
}

export function initTapFeedback(): void {
  if (initialized || typeof document === 'undefined') return;
  initialized = true;

  document.addEventListener(
    'pointerdown',
    (e) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const el = target.closest(
        'button:not(:disabled), a, [role="button"], [data-tap], .cursor-pointer',
      );
      if (!el) return;
      triggerTapFeedback();
    },
    { passive: true },
  );
}
