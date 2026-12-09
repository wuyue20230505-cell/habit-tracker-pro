// ── 音频引擎 v7：单实例复用（兼容 WebView 自动播放）+ 阶段切换状态机 + 按 CN/EN 版本过滤曲库 ──
// 规则：
// - 中文版（VITE_EDITION=cn）：完整保留全部 15 首现有 MP3 不动；
// - 英文版（VITE_EDITION=en）：仅保留 7 首真实自然白噪音 MP3（绝不使用代码合成音），
//   屏蔽 6 首高版权风险名曲 + weapp-peaceful/symphony。

import { APP_EDITION, type AppEdition } from '../config/app';
import type { TranslationKey } from '../i18n';

export type PomodoroPhase = 'focus' | 'break';

export interface PhaseAudioSelection {
  kind: 'none' | 'builtin' | 'local';
  type: SoundscapeType;
  slotId?: string;
}

export interface PhaseTransitionResult {
  action: 'play-break' | 'play-focus' | 'stop' | 'noop';
  targetType: SoundscapeType;
  played: boolean;
}

export interface PomodoroTimelineResolution {
  outcome: 'stay' | 'enter-break' | 'finish-all' | 'finish-break';
  /** 进入休息阶段时应使用的 phaseStartedAt（后台/锁屏回来时精准对齐专注结束点） */
  breakStartedAt?: number;
  /** 本次跨阶段是否需要补记一轮专注完成 */
  completedWork: boolean;
}

let ctx: AudioContext | null = null;
let sharedAudio: HTMLAudioElement | null = null;
let activeObjectUrls: string[] = [];
let isPlaying = false;
let isPausedByTimer = false;
let currentType: SoundscapeType = 'none';
let currentFileName = '';
let currentVolume = 0.8;
let playSeq = 0;
let pendingUnlockCleanup: (() => void) | null = null;
let focusSelection: PhaseAudioSelection = { kind: 'none', type: 'none' };
const listeners = new Set<() => void>();

function notifyListeners(): void {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      /* ignore */
    }
  });
}

export function subscribeAudioState(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// ── IndexedDB ──
const DB_NAME = 'habit-music-v2';
const DB_VERSION = 1;

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains('tracks')) {
        req.result.createObjectStore('tracks', { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

// slot: 0|1|2 或 'canon'|'mariage'
export async function saveTrack(id: string, name: string, file: File): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('tracks', 'readwrite');
    tx.objectStore('tracks').put({ id, name, type: file.type, data: file, savedAt: Date.now() });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadTrack(id: string): Promise<{ name: string; blob: Blob } | null> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('tracks', 'readonly');
    const req = tx.objectStore('tracks').get(id);
    req.onsuccess = () => {
      if (!req.result) { resolve(null); return; }
      resolve({ name: req.result.name, blob: new Blob([req.result.data], { type: req.result.type }) });
    };
    req.onerror = () => reject(req.error);
  });
}

export async function hasTrack(id: string): Promise<boolean> {
  const db = await openDB();
  return new Promise((resolve) => {
    const tx = db.transaction('tracks', 'readonly');
    const req = tx.objectStore('tracks').get(id);
    req.onsuccess = () => resolve(!!req.result);
    req.onerror = () => resolve(false);
  });
}

function getCtx(): AudioContext | null {
  if (typeof AudioContext === 'undefined') return null;
  if (!ctx || ctx.state === 'closed') {
    ctx = new AudioContext();
  }
  return ctx;
}

function getSharedAudio(): HTMLAudioElement | null {
  if (typeof Audio === 'undefined') return null;
  if (!sharedAudio) {
    const audio = new Audio();
    audio.loop = true;
    audio.preload = 'auto';
    audio.volume = currentVolume;
    sharedAudio = audio;
  }
  return sharedAudio;
}

function clearPendingUnlockRetry(): void {
  if (pendingUnlockCleanup) {
    pendingUnlockCleanup();
    pendingUnlockCleanup = null;
  }
}

