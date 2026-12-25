import { useEffect, useRef, useState, useCallback } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import {
  FOCUS_MONITOR_RULES,
  MEDIAPIPE_LOCAL_PATHS,
  VISION_DETECTION_RULES,
  getMascotAudioPath,
  type FocusViolationReason,
  type MascotState,
  type OutReason,
} from '../config/focusMascotConfig';

export type MonitorPhase = 'idle' | 'initializing' | 'monitoring' | 'out' | 'fallback';

export interface FocusMonitorResult {
  phase: MonitorPhase;
  mascotState: MascotState;
  strikes: number;
  maxStrikes: number;
  violationReason?: FocusViolationReason;
  outReason?: OutReason;
  graceCountdown: number | null;
  recoveryCountdown: number | null;
  fallbackMessage: string | null;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  resetMonitor: () => void;
}

interface UseFocusMonitorParams {
  enabled: boolean;
  active: boolean;
  isBreak: boolean;
  isCompleted: boolean;
  locale: string;
  onOut: (reason: OutReason) => void;
}

let mascotAudioEl: HTMLAudioElement | null = null;

function playMascotVoice(src: string | null): void {
  if (!src || typeof Audio === 'undefined') return;
  try {
    if (!mascotAudioEl) {
      mascotAudioEl = new Audio();
      mascotAudioEl.preload = 'auto';
    }
    mascotAudioEl.pause();
    mascotAudioEl.src = src;
    mascotAudioEl.currentTime = 0;
    mascotAudioEl.volume = 1.0;
    mascotAudioEl.play().catch(() => {
      /* ignore autoplay block */
    });
  } catch {
    /* ignore */
  }
}

function playRefereeWhistle(): void {
  if (typeof AudioContext === 'undefined') return;
  try {
    const c = new AudioContext();
    const t = c.currentTime;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(2650, t);
    osc.frequency.linearRampToValueAtTime(2950, t + 0.08);
    osc.frequency.linearRampToValueAtTime(2700, t + 0.24);
    gain.gain.setValueAtTime(0.01, t);
    gain.gain.linearRampToValueAtTime(0.22, t + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.005, t + 0.28);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.onended = () => {
      c.close().catch(() => {});
    };
    osc.start(t);
    osc.stop(t + 0.3);
  } catch {
    /* ignore */
  }
}

function extractHeadAngles(matrixData: number[] | Float32Array): {
  yaw: number;
  pitch: number;
} {
  // MediaPipe 4x4 facialTransformationMatrixes are column-major (OpenGL convention):
  // col0=[0..3], col1=[4..7], col2=[8..11] -> m02=8, m12=9, m22=10
  const m02 = matrixData[8] ?? 0;
  const m12 = matrixData[9] ?? 0;
  const m22 = matrixData[10] ?? 1;
  const yaw = (Math.atan2(m02, m22) * 180) / Math.PI;
  const pitch = (Math.atan2(-m12, Math.hypot(m02, m22)) * 180) / Math.PI;
  return { yaw, pitch };
}

