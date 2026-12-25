import { useEffect, useMemo, useRef, useState } from 'react';
import {
  MASCOT_BUBBLES,
  MASCOT_STATE_META,
  getMascotBubble,
  getMascotImagePath,
  normalizeMascotLocale,
  type FocusViolationReason,
  type MascotState,
  type OutReason,
} from '../config/focusMascotConfig';
import { useI18n } from '../i18n';
import { vibrateIfEnabled } from '../utils/feedback';

interface FocusMascotProps {
  state: MascotState;
  locale: string;
  strikes: number;
  maxStrikes: number;
  violationReason?: FocusViolationReason;
  outReason?: OutReason;
  graceCountdown: number | null;
  recoveryCountdown: number | null;
  cameraEnabled: boolean;
  bubbleSeed: number;
}

const MASCOT_KEYFRAMES = `
@keyframes mascot-breathe {
  0%, 100% { transform: translateY(0) scale(1, 1); }
  50% { transform: translateY(-3px) scale(1.018, 0.988); }
}
@keyframes mascot-tilt {
  0%, 100% { transform: rotate(-3deg) translateY(0); }
  50% { transform: rotate(3.5deg) translateY(-2px); }
}
@keyframes mascot-slam {
  0% { transform: scale(1.08) translateY(-9px); }
  20% { transform: scale(0.95) translateY(4px) rotate(-2deg); }
  40% { transform: scale(1.03) translateY(-2px) rotate(2deg); }
  60% { transform: scale(0.98) translateY(1px) rotate(-1deg); }
  100% { transform: scale(1) translateY(0) rotate(0); }
}
@keyframes mascot-stamp {
  0% { transform: scale(1.34) rotate(-8deg); opacity: 0.72; }
  45% { transform: scale(0.93) rotate(2deg); opacity: 1; }
  70% { transform: scale(1.04) rotate(-1deg); }
  100% { transform: scale(1) rotate(0); }
}
@keyframes mascot-nap {
  0%, 100% { transform: translateY(0) scale(1, 1); }
  50% { transform: translateY(3px) scale(1.02, 0.975); }
}
@keyframes mascot-cheer {
  0%, 100% { transform: translateY(0) scale(1) rotate(0); }
  25% { transform: translateY(-9px) scale(1.045) rotate(-3deg); }
  50% { transform: translateY(0) scale(1) rotate(0); }
  75% { transform: translateY(-7px) scale(1.035) rotate(3deg); }
}
@keyframes mascot-pet-squish {
  0% { transform: scale(1, 1); }
  20% { transform: scale(1.11, 0.87) translateY(4px); }
  42% { transform: scale(0.94, 1.08) translateY(-7px); }
  64% { transform: scale(1.04, 0.96) translateY(-1px); }
  82% { transform: scale(0.985, 1.015); }
  100% { transform: scale(1, 1); }
}
@keyframes mascot-fx-twinkle {
  0%, 100% { opacity: 0.15; transform: scale(0.6) translateY(2px); }
  50% { opacity: 0.95; transform: scale(1.15) translateY(-6px); }
}
@keyframes mascot-fx-zzz {
  0% { opacity: 0; transform: translate(0, 8px) scale(0.65); }
  28% { opacity: 0.9; }
  100% { opacity: 0; transform: translate(14px, -26px) scale(1.12); }
}
@keyframes mascot-fx-steam {
  0% { opacity: 0; transform: translateY(5px); }
  45% { opacity: 0.65; }
  100% { opacity: 0; transform: translateY(-15px); }
}
@keyframes mascot-fx-shock {
  0% { opacity: 0; transform: scale(0.5); }
  35% { opacity: 0.72; transform: scale(0.95); }
  100% { opacity: 0; transform: scale(1.42); }
}
@keyframes mascot-fx-confetti {
  0% { opacity: 0; transform: translateY(-10px) rotate(0deg); }
  20% { opacity: 1; }
  82% { opacity: 1; }
  100% { opacity: 0; transform: translateY(112px) rotate(220deg); }
}
@keyframes mascot-fx-heart {
  0% { opacity: 0; transform: translate(0, 0) scale(0.45); }
  22% { opacity: 1; transform: translate(calc(var(--hx) * 0.42), calc(var(--hy) * 0.42)) scale(1.12); }
  100% { opacity: 0; transform: translate(var(--hx), var(--hy)) scale(0.72); }
}
@keyframes mascot-fx-question {
  0%, 100% { transform: translateY(0) rotate(-6deg); opacity: 0.85; }
  50% { transform: translateY(-7px) rotate(6deg); opacity: 1; }
}
.mascot-anim-focused { animation: mascot-breathe 3.6s ease-in-out infinite; }
.mascot-anim-suspicious { animation: mascot-tilt 2.2s ease-in-out infinite; }
.mascot-anim-warning { animation: mascot-slam 0.65s ease-out infinite; }
.mascot-anim-out { animation: mascot-stamp 0.45s cubic-bezier(0.22, 1, 0.36, 1) 1 forwards; }
.mascot-anim-break { animation: mascot-nap 4.2s ease-in-out infinite; }
.mascot-anim-celebrate { animation: mascot-cheer 1.3s ease-in-out infinite; }
.mascot-pet-squish { animation: mascot-pet-squish 0.72s cubic-bezier(0.22, 1, 0.36, 1) 1; }
.mascot-fx-heart {
  position: absolute;
  left: 50%;
  top: 40%;
  pointer-events: none;
  animation: mascot-fx-heart 1.05s cubic-bezier(0.18, 0.9, 0.32, 1) forwards;
}
`;