function revokeActiveObjectUrls(): void {
  activeObjectUrls.forEach((u) => {
    try {
      URL.revokeObjectURL(u);
    } catch {
      /* ignore */
    }
  });
  activeObjectUrls = [];
}

function scheduleGestureRetry(audio: HTMLAudioElement, seq: number): void {
  if (typeof window === 'undefined') return;
  clearPendingUnlockRetry();
  const retry = () => {
    clearPendingUnlockRetry();
    if (seq !== playSeq || !isPlaying || isPausedByTimer) return;
    const c = getCtx();
    if (c && c.state === 'suspended') c.resume().catch(() => {});
    audio.play().catch(() => {});
  };
  window.addEventListener('pointerdown', retry, { once: true, passive: true });
  window.addEventListener('keydown', retry, { once: true, passive: true });
  pendingUnlockCleanup = () => {
    window.removeEventListener('pointerdown', retry);
    window.removeEventListener('keydown', retry);
  };
}

/**
 * 在用户点击手势里预解锁 AudioContext 与可复用 HTMLAudioElement，
 * 避免后续倒计时自动切休息时被 Web / Android WebView 自动播放策略拦截。
 */
export function unlockAudio(): void {
  const c = getCtx();
  if (c && c.state === 'suspended') {
    c.resume().catch(() => {});
  }
  getSharedAudio();
}

/** 仅停止当前播放中的媒体与释放 ObjectURL（保留 focusSelection 记忆） */
function stopActiveMedia(): void {
  clearPendingUnlockRetry();
  if (sharedAudio) {
    try {
      sharedAudio.pause();
      sharedAudio.currentTime = 0;
      sharedAudio.removeAttribute?.('src');
      sharedAudio.src = '';
    } catch {
      /* ignore */
    }
  }
  revokeActiveObjectUrls();
}

function playOnSharedAudio(src: string, seq: number): void {
  const audio = getSharedAudio();
  if (!audio) return;
  audio.loop = true;
  audio.volume = isPausedByTimer ? 0 : currentVolume;
  audio.src = src;
  try {
    audio.currentTime = 0;
  } catch {
    /* ignore */
  }
  const p = audio.play();
  if (p && typeof p.catch === 'function') {
    p.catch(() => {
      if (seq !== playSeq || !isPlaying) return;
      scheduleGestureRetry(audio, seq);
    });
  }
}

// ── 播放上传的音频（复用单实例 + 正确释放 ObjectURL，避免内存泄漏与双轨叠音） ──
function playBlob(_name: string, blob: Blob, seq: number) {
  stopActiveMedia();
  const url = URL.createObjectURL(blob);
  activeObjectUrls.push(url);
  playOnSharedAudio(url, seq);
}

// ── 内置音乐（public/ 目录的 MP3 文件）──
function playBuiltinFile(src: string, seq: number) {
  stopActiveMedia();
  playOnSharedAudio(src, seq);
}

// ── Public API ──
export type SoundscapeType =
  | 'fire' | 'ocean' | 'canon' | 'mariage' | 'fivehundred' | 'fate' | 'rain2' | 'hometown' | 'pipa'
  | 'weapp-bird' | 'weapp-rain' | 'weapp-ocean' | 'weapp-fire' | 'weapp-peaceful' | 'weapp-symphony'
  | 'slot0' | 'slot1' | 'slot2' | 'slot3' | 'slot4' | 'slot5' | 'slot6' | 'slot7'
  | 'none';

export interface BuiltinAudioTrack {
  type: SoundscapeType;
  src: string;
  icon: string;
  labelKey: TranslationKey;
  title?: string;
  category: 'nature' | 'music';
  editions: readonly AppEdition[];
  /** 是否在 MusicPicker 宫格中展示（mariage 保持为中文版休息自动曲目，与原版 UI 一致） */
  showInPicker: boolean;
}

