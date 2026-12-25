export type MascotState =
  | 'focused'
  | 'suspicious'
  | 'warning'
  | 'out'
  | 'break'
  | 'celebrate';

export type FocusViolationReason =
  | 'NO_FACE'
  | 'EYES_CLOSED'
  | 'LOOK_AWAY'
  | 'LOOK_DOWN'
  | 'APP_BACKGROUND';

export type OutReason =
  | 'MAX_STRIKES'
  | 'ABSENT_TIMEOUT'
  | 'BACKGROUND_TIMEOUT';

export type MascotLocale = 'zh-CN' | 'en';

export type WarningLevel = 1 | 2 | 3;

export type MascotAudioKey =
  | 'warning_1'
  | 'warning_2'
  | 'warning_final'
  | 'warning_background'
  | 'out'
  | 'break'
  | 'celebrate';

/**
 * Simplified single-mode supervision rules:
 * 3 lives (classic 3-heart arcade rule):
 * - Strike 1: gentle warning (2 hearts left)
 * - Strike 2: final warning (1 heart left)
 * - Strike 3: red card OUT (0 hearts, session canceled)
 */
export const FOCUS_MONITOR_RULES = {
  maxStrikes: 3,
  graceSeconds: 8,
  backgroundGraceSeconds: 5,
  recoverySeconds: 15,
  maxAbsentSeconds: 60,
  maxBackgroundSeconds: 20,
} as const;

export const VISION_DETECTION_RULES = {
  sampleIntervalMs: 1000,
  videoWidth: 640,
  videoHeight: 480,
  eyeBlinkThreshold: 0.65,
  eyesClosedMinSeconds: 5,
  /** Head yaw threshold (degrees) for turning away from desk */
  maxHeadYawDegrees: 25,
  /** Balanced head pitch threshold (degrees) — allows natural typing/glancing, catches deep look-down */
  maxLookDownPitchDegrees: 24,
  /** Eye-only horizontal gaze blendshape threshold (catches side-eyes even when head is steady) */
  eyeGazeSideThreshold: 0.55,
  eyeGazeSideMinSeconds: 2,
  recoveryHoldSeconds: 2,
  forceWakeLockWhenMonitoring: true,
} as const;

export const MEDIAPIPE_LOCAL_PATHS = {
  wasmDir: '/mediapipe/wasm',
  faceModel: '/mediapipe/face_landmarker.task',
} as const;

export const MASCOT_IMAGE_BASE_PATH = '/mascot';
export const MASCOT_AUDIO_BASE_PATH = '/audio/mascot';

export const MASCOT_STATE_META: Record<
  MascotState,
  {
    fileStem: string;
    silent: boolean;
    alt: Record<MascotLocale, string>;
  }
> = {
  focused: {
    fileStem: 'focused',
    silent: true,
    alt: {
      'zh-CN': '奶橘督学猫正在认真陪读',
      en: 'Study cat mascot focusing alongside you',
    },
  },
  suspicious: {
    fileStem: 'suspicious',
    silent: true,
    alt: {
      'zh-CN': '奶橘督学猫疑惑歪头盯人',
      en: 'Study cat mascot tilting its head suspiciously',
    },
  },
  warning: {
    fileStem: 'warning',
    silent: false,
    alt: {
      'zh-CN': '奶橘督学猫生气拍桌提醒',
      en: 'Study cat mascot slamming the desk in warning',
    },
  },
  out: {
    fileStem: 'out',
    silent: false,
    alt: {
      'zh-CN': '奶橘督学猫举起红牌判定出局',
      en: 'Study cat mascot holding up a red OUT card',
    },
  },
  break: {
    fileStem: 'break',
    silent: false,
    alt: {
      'zh-CN': '奶橘督学猫趴在桌上轻松打盹',
      en: 'Study cat mascot taking a cozy desk nap',
    },
  },
  celebrate: {
    fileStem: 'celebrate',
    silent: false,
    alt: {
      'zh-CN': '奶橘督学猫举爪撒花庆祝完成',
      en: 'Study cat mascot cheering with confetti',
    },
  },
};

export const MASCOT_BUBBLES: Record<
  MascotLocale,
  {
    focused: readonly string[];
    suspicious: readonly string[];
    warningByLevel: Record<WarningLevel, string>;
    warningBackground: string;
    warningLookDown: string;
    outByReason: Record<OutReason, string>;
    break: readonly string[];
    celebrate: readonly string[];
    petted: readonly string[];
  }