const HEART_BURSTS = [
  { hx: -52, hy: -38, color: '#f27c8e', glyph: '♥', delay: 0 },
  { hx: -20, hy: -62, color: '#f5a6b3', glyph: '♡', delay: 60 },
  { hx: 14, hy: -58, color: '#f2c96b', glyph: '✦', delay: 110 },
  { hx: 48, hy: -34, color: '#f27c8e', glyph: '♥', delay: 40 },
  { hx: 0, hy: -72, color: '#e07a5f', glyph: '♥', delay: 90 },
];

export default function FocusMascot({
  state,
  locale,
  strikes,
  maxStrikes,
  violationReason,
  outReason,
  graceCountdown,
  recoveryCountdown,
  cameraEnabled,
  bubbleSeed,
}: FocusMascotProps) {
  const { t } = useI18n();
  const loc = normalizeMascotLocale(locale);
  const [petCount, setPetCount] = useState(0);
  const [isPetted, setIsPetted] = useState(false);
  const [burstKey, setBurstKey] = useState(0);
  const petTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (petTimerRef.current !== null) {
        window.clearTimeout(petTimerRef.current);
      }
    };
  }, []);

  const imgSrc = getMascotImagePath(state, 'webp');
  const alt = MASCOT_STATE_META[state].alt[loc];
  const isUrgent = state === 'warning' || state === 'out';

  const baseBubbleText = useMemo(
    () =>
      getMascotBubble({
        state,
        locale: loc,
        strikes,
        maxStrikes,
        violationReason,
        outReason,
        seed: bubbleSeed,
      }),
    [state, loc, strikes, maxStrikes, violationReason, outReason, bubbleSeed],
  );

  const petBubbles = MASCOT_BUBBLES[loc].petted;
  const bubbleText =
    isPetted && !isUrgent
      ? petBubbles[Math.abs(petCount - 1) % petBubbles.length]
      : baseBubbleText;

  const handlePet = () => {
    if (typeof window === 'undefined') return;
    vibrateIfEnabled(12);
    setIsPetted(true);
    setPetCount((n) => n + 1);
    setBurstKey((n) => n + 1);
    if (petTimerRef.current !== null) {
      window.clearTimeout(petTimerRef.current);
    }
    petTimerRef.current = window.setTimeout(() => {
      setIsPetted(false);
      petTimerRef.current = null;
    }, 1700);
  };

  const bubbleStyle =
    state === 'out'
      ? {
          background: 'rgba(217, 72, 72, 0.14)',
          borderColor: 'rgba(217, 72, 72, 0.34)',
          color: 'var(--red)',
        }
      : state === 'warning'
        ? {
            background: 'rgba(217, 119, 54, 0.16)',
            borderColor: 'rgba(217, 119, 54, 0.38)',
            color: 'var(--orange)',
          }
        : state === 'suspicious'
          ? {
              background: 'rgba(242, 201, 107, 0.20)',
              borderColor: 'rgba(217, 155, 54, 0.38)',
              color: 'var(--text)',
            }
          : state === 'celebrate'
            ? {
                background: 'rgba(34, 160, 107, 0.13)',
                borderColor: 'rgba(34, 160, 107, 0.30)',
                color: 'var(--green)',
              }
            : isPetted
              ? {
                  background: 'var(--accent-soft)',
                  borderColor: 'var(--accent-border)',
                  color: 'var(--accent)',
                }
              : {
                  background: 'var(--card)',
                  borderColor: 'var(--border)',
                  color: 'var(--text)',
                  boxShadow: 'var(--shadow-card)',
                };

  const haloColor =
    state === 'out'
      ? 'rgba(217, 72, 72, 0.22)'
      : state === 'warning'
        ? 'rgba(217, 119, 54, 0.22)'
        : state === 'celebrate'
          ? 'rgba(34, 160, 107, 0.20)'
          : isPetted
            ? 'rgba(242, 124, 142, 0.28)'
            : 'rgba(242, 201, 107, 0.18)';

  const livesLeft = Math.max(0, maxStrikes - strikes);

  return (
    <div className="flex flex-col items-center w-full max-w-xs select-none">
      <style>{MASCOT_KEYFRAMES}</style>

      {/* Theme-unified speech bubble */}
      <div
        className={`relative px-4 py-2 rounded-2xl border backdrop-blur-md text-xs sm:text-[13px] font-medium text-center transition-all duration-300 ${
          state === 'warning' ? 'animate-pulse' : ''
        }`}
        style={bubbleStyle}
      >
        <span>{bubbleText}</span>
        {graceCountdown !== null && state === 'suspicious' && (
          <span
            className="ml-1.5 inline-flex items-center px-1.5 py-0.5 rounded-full text-[11px] ht-num font-semibold"
            style={{ background: 'var(--surface)', color: 'var(--text)' }}
          >
            {graceCountdown}s
          </span>
        )}
        {recoveryCountdown !== null && state === 'warning' && (
          <span
            className="ml-1.5 inline-flex items-center px-1.5 py-0.5 rounded-full text-[11px] ht-num font-bold"
            style={{ background: 'var(--orange)', color: '#ffffff' }}
          >
            {recoveryCountdown}s
          </span>
        )}
      </div>

      {/* Interactive original hand-drawn WebP cat + dynamic FX layers */}
      <div
        role="button"
        tabIndex={0}
        onClick={handlePet}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handlePet();
          }
        }}
        aria-label={alt}
        className="relative mt-2 w-44 h-44 sm:w-52 sm:h-52 flex items-center justify-center cursor-pointer focus:outline-none"
      >
        {/* Ambient rosy/warm aura behind mascot */}
        <div
          className="pointer-events-none absolute inset-4 rounded-full blur-2xl transition-all duration-500"
          style={{
            background: haloColor,
            transform: isPetted ? 'scale(1.18)' : 'scale(1)',
          }}
        />

        {/* Warning desk shockwave rings */}
        {state === 'warning' && (
          <div
            className="pointer-events-none absolute bottom-5 left-1/2 -translate-x-1/2 w-36 h-10 rounded-full border-2"
            style={{
              borderColor: 'rgba(217, 119, 54, 0.55)',
              animation: 'mascot-fx-shock 0.72s ease-out infinite',
            }}
          />
        )}

        {/* Original transparent WebP illustration */}
        <img
          key={`${state}-${isPetted ? burstKey : 'idle'}`}
          src={imgSrc}
          alt={alt}
          draggable={false}
          className={`relative z-[2] w-full h-full object-contain drop-shadow-[0_14px_24px_rgba(31,29,26,0.16)] ${
            isPetted ? 'mascot-pet-squish' : `mascot-anim-${state}`
          }`}
        />

        {/* Focused twinkling golden star sparkles */}
        {state === 'focused' && (
          <div className="pointer-events-none absolute inset-0 z-[3]" aria-hidden="true">
            <span
              className="absolute top-6 left-4 text-sm"
              style={{ color: '#f2c96b', animation: 'mascot-fx-twinkle 2.4s ease-in-out infinite' }}
            >
              ✦
            </span>
            <span
              className="absolute top-12 right-3 text-xs"
              style={{ color: 'var(--accent)', animation: 'mascot-fx-twinkle 2.8s ease-in-out 0.9s infinite' }}
            >
              ✦
            </span>
            <span
              className="absolute bottom-14 left-3 text-[11px]"
              style={{ color: '#e59866', animation: 'mascot-fx-twinkle 2.2s ease-in-out 1.4s infinite' }}
            >
              ·
            </span>
          </div>
        )}

        {/* Suspicious floating question mark */}
        {state === 'suspicious' && (
          <span
            className="pointer-events-none absolute top-4 right-5 z-[3] text-2xl font-extrabold"
            style={{ color: 'var(--orange)', animation: 'mascot-fx-question 1.6s ease-in-out infinite' }}
            aria-hidden="true"
          >
            ?
          </span>
        )}

        {/* Break floating Zzz + warm steam */}
        {state === 'break' && (
          <div className="pointer-events-none absolute inset-0 z-[3]" aria-hidden="true">
            <span
              className="absolute top-10 right-8 text-base font-extrabold"
              style={{ color: '#a5a8e0', animation: 'mascot-fx-zzz 2.8s ease-out infinite' }}
            >
              Z
            </span>
            <span
              className="absolute top-7 right-5 text-sm font-bold"
              style={{ color: '#a5a8e0', animation: 'mascot-fx-zzz 2.8s ease-out 0.95s infinite' }}
            >
              z
            </span>
            <span
              className="absolute top-5 right-3 text-xs font-bold"
              style={{ color: '#b8bbe8', animation: 'mascot-fx-zzz 2.8s ease-out 1.85s infinite' }}
            >
              z
            </span>
            <span
              className="absolute bottom-14 right-4 text-xs"
              style={{ color: 'var(--muted)', animation: 'mascot-fx-steam 2.2s ease-in-out infinite' }}
            >
              ~
            </span>
          </div>
        )}

        {/* Celebrate pastel confetti ribbons */}
        {state === 'celebrate' && (
          <div className="pointer-events-none absolute inset-0 z-[3] overflow-hidden" aria-hidden="true">
            {[
              { left: '12%', color: '#f2c96b', delay: '0s' },
              { left: '28%', color: '#e07a5f', delay: '0.45s' },
              { left: '54%', color: '#a5a8e0', delay: '0.2s' },
              { left: '72%', color: '#5c8d76', delay: '0.8s' },
              { left: '86%', color: '#f27c8e', delay: '1.15s' },
            ].map((piece) => (
              <span
                key={piece.left}
                className="absolute top-2 w-2 h-1.5 rounded-[2px]"
                style={{
                  left: piece.left,
                  background: piece.color,
                  animation: `mascot-fx-confetti 2.4s linear ${piece.delay} infinite`,
                }}
              />
            ))}
          </div>
        )}

        {/* Tap-to-pet heart burst particles */}
        {isPetted && burstKey > 0 && (
          <div key={burstKey} className="pointer-events-none absolute inset-0 z-[4]" aria-hidden="true">
            {HEART_BURSTS.map((p, idx) => (
              <span
                key={idx}
                className="mascot-fx-heart text-base font-bold"
                style={
                  {
                    color: p.color,
                    animationDelay: `${p.delay}ms`,
                    '--hx': `${p.hx}px`,
                    '--hy': `${p.hy}px`,
                  } as React.CSSProperties
                }
              >
                {p.glyph}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Subtle pet hint or camera hearts pill */}
      {cameraEnabled ? (
        <div
          className="mt-1 flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px]"
          style={{
            background: 'var(--surface)',
            borderColor: 'var(--border)',
            color: 'var(--text-2)',
          }}
        >
          <span>{t('timer.chancesLeft')}</span>
          <span className="flex items-center gap-0.5" aria-label={`${livesLeft}/${maxStrikes}`}>
            {Array.from({ length: maxStrikes }).map((_, i) => (
              <span
                key={i}
                style={{ color: i < livesLeft ? 'var(--red)' : 'var(--muted-2)' }}
              >
                {i < livesLeft ? '♥' : '♡'}
              </span>
            ))}
          </span>
        </div>
      ) : (
        state === 'focused' && (
          <span className="mt-0.5 text-[10.5px]" style={{ color: 'var(--muted)' }}>
            {t('timer.petHint')}
          </span>
        )
      )}
    </div>
  );
}