// 全部 15 首内置音频元数据（中文版=15首，英文版=7首自然白噪音）
export const ALL_BUILTIN_TRACKS: readonly BuiltinAudioTrack[] = [
  // 7 首真实自然白噪音（中/英双版本共享）
  { type: 'weapp-bird',     src: '/weapp-music/bird.mp3',     icon: '🐦', labelKey: 'music.track.weapp-bird',     category: 'nature', editions: ['cn', 'en'], showInPicker: true },
  { type: 'weapp-rain',     src: '/weapp-music/rain.mp3',     icon: '🌧️', labelKey: 'music.track.weapp-rain',     category: 'nature', editions: ['cn', 'en'], showInPicker: true },
  { type: 'weapp-ocean',    src: '/weapp-music/ocean.mp3',    icon: '🌊', labelKey: 'music.track.weapp-ocean',    category: 'nature', editions: ['cn', 'en'], showInPicker: true },
  { type: 'weapp-fire',     src: '/weapp-music/fire.mp3',     icon: '🔥', labelKey: 'music.track.weapp-fire',     category: 'nature', editions: ['cn', 'en'], showInPicker: true },
  { type: 'fire',           src: '/rain.mp3',                 icon: '🌧️', labelKey: 'music.track.fire',           category: 'nature', editions: ['cn', 'en'], showInPicker: true },
  { type: 'rain2',          src: '/rain2.mp3',                icon: '💧', labelKey: 'music.track.rain2',          category: 'nature', editions: ['cn', 'en'], showInPicker: true },
  { type: 'ocean',          src: '/ocean.mp3',                icon: '🌊', labelKey: 'music.track.ocean',          category: 'nature', editions: ['cn', 'en'], showInPicker: true },
  // 8 首中文版保留曲目（英文版在配置与 Vite 打包层全部排除）
  { type: 'weapp-peaceful', src: '/weapp-music/peaceful.mp3', icon: '🍃', labelKey: 'music.track.weapp-peaceful', category: 'music',  editions: ['cn'],       showInPicker: true },
  { type: 'weapp-symphony', src: '/weapp-music/symphony.mp3', icon: '🎻', labelKey: 'music.track.weapp-symphony', category: 'music',  editions: ['cn'],       showInPicker: true },
  { type: 'canon',          src: '/canon.mp3',                icon: '🎻', labelKey: 'music.track.canon',          category: 'music',  editions: ['cn'],       showInPicker: true },
  { type: 'fate',           src: '/fate.mp3',                 icon: '🎺', labelKey: 'music.track.fate',           category: 'music',  editions: ['cn'],       showInPicker: true },
  { type: 'fivehundred',    src: '/fivehundred.mp3',          icon: '🚂', labelKey: 'music.track.fivehundred',    title: '500 Miles', category: 'music', editions: ['cn'], showInPicker: true },
  { type: 'hometown',       src: '/hometown.mp3',             icon: '🏠', labelKey: 'music.track.hometown',       category: 'music',  editions: ['cn'],       showInPicker: true },
  { type: 'pipa',           src: '/pipa.mp3',                 icon: '🪕', labelKey: 'music.track.pipa',           category: 'music',  editions: ['cn'],       showInPicker: true },
  { type: 'mariage',        src: '/mariage.mp3',              icon: '🎹', labelKey: 'music.track.mariage',        category: 'music',  editions: ['cn'],       showInPicker: false },
];

