// ── 音频引擎 v5：内置音效 + 上传音频 + 小程序 6 首（public/weapp-music）──

let ctx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let nodes: AudioNode[] = [];
let intervals: number[] = [];
let htmlAudios: HTMLAudioElement[] = [];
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

// ── 播放上传的音频 ──
function playBlob(_name: string, blob: Blob) {
  stopSoundscape();
  const url = URL.createObjectURL(blob);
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
export type SoundscapeType = 'fire' | 'ocean' | 'canon' | 'mariage' | 'fivehundred' | 'fate' | 'rain2' | 'hometown' | 'pipa' | 'weapp-bird' | 'weapp-rain' | 'weapp-ocean' | 'weapp-fire' | 'weapp-peaceful' | 'weapp-symphony' | 'slot0' | 'slot1' | 'slot2' | 'slot3' | 'slot4' | 'slot5' | 'slot6' | 'slot7' | 'none';

// 内置音频文件：新增一首只需在这里加一行
const BUILTIN_FILES: Partial<Record<SoundscapeType, string>> = {
  fire: '/rain.mp3',
  ocean: '/ocean.mp3',
  canon: '/canon.mp3',
  mariage: '/mariage.mp3',
  fivehundred: '/fivehundred.mp3',
  fate: '/fate.mp3',
  rain2: '/rain2.mp3',
  hometown: '/hometown.mp3',
  pipa: '/pipa.mp3',
  // 小程序 6 首：原文件放进子目录，避免和 App 已有的 rain/ocean 同名覆盖
  'weapp-bird': '/weapp-music/bird.mp3',
  'weapp-rain': '/weapp-music/rain.mp3',
  'weapp-ocean': '/weapp-music/ocean.mp3',
  'weapp-fire': '/weapp-music/fire.mp3',
  'weapp-peaceful': '/weapp-music/peaceful.mp3',
  'weapp-symphony': '/weapp-music/symphony.mp3',
};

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
  // Map slot id to type
  const map: Record<string, SoundscapeType> = { '0':'slot0','1':'slot1','2':'slot2','3':'slot3','4':'slot4','5':'slot5','6':'slot6','7':'slot7' };
  currentType = map[id] || 'none';
  currentFileName = name;
}

export function startSoundscape(type: SoundscapeType): void {
  if (type === 'none') { stopSoundscape(); return; }
  if (isPlaying && currentType === type) return;
  stopSoundscape();

  const c = getCtx(); if (c.state === 'suspended') c.resume();
  masterGain = c.createGain(); masterGain.gain.value = 0.85; masterGain.connect(c.destination);

  currentType = type; isPlaying = true; currentFileName = '';

  const src = BUILTIN_FILES[type];
  if (src) playBuiltinFile(src);
}

export function stopSoundscape(): void {
  intervals.forEach(id => { try { clearTimeout(id); } catch {} }); intervals = [];
  nodes.forEach(n => { try { if (n instanceof AudioBufferSourceNode || n instanceof OscillatorNode) n.stop(); n.disconnect(); } catch {} }); nodes = [];
  if (masterGain) { masterGain.disconnect(); masterGain = null; }
  htmlAudios.forEach(a => { a.pause(); a.src = ''; }); htmlAudios = [];
  isPlaying = false; currentType = 'none'; currentFileName = '';
}

export function setVolume(v: number): void {
  const vol = Math.max(0, Math.min(1, v));
  if (masterGain) masterGain.gain.value = vol;
  htmlAudios.forEach(a => { a.volume = vol; });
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
  // 下课铃——叮叮叮叮，渐快
  const notes = [1200, 1400, 1200, 1400, 1600, 1400, 1200, 1400, 1600, 1800];
  notes.forEach((f, i) => {
    const delay = i < 4 ? i * 0.25 : (i - 4) * 0.18 + 1.0; // 前4声慢，后6声快
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'triangle'; // 三角波更像铃声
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