> = {
  'zh-CN': {
    focused: [
      '本喵也在认真记笔记，别偷懒哦～',
      '安静陪你一起学，这局稳稳拿下！',
      '继续保持，专注进度条正在悄悄涨呢～',
    ],
    suspicious: [
      '喵？人去哪儿了？我就数 {graceSeconds} 秒……',
      '喂，眼神飘去哪啦？快回来呀！',
      '怎么不动了？该不会在偷偷摸鱼吧？',
    ],
    warningByLevel: {
      1: '抓到一次！赶紧回来，还剩 {remaining} 次机会！',
      2: '又分心啦！本喵要生气了，还剩 {remaining} 次机会！',
      3: '最后 1 次机会！{recoverySeconds} 秒内立刻归位，否则红牌出局！',
    },
    warningBackground: '别刷手机啦！快切回专注页！',
    warningLookDown: '盯！别一直低头偷看桌下哦，快抬起头来！',
    outByReason: {
      MAX_STRIKES: '红牌出局！这局破功了，收心重来一局吧！',
      ABSENT_TIMEOUT: '等你好久都没回来，本喵只能判出局啦。',
      BACKGROUND_TIMEOUT: '手机这么好玩吗？本局专注作废啦！',
    },
    break: [
      '辛苦啦，伸个懒腰喝口水，本喵先眯一会儿～',
      '小猫电量充电中，歇够了戳我继续呀～',
    ],
    celebrate: [
      '太棒了！全程稳住，今天这枚打卡稳稳入袋！',
      '完美收官！本喵给你盖一朵小红花～',
    ],
    petted: [
      '喵呜～摸头充电 +10%！继续加油呀！',
      '呼噜呼噜～本喵陪你把这轮稳稳拿下！',
      '被摸得超级开心，专注能量满满～',
    ],
  },
  en: {
    focused: [
      "I'm taking notes too—stay right with me!",
      'Quiet study mode on. We got this session!',
      'Keep going, your focus bar is climbing steadily~',
    ],
    suspicious: [
      'Meow? Where did you go? Counting to {graceSeconds}...',
      'Hey, eyes drifting? Back to your desk!',
      'Wait—are you sneaking a distraction over there?',
    ],
    warningByLevel: {
      1: 'Caught you! Hurry back—{remaining} tries left!',
      2: 'Distracted again! Focus up—{remaining} tries left!',
      3: 'Last chance! Back in {recoverySeconds}s or red card OUT!',
    },
    warningBackground: 'Put the phone down! Switch back to Focus!',
    warningLookDown: 'Eyes up! No peeking below the desk!',
    outByReason: {
      MAX_STRIKES: "Red card—OUT! Let's reset and try again.",
      ABSENT_TIMEOUT: "Waited too long! You're OUT for this round.",
      BACKGROUND_TIMEOUT: 'Phone too tempting? Session canceled—OUT!',
    },
    break: [
      'Nice work! Stretch and hydrate while I catnap~',
      'Kitty recharging~ Tap me when you are ready!',
    ],
    celebrate: [
      'Nailed it! Full focus locked in—check-in earned!',
      'Purr-fect finish! Gold star from your study cat!',
    ],
    petted: [
      'Purr~ Head-pat charge +10%! Keep going!',
      'Soft purrs~ Let us finish this round together!',
      'So happy! Focus energy fully recharged!',
    ],
  },
};

export const MASCOT_AUDIO_SCRIPTS: Record<
  MascotLocale,
  Record<MascotAudioKey, { file: string; script: string }>
> = {
  'zh-CN': {
    warning_1: {
      file: `${MASCOT_AUDIO_BASE_PATH}/zh-CN/warning_1.mp3`,
      script: '喂！抓到你走神啦，快回来继续！',
    },
    warning_2: {
      file: `${MASCOT_AUDIO_BASE_PATH}/zh-CN/warning_2.mp3`,
      script: '怎么又跑神了！快回来，再一次就出局咯！',
    },
    warning_final: {
      file: `${MASCOT_AUDIO_BASE_PATH}/zh-CN/warning_final.mp3`,
      script: '警告！快坐回镜头前，马上判你出局啦！',
    },
    warning_background: {
      file: `${MASCOT_AUDIO_BASE_PATH}/zh-CN/warning_background.mp3`,
      script: '别刷手机了！快切回专注页！',
    },
    out: {
      file: `${MASCOT_AUDIO_BASE_PATH}/zh-CN/out.mp3`,
      script: '哔！红牌出局！这次不算数，收心重新开始吧。',
    },
    break: {
      file: `${MASCOT_AUDIO_BASE_PATH}/zh-CN/break.mp3`,
      script: '叮！专注完成，快起来喝口水休息一下吧！',
    },
    celebrate: {
      file: `${MASCOT_AUDIO_BASE_PATH}/zh-CN/celebrate.mp3`,
      script: '耶！恭喜完成本轮专注，你今天超级自律！',
    },
  },
  en: {
    warning_1: {
      file: `${MASCOT_AUDIO_BASE_PATH}/en/warning_1.mp3`,
      script: 'Hey! Caught you drifting—get right back to it!',
    },
    warning_2: {
      file: `${MASCOT_AUDIO_BASE_PATH}/en/warning_2.mp3`,
      script: 'Distracted again! Come back or you are out!',
    },
    warning_final: {
      file: `${MASCOT_AUDIO_BASE_PATH}/en/warning_final.mp3`,
      script: 'Final warning! Back in front of the camera now!',
    },
    warning_background: {
      file: `${MASCOT_AUDIO_BASE_PATH}/en/warning_background.mp3`,
      script: 'Stop scrolling! Switch back to your focus timer!',
    },
    out: {
      file: `${MASCOT_AUDIO_BASE_PATH}/en/out.mp3`,
      script: 'BEEP! Red card, you are out! Take a breath and restart.',
    },
    break: {
      file: `${MASCOT_AUDIO_BASE_PATH}/en/break.mp3`,
      script: 'Ding! Focus round done—stretch and grab some water!',
    },
    celebrate: {
      file: `${MASCOT_AUDIO_BASE_PATH}/en/celebrate.mp3`,
      script: 'Yay! Session complete—you stayed super focused today!',
    },
  },
};