/** 英文版构建时从 dist/ 中剔除的 8 个非自然音频相对路径（与 vite.config.ts 保持一致） */
export const EN_EXCLUDED_AUDIO_FILES: readonly string[] = ALL_BUILTIN_TRACKS
  .filter((tr) => !tr.editions.includes('en'))
  .map((tr) => tr.src.replace(/^\//, ''));

/** 按版本返回允许内置的全部音频（cn=15 首，en=7 首自然白噪音） */
export function getBuiltinTracksForEdition(edition: AppEdition = APP_EDITION): BuiltinAudioTrack[] {
  return ALL_BUILTIN_TRACKS.filter((tr) => tr.editions.includes(edition));
}

/** 按版本返回 MusicPicker 展示的内置音轨（保持中文版原有排序体验） */
export function getPickerTracksForEdition(edition: AppEdition = APP_EDITION): BuiltinAudioTrack[] {
  const allowed = getBuiltinTracksForEdition(edition).filter((tr) => tr.showInPicker);
  if (edition === 'en') return allowed;
  const order: SoundscapeType[] = [
    'weapp-bird', 'weapp-rain', 'weapp-ocean', 'weapp-fire', 'weapp-peaceful', 'weapp-symphony',
    'fire', 'rain2', 'ocean', 'canon', 'fate', 'fivehundred', 'hometown', 'pipa',
  ];
  const indexOf = (type: SoundscapeType) => {
    const idx = order.indexOf(type);
    return idx === -1 ? 999 : idx;
  };
  return [...allowed].sort((a, b) => indexOf(a.type) - indexOf(b.type));
}

/** 番茄钟工作结束转休息时的默认自动背景音（中文版 mariage，英文版自然鸟鸣） */
export function getDefaultBreakSoundscape(edition: AppEdition = APP_EDITION): SoundscapeType {
  return edition === 'en' ? 'weapp-bird' : 'mariage';
}

export function getBuiltinAudioSrc(
  type: SoundscapeType,
  edition: AppEdition = APP_EDITION,
): string | undefined {
  return getBuiltinTracksForEdition(edition).find((tr) => tr.type === type)?.src;
}

export function getPlayingState(): boolean { return isPlaying; }
export function getSoundscapeType(): SoundscapeType { return currentType; }
export function getCurrentFileName(): string { return currentFileName; }
export function getFocusAudioSelection(): PhaseAudioSelection { return { ...focusSelection }; }

export function playLocalFile(file: File, opts?: { rememberForFocus?: boolean }): void {
  const seq = ++playSeq;
  isPausedByTimer = false;
  isPlaying = true;
  currentType = 'none';
  currentFileName = file.name;
  if (opts?.rememberForFocus !== false) {
    focusSelection = { kind: 'none', type: 'none' };
  }
  playBlob(file.name, file, seq);
  notifyListeners();
}

export function loadLocalFileFromBlob(name: string, blob: Blob, opts?: { rememberForFocus?: boolean }): void {
  const seq = ++playSeq;
  isPausedByTimer = false;
  isPlaying = true;
  currentType = 'none';
  currentFileName = name;
  if (opts?.rememberForFocus !== false) {
    focusSelection = { kind: 'none', type: 'none' };
  }
  playBlob(name, blob, seq);
  notifyListeners();
}

export function playTrack(
  id: string,
  name: string,
  blob: Blob,
  opts?: { rememberForFocus?: boolean },
): void {
  const seq = ++playSeq;
  isPausedByTimer = false;
  const map: Record<string, SoundscapeType> = {
    '0': 'slot0', '1': 'slot1', '2': 'slot2', '3': 'slot3',
    '4': 'slot4', '5': 'slot5', '6': 'slot6', '7': 'slot7',
  };
  const nextType = map[id] || 'none';
  isPlaying = true;
  currentType = nextType;
  currentFileName = name;
  if (opts?.rememberForFocus !== false) {
    focusSelection = { kind: 'local', type: nextType, slotId: id };
  }
  playBlob(name, blob, seq);
  notifyListeners();
}

export function startSoundscape(
  type: SoundscapeType,
  opts?: { edition?: AppEdition; rememberForFocus?: boolean; forceRestart?: boolean },
): boolean {
  const edition = opts?.edition ?? APP_EDITION;
  if (type === 'none') {
    stopSoundscape({ clearFocusSelection: opts?.rememberForFocus !== false });
    return false;
  }
  const src = getBuiltinAudioSrc(type, edition);
  if (!src) return false;
  if (!opts?.forceRestart && isPlaying && !isPausedByTimer && currentType === type) {
    return true;
  }

  const seq = ++playSeq;
  isPausedByTimer = false;
  currentType = type;
  isPlaying = true;
  currentFileName = '';
  if (opts?.rememberForFocus !== false) {
    focusSelection = { kind: 'builtin', type };
  }
  playBuiltinFile(src, seq);
  notifyListeners();
  return true;
}

export function stopSoundscape(opts?: { clearFocusSelection?: boolean }): void {
  playSeq++;
  stopActiveMedia();
  isPlaying = false;
  isPausedByTimer = false;
  currentType = 'none';
  currentFileName = '';
  if (opts?.clearFocusSelection) {
    focusSelection = { kind: 'none', type: 'none' };
  }
  notifyListeners();
}

export function pauseSoundscape(): void {
  if (!isPlaying) return;
  isPausedByTimer = true;
  clearPendingUnlockRetry();
  if (sharedAudio) {
    try {
      sharedAudio.pause();
    } catch {
      /* ignore */
    }
  }
  notifyListeners();
}

export function resumeSoundscape(): void {
  if (!isPlaying || !isPausedByTimer) return;
  isPausedByTimer = false;
  if (sharedAudio && sharedAudio.src) {
    sharedAudio.volume = currentVolume;
    const seq = playSeq;
    const p = sharedAudio.play();
    if (p && typeof p.catch === 'function') {
      p.catch(() => {
        if (seq !== playSeq || !isPlaying || isPausedByTimer) return;
        scheduleGestureRetry(sharedAudio!, seq);
      });
    }
  }
  notifyListeners();
}

export function setVolume(v: number): void {
  const vol = Math.max(0, Math.min(1, v));
  currentVolume = vol;
  if (sharedAudio && !isPausedByTimer) {
    sharedAudio.volume = vol;
  }
}

/**
 * 番茄钟阶段切换统一音频状态机：
 * - focus → break：先干净停止上一阶段音轨；若专注阶段有在播放背景音，则自动切换到该版本默认休息音轨；
 *   若专注阶段处于静音/关闭，则保持静音（绝不突兀强行出声）。
 * - break → focus：先干净停止休息音轨；若记住的专注偏好有效，则恢复对应专注音轨；否则保持静音。
 * - any → stopped：干净停止全部音轨。
 */
export function transitionPomodoroAudio(
  _from: PomodoroPhase | null,
  to: PomodoroPhase | 'stopped',
  opts?: {
    edition?: AppEdition;
    hadAudio?: boolean;
    loadLocalTrack?: (id: string) => Promise<{ name: string; blob: Blob } | null>;
  },
): PhaseTransitionResult {
  const edition = opts?.edition ?? APP_EDITION;

  if (to === 'stopped') {
    stopSoundscape();
    return { action: 'stop', targetType: 'none', played: false };
  }

  if (to === 'break') {
    const hadAudio = opts?.hadAudio ?? isPlaying;
    // 无论此前播放的是内置曲目还是本地上传曲目，都先干净停掉，彻底避免双轨叠音
    stopSoundscape({ clearFocusSelection: false });
    if (!hadAudio) {
      return { action: 'stop', targetType: 'none', played: false };
    }
    const breakTrack = getDefaultBreakSoundscape(edition);
    const played = startSoundscape(breakTrack, {
      edition,
      rememberForFocus: false,
      forceRestart: true,
    });
    return {
      action: played ? 'play-break' : 'stop',
      targetType: played ? breakTrack : 'none',
      played,
    };
  }

  // to === 'focus'
  const remembered = { ...focusSelection };
  stopSoundscape({ clearFocusSelection: false });
  if (remembered.kind === 'builtin' && remembered.type !== 'none') {
    const played = startSoundscape(remembered.type, {
      edition,
      rememberForFocus: false,
      forceRestart: true,
    });
    return {
      action: played ? 'play-focus' : 'stop',
      targetType: played ? remembered.type : 'none',
      played,
    };
  }
  if (remembered.kind === 'local' && remembered.slotId) {
    const seq = ++playSeq;
    const loader = opts?.loadLocalTrack ?? loadTrack;
    loader(remembered.slotId)
      .then((rec) => {
        if (seq !== playSeq || !rec) return;
        playTrack(remembered.slotId!, rec.name, rec.blob, { rememberForFocus: false });
      })
      .catch(() => {});
    return { action: 'play-focus', targetType: remembered.type, played: true };
  }
  return { action: 'noop', targetType: 'none', played: false };
}

/**
 * 纯函数：根据当前时间戳解析番茄钟是否跨阶段（兼容正常倒计时、锁屏/切后台回来刚好跨阶段、
 * 以及锁屏太久连休息也一并结束的场景）。
 */
export function resolvePomodoroPhaseTransition(
  pomo: {
    isBreak: boolean;
    phaseStartedAt: number;
    workMinutes: number;
    breakMinutes: number;
    pausedAt?: number;
    mode?: 'pomodoro' | 'stopwatch';
  },
  nowMs: number,
): PomodoroTimelineResolution {
  if (pomo.pausedAt || pomo.mode === 'stopwatch') {
    return { outcome: 'stay', completedWork: false };
  }
  if (!pomo.isBreak) {
    const workEndAt = pomo.phaseStartedAt + pomo.workMinutes * 60_000;
    if (nowMs < workEndAt) {
      return { outcome: 'stay', completedWork: false };
    }
    const breakEndAt = workEndAt + pomo.breakMinutes * 60_000;
    if (pomo.breakMinutes <= 0 || nowMs >= breakEndAt) {
      return { outcome: 'finish-all', completedWork: true };
    }
    return { outcome: 'enter-break', breakStartedAt: workEndAt, completedWork: true };
  }

  const breakEndAt = pomo.phaseStartedAt + pomo.breakMinutes * 60_000;
  if (nowMs >= breakEndAt) {
    return { outcome: 'finish-break', completedWork: false };
  }
  return { outcome: 'stay', completedWork: false };
}

function playToneSequence(
  notes: { freq: number; delay: number; duration: number; type: OscillatorType; gain: number }[],
): void {
  const c = getCtx();
  if (!c) return;
  if (c.state === 'suspended') {
    c.resume().catch(() => {});
  }
  const t = c.currentTime;
  notes.forEach(({ freq, delay, duration, type, gain }) => {
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(gain, t + delay);
    g.gain.exponentialRampToValueAtTime(0.01, t + delay + duration);
    o.connect(g);
    g.connect(c.destination);
    o.onended = () => {
      try {
        o.disconnect();
        g.disconnect();
      } catch {
        /* ignore */
      }
    };
    o.start(t + delay);
    o.stop(t + delay + duration + 0.08);
  });
}

export function playWorkCompleteSound(): void {
  playToneSequence(
    [523.25, 659.25, 783.99].map((freq, i) => ({
      freq,
      delay: i * 0.15,
      duration: 0.4,
      type: 'sine' as const,
      gain: 0.3,
    })),
  );
}

export function playDingSound(): void {
  const freqs = [1200, 1400, 1200, 1400, 1600, 1400, 1200, 1400, 1600, 1800];
  playToneSequence(
    freqs.map((freq, i) => ({
      freq,
      delay: i < 4 ? i * 0.25 : (i - 4) * 0.18 + 1.0,
      duration: 0.2,
      type: 'triangle' as const,
      gain: 0.35,
    })),
  );
}

export function playBreakEndSound(): void {
  playToneSequence(
    [440, 554.37].map((freq, i) => ({
      freq,
      delay: i * 0.2,
      duration: 0.5,
      type: 'triangle' as const,
      gain: 0.25,
    })),
  );
}

/** 仅供单元测试重置内部音频状态 */
export function __resetAudioForTests(): void {
  stopSoundscape({ clearFocusSelection: true });
  sharedAudio = null;
  currentVolume = 0.8;
  listeners.clear();
}
