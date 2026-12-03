// 全局按钮点击反馈：触感震动 + 轻柔按压音效（pointerdown 即时触发，不拖慢点击）
// 视觉按压缩放/变暗在 index.css 中统一处理（button/[data-tap]:active）

const FEEDBACK_CACHE_KEY = 'habit-feedback-pref';

let initialized = false;
let audioCtx: AudioContext | null = null;
let lastFeedbackAt = 0;
let soundEnabled = true;
let hapticEnabled = true;

function loadCachedFeedbackSettings(): void {
  try {
    const raw = localStorage.getItem(FEEDBACK_CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as { soundEnabled?: boolean; hapticEnabled?: boolean };
    if (typeof parsed.soundEnabled === 'boolean') soundEnabled = parsed.soundEnabled;
    if (typeof parsed.hapticEnabled === 'boolean') hapticEnabled = parsed.hapticEnabled;
  } catch {
    /* ignore */
  }
}

export function setTapFeedbackSettings(opts: { soundEnabled?: boolean; hapticEnabled?: boolean }): void {
  if (typeof opts.soundEnabled === 'boolean') soundEnabled = opts.soundEnabled;
  if (typeof opts.hapticEnabled === 'boolean') hapticEnabled = opts.hapticEnabled;
  try {
    localStorage.setItem(FEEDBACK_CACHE_KEY, JSON.stringify({ soundEnabled, hapticEnabled }));
  } catch {
    /* ignore */
  }
}

export function getTapFeedbackSettings(): { soundEnabled: boolean; hapticEnabled: boolean } {
  return { soundEnabled, hapticEnabled };
}

export function isHapticEnabled(): boolean {
  return hapticEnabled;
}

export function vibrateIfEnabled(pattern: number | number[] = 15): void {
  if (!hapticEnabled) return;
  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate(pattern);
    }
  } catch {
    /* 不支持的环境静默忽略 */
  }
}

function playTapClick(): void {
  if (!soundEnabled) return;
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
  vibrateIfEnabled(12);
  playTapClick();
}

export function initTapFeedback(): void {
  if (initialized || typeof document === 'undefined') return;
  initialized = true;
  loadCachedFeedbackSettings();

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