export function normalizeMascotLocale(lang?: string): MascotLocale {
  return lang?.toLowerCase().startsWith('en') ? 'en' : 'zh-CN';
}

export function getMascotImagePath(
  state: MascotState,
  ext: 'webp' | 'png' = 'webp',
): string {
  return `${MASCOT_IMAGE_BASE_PATH}/${MASCOT_STATE_META[state].fileStem}.${ext}`;
}

export function resolveWarningLevel(
  strikes: number,
  maxStrikes: number,
): WarningLevel {
  const remaining = Math.max(0, maxStrikes - strikes);
  if (remaining <= 1) return 3;
  if (strikes <= 1) return 1;
  return 2;
}

export function getMascotBubble(params: {
  state: MascotState;
  locale?: string;
  strikes?: number;
  maxStrikes?: number;
  violationReason?: FocusViolationReason;
  outReason?: OutReason;
  seed?: number;
}): string {
  const loc = normalizeMascotLocale(params.locale);
  const pack = MASCOT_BUBBLES[loc];
  const pick = (items: readonly string[]) => {
    const idx = Math.abs(params.seed ?? 0) % items.length;
    return items[idx];
  };

  switch (params.state) {
    case 'focused':
      return pick(pack.focused);
    case 'suspicious':
      if (params.violationReason === 'LOOK_DOWN') return pack.warningLookDown;
      return pick(pack.suspicious).replace(
        '{graceSeconds}',
        String(FOCUS_MONITOR_RULES.graceSeconds),
      );
    case 'warning': {
      if (params.violationReason === 'APP_BACKGROUND') {
        return pack.warningBackground;
      }
      if (params.violationReason === 'LOOK_DOWN') {
        return pack.warningLookDown;
      }
      const strikes = params.strikes ?? 1;
      const maxStrikes = params.maxStrikes ?? FOCUS_MONITOR_RULES.maxStrikes;
      const remaining = Math.max(0, maxStrikes - strikes);
      const level = resolveWarningLevel(strikes, maxStrikes);
      return pack.warningByLevel[level]
        .replace('{remaining}', String(remaining))
        .replace('{recoverySeconds}', String(FOCUS_MONITOR_RULES.recoverySeconds));
    }
    case 'out':
      return pack.outByReason[params.outReason ?? 'MAX_STRIKES'];
    case 'break':
      return pick(pack.break);
    case 'celebrate':
      return pick(pack.celebrate);
  }
}

export function getMascotAudioPath(params: {
  state: MascotState;
  locale?: string;
  strikes?: number;
  maxStrikes?: number;
  violationReason?: FocusViolationReason;
}): string | null {
  if (MASCOT_STATE_META[params.state].silent) {
    return null;
  }

  const loc = normalizeMascotLocale(params.locale);
  const scripts = MASCOT_AUDIO_SCRIPTS[loc];

  switch (params.state) {
    case 'warning': {
      if (
        params.violationReason === 'APP_BACKGROUND' ||
        params.violationReason === 'LOOK_DOWN'
      ) {
        return scripts.warning_background.file;
      }
      const level = resolveWarningLevel(
        params.strikes ?? 1,
        params.maxStrikes ?? FOCUS_MONITOR_RULES.maxStrikes,
      );
      if (level === 1) return scripts.warning_1.file;
      if (level === 2) return scripts.warning_2.file;
      return scripts.warning_final.file;
    }
    case 'out':
      return scripts.out.file;
    case 'break':
      return scripts.break.file;
    case 'celebrate':
      return scripts.celebrate.file;
    default:
      return null;
  }
}
