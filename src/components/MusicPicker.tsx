import { useState, useEffect, useRef } from 'react';
import {
  startSoundscape, stopSoundscape,
  saveTrack, loadTrack, playTrack,
  getPlayingState, getSoundscapeType,
  type SoundscapeType,
} from '../utils/audio';
import { showToast } from '../utils/toast';

type MusicItem = { type: SoundscapeType; icon: string; label: string; title?: string };
type Track = MusicItem & { kind: 'fixed' | 'local'; slotId?: string };

// 本地音乐最多 6 首（旧的 6/7 号槽仍会显示，避免已有上传被藏掉）
const MAX_LOCAL = 6;

// 重名统一编号：雨声 1/2/3、海浪 1/2；不再标“小程序/内置”
const WEAPP_MUSIC: MusicItem[] = [
  { type: 'weapp-bird',     icon: '🐦', label: '鸟叫' },
  { type: 'weapp-rain',     icon: '🌧️', label: '雨声1' },
  { type: 'weapp-ocean',    icon: '🌊', label: '海浪1' },
  { type: 'weapp-fire',     icon: '🔥', label: '柴火' },
  { type: 'weapp-peaceful', icon: '🍃', label: '宁静' },
  { type: 'weapp-symphony', icon: '🎻', label: '交响' },
];

const BUILTIN: MusicItem[] = [
  { type: 'fire',        icon: '🌧️', label: '雨声2' },
  { type: 'rain2',       icon: '💧', label: '雨声3' },
  { type: 'ocean',       icon: '🌊', label: '海浪2' },
  { type: 'canon',       icon: '🎻', label: 'Canon' },
  { type: 'fate',        icon: '🎺', label: '命运' },
  { type: 'fivehundred', icon: '🚂', label: '500英里', title: '500 Miles' },
  { type: 'hometown',    icon: '🏠', label: '故乡' },
  { type: 'pipa',        icon: '🪕', label: '琵琶语' },
];

const FIXED: MusicItem[] = [...WEAPP_MUSIC, ...BUILTIN];

// 保留 8 个存储槽做兼容；UI 只允许新增到 6 首
const UPLOAD_SLOTS: { id: string; type: SoundscapeType; label: string }[] = [
  { id: '0', type: 'slot0', label: 'music.1' },
  { id: '1', type: 'slot1', label: 'music.2' },
  { id: '2', type: 'slot2', label: 'music.3' },
  { id: '3', type: 'slot3', label: 'music.4' },
  { id: '4', type: 'slot4', label: 'music.5' },
  { id: '5', type: 'slot5', label: 'music.6' },
  { id: '6', type: 'slot6', label: 'music.7' },
  { id: '7', type: 'slot7', label: 'music.8' },
];