export function useFocusMonitor({
  enabled,
  active,
  isBreak,
  isCompleted,
  locale,
  onOut,
}: UseFocusMonitorParams): FocusMonitorResult {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const landmarkerRef = useRef<FaceLandmarker | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const onOutRef = useRef(onOut);
  onOutRef.current = onOut;

  const [phase, setPhase] = useState<MonitorPhase>('idle');
  const [monitorMascot, setMonitorMascot] = useState<'focused' | 'suspicious' | 'warning' | 'out'>('focused');
  const [strikes, setStrikes] = useState(0);
  const [violationReason, setViolationReason] = useState<FocusViolationReason | undefined>(undefined);
  const [outReason, setOutReason] = useState<OutReason | undefined>(undefined);
  const [graceCountdown, setGraceCountdown] = useState<number | null>(null);
  const [recoveryCountdown, setRecoveryCountdown] = useState<number | null>(null);
  const [fallbackMessage, setFallbackMessage] = useState<string | null>(null);

  const smRef = useRef({
    strikes: 0,
    abnormalSec: 0,
    eyesClosedSec: 0,
    sideGazeSec: 0,
    recoveryHoldSec: 0,
    warningElapsedSec: 0,
    inWarningCooldown: false,
    isOut: false,
    bgStartedAt: null as number | null,
    bgWarned: false,
  });

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const resetMonitor = useCallback(() => {
    smRef.current = {
      strikes: 0,
      abnormalSec: 0,
      eyesClosedSec: 0,
      sideGazeSec: 0,
      recoveryHoldSec: 0,
      warningElapsedSec: 0,
      inWarningCooldown: false,
      isOut: false,
      bgStartedAt: null,
      bgWarned: false,
    };
    setStrikes(0);
    setViolationReason(undefined);
    setOutReason(undefined);
    setGraceCountdown(null);
    setRecoveryCountdown(null);
    setMonitorMascot('focused');
    setFallbackMessage(null);
    if (enabled && active) {
      setPhase('monitoring');
    } else {
      setPhase('idle');
    }
  }, [enabled, active]);

  const triggerOut = useCallback(
    (reason: OutReason) => {
      if (smRef.current.isOut) return;
      smRef.current.isOut = true;
      stopCamera();
      setOutReason(reason);
      setMonitorMascot('out');
      setGraceCountdown(null);
      setRecoveryCountdown(null);
      setPhase('out');
      playRefereeWhistle();
      const audioSrc = getMascotAudioPath({ state: 'out', locale });
      window.setTimeout(() => playMascotVoice(audioSrc), 280);
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate([180, 80, 260]);
        } catch {
          /* ignore */
        }
      }
      onOutRef.current(reason);
    },
    [locale, stopCamera],
  );

  const prevBreakRef = useRef(isBreak);
  const prevCompletedRef = useRef(isCompleted);
  useEffect(() => {
    if (isBreak && !prevBreakRef.current) {
      playMascotVoice(getMascotAudioPath({ state: 'break', locale }));
    }
    prevBreakRef.current = isBreak;
  }, [isBreak, locale]);

  useEffect(() => {
    if (isCompleted && !prevCompletedRef.current) {
      playMascotVoice(getMascotAudioPath({ state: 'celebrate', locale }));
    }
    prevCompletedRef.current = isCompleted;
  }, [isCompleted, locale]);

  useEffect(() => {
    if (!enabled || !active || smRef.current.isOut) {
      stopCamera();
      if (!smRef.current.isOut) {
        setPhase('idle');
        setGraceCountdown(null);
        setRecoveryCountdown(null);
        setMonitorMascot('focused');
      }
      return;
    }

    let cancelled = false;
    let timerId: number | null = null;
    let capHandle: { remove: () => void } | undefined;

    const triggerWarning = (reason: FocusViolationReason) => {
      const sm = smRef.current;
      if (sm.isOut || sm.inWarningCooldown) return;
      sm.strikes += 1;
      sm.inWarningCooldown = true;
      sm.warningElapsedSec = 0;
      sm.recoveryHoldSec = 0;

      setStrikes(sm.strikes);
      setViolationReason(reason);

      if (sm.strikes >= FOCUS_MONITOR_RULES.maxStrikes) {
        triggerOut('MAX_STRIKES');
        return;
      }

      setMonitorMascot('warning');
      setGraceCountdown(null);
      setRecoveryCountdown(FOCUS_MONITOR_RULES.recoverySeconds);

      const audioSrc = getMascotAudioPath({
        state: 'warning',
        locale,
        strikes: sm.strikes,
        maxStrikes: FOCUS_MONITOR_RULES.maxStrikes,
        violationReason: reason,
      });
      playMascotVoice(audioSrc);

      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate([120, 60, 120]);
        } catch {
          /* ignore */
        }
      }
    };

    const handleBackgroundEnter = () => {
      if (smRef.current.isOut) return;
      if (smRef.current.bgStartedAt === null) {
        smRef.current.bgStartedAt = Date.now();
        smRef.current.bgWarned = false;
      }
    };

    const handleForegroundReturn = () => {
      const sm = smRef.current;
      if (sm.isOut || sm.bgStartedAt === null) return;
      const awaySec = Math.floor((Date.now() - sm.bgStartedAt) / 1000);
      sm.bgStartedAt = null;
      if (awaySec >= FOCUS_MONITOR_RULES.maxBackgroundSeconds) {
        triggerOut('BACKGROUND_TIMEOUT');
      } else if (awaySec >= FOCUS_MONITOR_RULES.backgroundGraceSeconds && !sm.bgWarned) {
        sm.bgWarned = true;
        sm.inWarningCooldown = false;
        triggerWarning('APP_BACKGROUND');
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') handleBackgroundEnter();
      else handleForegroundReturn();
    };

    document.addEventListener('visibilitychange', onVisibility);
    if (Capacitor.isNativePlatform()) {
      CapacitorApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive) handleForegroundReturn();
        else handleBackgroundEnter();
      })
        .then((h) => {
          capHandle = h;
        })
        .catch(() => {});
    }

    const start = async () => {
      setPhase('initializing');
      setFallbackMessage(null);

      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('CAMERA_UNSUPPORTED');
        }

        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: 'user',
            width: { ideal: VISION_DETECTION_RULES.videoWidth },
            height: { ideal: VISION_DETECTION_RULES.videoHeight },
          },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((tr) => tr.stop());
          return;
        }
        streamRef.current = stream;

        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => {});
        }

        const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_LOCAL_PATHS.wasmDir);
        if (cancelled) return;

        if (!landmarkerRef.current) {
          try {
            landmarkerRef.current = await FaceLandmarker.createFromOptions(vision, {
              baseOptions: {
                modelAssetPath: MEDIAPIPE_LOCAL_PATHS.faceModel,
                delegate: 'GPU',
              },
              runningMode: 'VIDEO',
              numFaces: 1,
              outputFaceBlendshapes: true,
              outputFacialTransformationMatrixes: true,
            });
          } catch {
            landmarkerRef.current = await FaceLandmarker.createFromOptions(vision, {
              baseOptions: {
                modelAssetPath: MEDIAPIPE_LOCAL_PATHS.faceModel,
                delegate: 'CPU',
              },
              runningMode: 'VIDEO',
              numFaces: 1,
              outputFaceBlendshapes: true,
              outputFacialTransformationMatrixes: true,
            });
          }
        }

        if (cancelled) return;
        setPhase('monitoring');

        timerId = window.setInterval(() => {
          const sm = smRef.current;
          if (sm.isOut) return;

          if (sm.bgStartedAt !== null) {
            const awaySec = Math.floor((Date.now() - sm.bgStartedAt) / 1000);
            if (awaySec >= FOCUS_MONITOR_RULES.maxBackgroundSeconds) {
              triggerOut('BACKGROUND_TIMEOUT');
              return;
            }
            if (awaySec >= FOCUS_MONITOR_RULES.backgroundGraceSeconds && !sm.bgWarned) {
              sm.bgWarned = true;
              triggerWarning('APP_BACKGROUND');
            }
            return;
          }

          const vid = videoRef.current;
          const lm = landmarkerRef.current;
          if (!vid || !lm || vid.readyState < 2) return;

          const nowPerf = Math.floor(performance.now());
          const faceRes = lm.detectForVideo(vid, nowPerf);
          const hasFace = (faceRes.faceLandmarks?.length ?? 0) > 0;
          let frameViolation: FocusViolationReason | null = null;

          if (!hasFace) {
            frameViolation = 'NO_FACE';
            sm.eyesClosedSec = 0;
            sm.sideGazeSec = 0;
          } else {
            const cats = faceRes.faceBlendshapes?.[0]?.categories ?? [];
            const scoreOf = (name: string) =>
              cats.find((c) => c.categoryName === name)?.score ?? 0;

            // Closed eyes (filter normal blinks < 5s)
            const blinkL = scoreOf('eyeBlinkLeft');
            const blinkR = scoreOf('eyeBlinkRight');
            if (
              blinkL > VISION_DETECTION_RULES.eyeBlinkThreshold &&
              blinkR > VISION_DETECTION_RULES.eyeBlinkThreshold
            ) {
              sm.eyesClosedSec += 1;
              if (sm.eyesClosedSec >= VISION_DETECTION_RULES.eyesClosedMinSeconds) {
                frameViolation = 'EYES_CLOSED';
              }
            } else {
              sm.eyesClosedSec = 0;
            }

            // Eye-only horizontal gaze tracking (catches side-eyes even when head is steady)
            const gazeMax = Math.max(
              scoreOf('eyeLookOutLeft'),
              scoreOf('eyeLookInLeft'),
              scoreOf('eyeLookOutRight'),
              scoreOf('eyeLookInRight'),
            );
            if (gazeMax > VISION_DETECTION_RULES.eyeGazeSideThreshold) {
              sm.sideGazeSec += 1;
              if (!frameViolation && sm.sideGazeSec >= VISION_DETECTION_RULES.eyeGazeSideMinSeconds) {
                frameViolation = 'LOOK_AWAY';
              }
            } else {
              sm.sideGazeSec = 0;
            }

            // Head pose angles (yaw 25°, balanced look-down pitch 24°)
            const mat = faceRes.facialTransformationMatrixes?.[0]?.data;
            if (mat) {
              const angles = extractHeadAngles(mat);
              const yawDeg = Math.round(angles.yaw);
              const pitchDeg = Math.round(angles.pitch);

              if (!frameViolation && Math.abs(yawDeg) > VISION_DETECTION_RULES.maxHeadYawDegrees) {
                frameViolation = 'LOOK_AWAY';
              }

              if (!frameViolation && Math.abs(pitchDeg) > VISION_DETECTION_RULES.maxLookDownPitchDegrees) {
                frameViolation = 'LOOK_DOWN';
              }
            }
          }

          if (frameViolation) {
            sm.abnormalSec += 1;
            sm.recoveryHoldSec = 0;
            setViolationReason(frameViolation);

            if (sm.abnormalSec >= FOCUS_MONITOR_RULES.maxAbsentSeconds) {
              triggerOut('ABSENT_TIMEOUT');
              return;
            }

            if (sm.inWarningCooldown) {
              sm.warningElapsedSec += 1;
              const left = Math.max(0, FOCUS_MONITOR_RULES.recoverySeconds - sm.warningElapsedSec);
              setRecoveryCountdown(left);
              if (sm.warningElapsedSec >= FOCUS_MONITOR_RULES.recoverySeconds) {
                sm.inWarningCooldown = false;
                triggerWarning(frameViolation);
              }
            } else if (sm.abnormalSec >= FOCUS_MONITOR_RULES.graceSeconds) {
              triggerWarning(frameViolation);
            } else {
              setMonitorMascot('suspicious');
              setGraceCountdown(Math.max(1, FOCUS_MONITOR_RULES.graceSeconds - sm.abnormalSec));
            }
          } else {
            sm.abnormalSec = 0;
            sm.eyesClosedSec = 0;
            sm.sideGazeSec = 0;
            setGraceCountdown(null);

            if (sm.inWarningCooldown) {
              sm.recoveryHoldSec += 1;
              if (sm.recoveryHoldSec >= VISION_DETECTION_RULES.recoveryHoldSeconds) {
                sm.inWarningCooldown = false;
                sm.warningElapsedSec = 0;
                sm.recoveryHoldSec = 0;
                setRecoveryCountdown(null);
                setViolationReason(undefined);
                setMonitorMascot('focused');
              }
            } else {
              setViolationReason(undefined);
              setMonitorMascot('focused');
            }
          }
        }, VISION_DETECTION_RULES.sampleIntervalMs);
      } catch (err) {
        if (cancelled) return;
        stopCamera();
        setPhase('fallback');
        const msg =
          err instanceof Error && err.name === 'NotAllowedError'
            ? locale.startsWith('en')
              ? 'Camera permission denied—switched to study cat mode without camera.'
              : '未授予摄像头权限，已自动切为无摄像头小猫陪读模式。'
            : locale.startsWith('en')
              ? 'Camera unavailable—switched to study cat mode without camera.'
              : '当前设备无法开启摄像头监督，已自动切为小猫陪读模式。';
        setFallbackMessage(msg);
      }
    };

    void start();

    return () => {
      cancelled = true;
      if (timerId !== null) clearInterval(timerId);
      document.removeEventListener('visibilitychange', onVisibility);
      capHandle?.remove();
      stopCamera();
    };
  }, [enabled, active, locale, stopCamera, triggerOut]);

  useEffect(() => {
    return () => {
      landmarkerRef.current?.close();
      landmarkerRef.current = null;
      stopCamera();
    };
  }, [stopCamera]);

  const mascotState: MascotState =
    phase === 'out'
      ? 'out'
      : isCompleted
        ? 'celebrate'
        : isBreak || !active
          ? 'break'
          : enabled
            ? monitorMascot
            : 'focused';

  return {
    phase,
    mascotState,
    strikes,
    maxStrikes: FOCUS_MONITOR_RULES.maxStrikes,
    violationReason,
    outReason,
    graceCountdown,
    recoveryCountdown,
    fallbackMessage,
    videoRef,
    resetMonitor,
  };
}
