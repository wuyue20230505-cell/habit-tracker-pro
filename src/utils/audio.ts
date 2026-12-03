// ── 音频引擎 v6：内置音效 + 上传音频 + 按 CN/EN 版本过滤曲库 ──
// 规则：
// - 中文版（VITE_EDITION=cn）：完整保留全部 15 首现有 MP3 不动；
// - 英文版（VITE_EDITION=en）：仅保留 7 首真实自然白噪音 MP3（绝不使用代码合成音），
//   屏蔽 6 首高版权风险名曲 + weapp-peaceful/symphony。

import { APP_EDITION, type AppEdition } from '../config/app';
import type { TranslationKey } from '../i18n';

let ctx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let nodes: AudioNode[] = [];
let intervals: number[] = [];
let htmlAudios: HTMLAudioElement[] = [];
let activeObjectUrls: string[] = [];
let isPlaying = false;
let currentType: SoundscapeType = 'none';
let currentFileName = '';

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

function getCtx(): AudioContext {
  if (!ctx) ctx = new AudioContext();
  return ctx;
}

// ── 播放上传的音频（正确释放 ObjectURL，避免内存泄漏） ──
function playBlob(_name: string, blob: Blob) {
  stopSoundscape();
  const url = URL.createObjectURL(blob);
  activeObjectUrls.push(url);
  const audio = new Audio(url); audio.loop = true; audio.volume = 0.8;
  const c = getCtx(); if (c.state === 'suspended') c.resume();
  masterGain = c.createGain(); masterGain.gain.value = 0.85; masterGain.connect(c.destination);
  c.createMediaElementSource(audio).connect(masterGain);
  audio.play().catch(() => {});
  htmlAudios = [audio];
}

// ── 内置音乐（public/ 目录的 MP3 文件）──
function playBuiltinFile(src: string) {
  const audio = new Audio(src); audio.loop = true; audio.volume = 0.8;
  // 简单直接：不经过 Web Audio 路由，避免 createMediaElementSource 的各种坑
  audio.play().catch(() => {});
  htmlAudios.push(audio);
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

export function playLocalFile(file: File): void {
  playBlob(file.name, file);
  isPlaying = true; currentType = 'none'; currentFileName = file.name;
}

export function loadLocalFileFromBlob(name: string, blob: Blob): void {
  playBlob(name, blob);
  isPlaying = true; currentType = 'none'; currentFileName = name;
}

export function playTrack(id: string, name: string, blob: Blob): void {
  playBlob(name, blob);
  isPlaying = true;
  const map: Record<string, SoundscapeType> = { '0': 'slot0', '1': 'slot1', '2': 'slot2', '3': 'slot3', '4': 'slot4', '5': 'slot5', '6': 'slot6', '7': 'slot7' };
  currentType = map[id] || 'none';
  currentFileName = name;
}

export function startSoundscape(type: SoundscapeType): void {
  if (type === 'none') { stopSoundscape(); return; }
  const src = getBuiltinAudioSrc(type, APP_EDITION);
  if (!src) return;
  if (isPlaying && currentType === type) return;
  stopSoundscape();

  const c = getCtx(); if (c.state === 'suspended') c.resume();
  masterGain = c.createGain(); masterGain.gain.value = 0.85; masterGain.connect(c.destination);

  currentType = type; isPlaying = true; currentFileName = '';
  playBuiltinFile(src);
}

export function stopSoundscape(): void {
  intervals.forEach((id) => { try { clearTimeout(id); } catch {} }); intervals = [];
  nodes.forEach((n) => { try { if (n instanceof AudioBufferSourceNode || n instanceof OscillatorNode) n.stop(); n.disconnect(); } catch {} }); nodes = [];
  if (masterGain) { masterGain.disconnect(); masterGain = null; }
  htmlAudios.forEach((a) => { a.pause(); a.src = ''; }); htmlAudios = [];
  activeObjectUrls.forEach((u) => { try { URL.revokeObjectURL(u); } catch {} }); activeObjectUrls = [];
  isPlaying = false; currentType = 'none'; currentFileName = '';
}

export function setVolume(v: number): void {
  const vol = Math.max(0, Math.min(1, v));
  if (masterGain) masterGain.gain.value = vol;
  htmlAudios.forEach((a) => { a.volume = vol; });
}

export function playWorkCompleteSound(): void {
  const c = getCtx(); if (c.state === 'suspended') c.resume();
  [523.25, 659.25, 783.99].forEach((f, i) => {
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(0.3, c.currentTime + i * 0.15);
    g.gain.exponentialRampToValueAtTime(0.01, c.currentTime + i * 0.15 + 0.4);
    o.connect(g); g.connect(c.destination);
    o.start(c.currentTime + i * 0.15); o.stop(c.currentTime + i * 0.15 + 0.5);
  });
}

export function playDingSound(): void {
  const c = getCtx(); if (c.state === 'suspended') c.resume();
  const t = c.currentTime;
  const notes = [1200, 1400, 1200, 1400, 1600, 1400, 1200, 1400, 1600, 1800];
  notes.forEach((f, i) => {
    const delay = i < 4 ? i * 0.25 : (i - 4) * 0.18 + 1.0;
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'triangle';
    o.frequency.value = f;
    g.gain.setValueAtTime(0.35, t + delay);
    g.gain.exponentialRampToValueAtTime(0.01, t + delay + 0.2);
    o.connect(g); g.connect(c.destination);
    o.start(t + delay); o.stop(t + delay + 0.25);
  });
}

export function playBreakEndSound(): void {
  const c = getCtx(); if (c.state === 'suspended') c.resume();
  [440, 554.37].forEach((f, i) => {
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'triangle'; o.frequency.value = f;
    g.gain.setValueAtTime(0.25, c.currentTime + i * 0.2);
    g.gain.exponentialRampToValueAtTime(0.01, c.currentTime + i * 0.2 + 0.5);
    o.connect(g); g.connect(c.destination);
    o.start(c.currentTime + i * 0.2); o.stop(c.currentTime + i * 0.2 + 0.6);
  });
}
