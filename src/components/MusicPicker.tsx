import { useState, useEffect, useRef } from 'react';
import { APP_EDITION } from '../config/app';
import { useI18n } from '../i18n';
import {
  ALL_BUILTIN_TRACKS,
  startSoundscape, stopSoundscape,
  saveTrack, loadTrack, playTrack,
  getPlayingState, getSoundscapeType,
  getPickerTracksForEdition,
  subscribeAudioState,
  unlockAudio,
  type SoundscapeType,
} from '../utils/audio';
import { showToast } from '../utils/toast';

type MusicItem = { type: SoundscapeType; icon: string; label: string; title?: string };
type Track = MusicItem & { kind: 'fixed' | 'local'; slotId?: string };

// 本地音乐最多 6 首（旧的 6/7 号槽仍会显示，避免已有上传被藏掉）
const MAX_LOCAL = 6;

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

export default function MusicPicker({ isBreak = false }: { isBreak?: boolean }) {
  const { t, isEn } = useI18n();
  const [active, setActive] = useState<SoundscapeType>(getSoundscapeType());
  const [playing, setPlaying] = useState(getPlayingState());
  const [names, setNames] = useState<Record<string, string>>({});
  const [playingSlotId, setPlayingSlotId] = useState<string>(() => {
    const type = getSoundscapeType();
    return type.startsWith('slot') ? type.slice(4) : '';
  });
  const fileRef = useRef<HTMLInputElement>(null);
  const pendingId = useRef<string>('');
  const isBreakRef = useRef(isBreak);
  isBreakRef.current = isBreak;

  // 按版本构建过滤曲库（CN 保留全部现有曲目；EN 仅 7 首自然白噪音）
  const fixedItems: MusicItem[] = getPickerTracksForEdition(APP_EDITION).map((tr) => ({
    type: tr.type,
    icon: tr.icon,
    label: t(tr.labelKey),
    title: tr.title,
  }));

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

  // 自动恢复上次播放的本地音乐（仅在专注阶段且当前尚未播放任何音轨时，避免顶掉休息音乐）
  useEffect(() => {
    if (isBreakRef.current || getPlayingState()) return;
    const saved = localStorage.getItem('habit-music-active');
    if (!saved) return;
    let alive = true;
    loadTrack(saved).then(record => {
      if (!alive || isBreakRef.current || getPlayingState()) return;
      if (!record) {
        localStorage.removeItem('habit-music-active');
        return;
      }
      playTrack(saved, record.name, record.blob, { rememberForFocus: true });
      setNames(prev => ({ ...prev, [saved]: record.name }));
      setActive(getSoundscapeType());
      setPlaying(getPlayingState());
      setPlayingSlotId(saved);
    });
    return () => { alive = false; };
  }, []);

  // 订阅音频引擎状态变化 + 保底同步（专注→休息自动切曲、休息结束停音时即时刷新 UI）
  useEffect(() => {
    const sync = () => {
      const isPlaying = getPlayingState();
      const type = getSoundscapeType();
      setPlaying(isPlaying);
      setActive(type);
      setPlayingSlotId(isPlaying && type.startsWith('slot') ? type.slice(4) : '');
    };
    const unsubscribe = subscribeAudioState(sync);
    const i = setInterval(sync, 500);
    return () => {
      unsubscribe();
      clearInterval(i);
    };
  }, []);

  const stopAll = () => {
    stopSoundscape({ clearFocusSelection: !isBreak });
    setPlaying(false);
    setActive('none');
    setPlayingSlotId('');
    if (!isBreak) localStorage.removeItem('habit-music-active');
  };

  const toggleFixed = (type: SoundscapeType) => {
    unlockAudio();
    if (active === type && playing) {
      stopAll();
      return;
    }
    startSoundscape(type, { rememberForFocus: !isBreak });
    setPlaying(getPlayingState());
    setActive(getSoundscapeType());
    setPlayingSlotId('');
    if (!isBreak) localStorage.removeItem('habit-music-active');
  };

  const handleLocal = async (slotId: string) => {
    unlockAudio();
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
    playTrack(slotId, record.name, record.blob, { rememberForFocus: !isBreak });
    setActive(slot.type);
    setPlaying(true);
    setPlayingSlotId(slotId);
    if (!isBreak) localStorage.setItem('habit-music-active', slotId);
  };

  const replaceTrack = (slotId: string) => {
    pendingId.current = slotId;
    fileRef.current?.click();
  };

  const handleAdd = () => {
    if (Object.keys(names).length >= MAX_LOCAL) {
      showToast(t('music.toastMaxLocal', { max: MAX_LOCAL }));
      return;
    }
    const free = UPLOAD_SLOTS.find(s => !names[s.id]);
    if (!free) {
      showToast(t('music.toastNoSlot'));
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
    const fallbackName = t('music.defaultLocalName', { num: Number(slot.id) + 1 });
    const name = file.name.replace(/\.[^.]+$/, '').trim() || fallbackName;
    try {
      await saveTrack(id, name, file);
    } catch {
      showToast(t('music.toastSaveFailed'));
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

  const used = new Set(fixedItems.map(i => i.label));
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
    ...fixedItems.map(i => ({ ...i, kind: 'fixed' as const })),
    ...localTracks,
  ];
  const localCount = localTracks.length;
  const countLabel = localCount > MAX_LOCAL
    ? t('music.localCountOver', { count: localCount })
    : t('music.localCount', { count: localCount, max: MAX_LOCAL });
  const activeBuiltinFallback = ALL_BUILTIN_TRACKS.find(tr => tr.type === active);
  const activeLabel = playing
    ? tracks.find(tr => tr.type === active)?.label || (activeBuiltinFallback ? t(activeBuiltinFallback.labelKey) : '')
    : '';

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
      ? t('music.localTooltip', { label: track.label })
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
        <span className="shrink-0 text-[11px] font-medium text-[var(--text-2)]">{t('music.title')}</span>
        {activeLabel && (
          <span className="min-w-0 truncate text-[10px] text-emerald-600">· {activeLabel}</span>
        )}
        <div className="flex-1" />
        <span className="shrink-0 text-[10px] text-[var(--muted)]">{countLabel}</span>
        {playing && playingSlotId && (
          <button
            onClick={() => replaceTrack(playingSlotId)}
            className="shrink-0 rounded-lg px-1.5 py-0.5 text-[10px] text-amber-500 hover:bg-amber-50 dark:hover:bg-amber-900/20"
            title={t('music.replaceTitle')}
          >
            {t('music.replaceBtn')}
          </button>
        )}
        {playing && (
          <button
            onClick={stopAll}
            className="shrink-0 rounded-lg px-1.5 py-0.5 text-[10px] text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20"
          >
            {t('music.stopBtn')}
          </button>
        )}
      </div>

      <div className={`grid gap-1 ${APP_EDITION === 'en' || isEn ? 'grid-cols-4' : 'grid-cols-6'}`}>
        {tracks.map(trackButton)}
        {localCount < MAX_LOCAL && (
          <button
            onClick={handleAdd}
            className="flex w-full flex-col items-center gap-0.5 rounded-xl border border-dashed border-[var(--border-2)] px-0.5 py-1 text-[var(--muted)] transition-all hover:border-emerald-300 hover:text-emerald-600"
            title={t('music.addLocalTitle', { max: MAX_LOCAL })}
          >
            <span className="text-lg leading-none">+</span>
            <span className="w-full truncate text-center text-[10px] leading-tight">{t('music.addLocal')}</span>
          </button>
        )}
      </div>

      <input ref={fileRef} type="file" accept="audio/*" onChange={handleFile} className="hidden" />
    </div>
  );
}