export default function MusicPicker() {
  const [active, setActive] = useState<SoundscapeType>(getSoundscapeType());
  const [playing, setPlaying] = useState(getPlayingState());
  const [names, setNames] = useState<Record<string, string>>({});
  const [playingSlotId, setPlayingSlotId] = useState<string>(() => {
    const t = getSoundscapeType();
    return t.startsWith('slot') ? t.slice(4) : '';
  });
  const fileRef = useRef<HTMLInputElement>(null);
  const pendingId = useRef<string>('');

  // 读取已上传的本地音乐
  useEffect(() => {
    let alive = true;
    (async () => {
      const map: Record<string, string> = {};
      for (const slot of UPLOAD_SLOTS) {
        const record = await loadTrack(slot.id);
        if (record) map[slot.id] = record.name;
      }
      if (alive) setNames(prev => ({ ...map, ...prev }));
    })();
    return () => { alive = false; };
  }, []);

  // 自动恢复上次播放的本地音乐
  useEffect(() => {
    const saved = localStorage.getItem('habit-music-active');
    if (!saved) return;
    loadTrack(saved).then(record => {
      if (!record) {
        localStorage.removeItem('habit-music-active');
        return;
      }
      playTrack(saved, record.name, record.blob);
      setNames(prev => ({ ...prev, [saved]: record.name }));
      setActive(getSoundscapeType());
      setPlaying(getPlayingState());
      setPlayingSlotId(saved);
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // 外部停止（比如休息结束）时同步 UI
  useEffect(() => {
    const i = setInterval(() => {
      const isPlaying = getPlayingState();
      setPlaying(isPlaying);
      setActive(getSoundscapeType());
      if (!isPlaying) setPlayingSlotId('');
    }, 500);
    return () => clearInterval(i);
  }, []);

  const stopAll = () => {
    stopSoundscape();
    setPlaying(false);
    setActive('none');
    setPlayingSlotId('');
    localStorage.removeItem('habit-music-active');
  };

  const toggleFixed = (type: SoundscapeType) => {
    if (active === type && playing) {
      stopAll();
      return;
    }
    startSoundscape(type);
    setPlaying(true);
    setActive(type);
    setPlayingSlotId('');
    localStorage.removeItem('habit-music-active');
  };

  const handleLocal = async (slotId: string) => {
    const slot = UPLOAD_SLOTS.find(s => s.id === slotId);
    if (!slot) return;
    if (active === slot.type && playing) {
      stopAll();
      return;
    }
    const record = await loadTrack(slotId);
    if (!record) {
      setNames(prev => {
        const next = { ...prev };
        delete next[slotId];
        return next;
      });
      return;
    }
    playTrack(slotId, record.name, record.blob);
    setActive(slot.type);
    setPlaying(true);
    setPlayingSlotId(slotId);
    localStorage.setItem('habit-music-active', slotId);
  };

  const replaceTrack = (slotId: string) => {
    pendingId.current = slotId;
    fileRef.current?.click();
  };

  const handleAdd = () => {
    if (Object.keys(names).length >= MAX_LOCAL) {
      showToast(`本地音乐最多 ${MAX_LOCAL} 首，长按已上传的可以换掉`);
      return;
    }
    const free = UPLOAD_SLOTS.find(s => !names[s.id]);
    if (!free) {
      showToast('没有空位了，长按本地音乐可以更换');
      return;
    }
    pendingId.current = free.id;
    fileRef.current?.click();
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const id = pendingId.current;
    const slot = UPLOAD_SLOTS.find(s => s.id === id);
    if (!slot) return;
    const name = file.name.replace(/\.[^.]+$/, '').trim() || slot.label;
    try {
      await saveTrack(id, name, file);
    } catch {
      showToast('音乐没存进去，可能空间不足');
      return;
    }
    playTrack(id, name, file);
    setNames(prev => ({ ...prev, [id]: name }));
    setActive(slot.type);
    setPlaying(true);
    setPlayingSlotId(id);
    localStorage.setItem('habit-music-active', id);
    pendingId.current = '';
  };

  // 本地曲目按存储顺序排在固定曲目后面；重名加 (2)(3)
  const used = new Set(FIXED.map(i => i.label));
  const localTracks: Track[] = UPLOAD_SLOTS
    .filter(s => !!names[s.id])
    .map(s => {
      const raw = names[s.id];
      let label = raw;
      let n = 2;
      while (used.has(label)) label = `${raw} (${n++})`;
      used.add(label);
      return { type: s.type, icon: '🎵', label, kind: 'local' as const, slotId: s.id };
    });

  const tracks: Track[] = [
    ...FIXED.map(i => ({ ...i, kind: 'fixed' as const })),
    ...localTracks,
  ];
  const localCount = localTracks.length;
  const countLabel = localCount > MAX_LOCAL ? `本地 ${localCount}` : `本地 ${localCount}/${MAX_LOCAL}`;
  const activeLabel = playing ? tracks.find(t => t.type === active)?.label || '' : '';

  const trackButton = (track: Track) => {
    const isActive = active === track.type && playing;
    const isLocal = track.kind === 'local';
    const className = `flex w-full flex-col items-center gap-0.5 rounded-xl px-0.5 py-1 transition-all ${
      isActive
        ? isLocal
          ? 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 shadow-sm'
          : 'bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 shadow-sm'
        : isLocal
          ? 'text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-900/20'
          : 'text-[var(--muted)] hover:bg-[var(--surface-2)]'
    }`;
    const title = isLocal
      ? `${track.label}（点击播放/停止，长按/右键更换）`
      : track.title || track.label;
    return (
      <button key={track.type} onClick={() => isLocal ? handleLocal(track.slotId!) : toggleFixed(track.type)}
        onContextMenu={isLocal ? (e) => { e.preventDefault(); replaceTrack(track.slotId!); } : undefined}
        className={className}
        title={title}
        aria-pressed={isActive}
      >
        <span className="text-lg leading-none">{track.icon}</span>
        <span className="w-full truncate text-center text-[10px] leading-tight">{track.label}</span>
      </button>
    );
  };

  return (
    <div className="ht-card p-2.5">
      <div className="flex items-center gap-1.5 pb-1.5">
        <span className="shrink-0 text-[11px] font-medium text-[var(--text-2)]">🎵 背景音乐</span>
        {activeLabel && (
          <span className="min-w-0 truncate text-[10px] text-emerald-600">· {activeLabel}</span>
        )}
        <div className="flex-1" />
        <span className="shrink-0 text-[10px] text-[var(--muted)]">{countLabel}</span>
        {playing && playingSlotId && (
          <button
            onClick={() => replaceTrack(playingSlotId)}
            className="shrink-0 rounded-lg px-1.5 py-0.5 text-[10px] text-amber-500 hover:bg-amber-50 dark:hover:bg-amber-900/20"
            title="更换当前本地音乐"
          >
            🔄 更换
          </button>
        )}
        {playing && (
          <button
            onClick={stopAll}
            className="shrink-0 rounded-lg px-1.5 py-0.5 text-[10px] text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20"
          >
            ⏹ 停止
          </button>
        )}
      </div>

      <div className="grid grid-cols-6 gap-1">
        {tracks.map(trackButton)}
        {localCount < MAX_LOCAL && (
          <button
            onClick={handleAdd}
            className="flex w-full flex-col items-center gap-0.5 rounded-xl border border-dashed border-[var(--border-2)] px-0.5 py-1 text-[var(--muted)] transition-all hover:border-emerald-300 hover:text-emerald-600"
            title={`添加本地音乐（最多 ${MAX_LOCAL} 首）`}
          >
            <span className="text-lg leading-none">＋</span>
            <span className="w-full truncate text-center text-[10px] leading-tight">本地音乐</span>
          </button>
        )}
      </div>

      <input ref={fileRef} type="file" accept="audio/*" onChange={handleFile} className="hidden" />
    </div>
  );
}
