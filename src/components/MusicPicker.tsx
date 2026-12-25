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
import { SoundscapeIcon, UiIcon } from './AppIcon';
import { showToast } from '../utils/toast';

type MusicItem = { type: SoundscapeType; icon: string; label: string; title?: string };
type Track = MusicItem & { kind: 'fixed' | 'local'; slotId?: string };

// 本地音乐最多 6 首（旧的 6/7 号槽仍会显示，避免已有上传被藏掉）
const MAX_LOCAL = 6;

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

export default function MusicPicker({
  isBreak = false,
  collapsible = false,
}: {
  isBreak?: boolean;
  collapsible?: boolean;
}) {
  const { t, isEn } = useI18n();
  const [drawerOpen, setDrawerOpen] = useState(false);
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

  const fixedItems: MusicItem[] = getPickerTracksForEdition(APP_EDITION).map((tr) => ({
    type: tr.type,
    icon: tr.icon,
    label: t(tr.labelKey),
    title: tr.title,
  }));

  useEffect(() => {
    let alive = true;
    (async () => {
      const map: Record<string, string> = {};
      for (const slot of UPLOAD_SLOTS) {
        const record = await loadTrack(slot.id);
        if (record) map[slot.id] = record.name;
      }
      if (alive) setNames((prev) => ({ ...map, ...prev }));
    })();
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (isBreakRef.current || getPlayingState()) return;
    const saved = localStorage.getItem('habit-music-active');
    if (!saved) return;
    let alive = true;
    loadTrack(saved).then((record) => {
      if (!alive || isBreakRef.current || getPlayingState()) return;
      if (!record) {
        localStorage.removeItem('habit-music-active');
        return;
      }
      playTrack(saved, record.name, record.blob, { rememberForFocus: true });
      setNames((prev) => ({ ...prev, [saved]: record.name }));
      setActive(getSoundscapeType());
      setPlaying(getPlayingState());
      setPlayingSlotId(saved);
    });
    return () => { alive = false; };
  }, []);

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
    const slot = UPLOAD_SLOTS.find((s) => s.id === slotId);
    if (!slot) return;
    if (active === slot.type && playing) {
      stopAll();
      return;
    }
    const record = await loadTrack(slotId);
    if (!record) {
      setNames((prev) => {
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
    const free = UPLOAD_SLOTS.find((s) => !names[s.id]);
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
    const slot = UPLOAD_SLOTS.find((s) => s.id === id);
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
    setNames((prev) => ({ ...prev, [id]: name }));
    setActive(slot.type);
    setPlaying(true);
    setPlayingSlotId(id);
    localStorage.setItem('habit-music-active', id);
    pendingId.current = '';
  };

  const used = new Set(fixedItems.map((i) => i.label));
  const localTracks: Track[] = UPLOAD_SLOTS
    .filter((s) => !!names[s.id])
    .map((s) => {
      const raw = names[s.id];
      let label = raw;
      let n = 2;
      while (used.has(label)) label = `${raw} (${n++})`;
      used.add(label);
      return { type: s.type, icon: '🎵', label, kind: 'local' as const, slotId: s.id };
    });

  const tracks: Track[] = [
    ...fixedItems.map((i) => ({ ...i, kind: 'fixed' as const })),
    ...localTracks,
  ];
  const localCount = localTracks.length;
  const countLabel = localCount > MAX_LOCAL
    ? t('music.localCountOver', { count: localCount })
    : t('music.localCount', { count: localCount, max: MAX_LOCAL });
  const activeBuiltinFallback = ALL_BUILTIN_TRACKS.find((tr) => tr.type === active);
  const activeLabel = playing
    ? tracks.find((tr) => tr.type === active)?.label || (activeBuiltinFallback ? t(activeBuiltinFallback.labelKey) : '')
    : '';

  const trackButton = (track: Track) => {
    const isActive = active === track.type && playing;
    const isLocal = track.kind === 'local';
    const title = isLocal
      ? t('music.localTooltip', { label: track.label })
      : track.title || track.label;

    return (
      <button
        key={track.type}
        type="button"
        onClick={() => (isLocal ? handleLocal(track.slotId!) : toggleFixed(track.type))}
        onContextMenu={isLocal ? (e) => { e.preventDefault(); replaceTrack(track.slotId!); } : undefined}
        className="group relative flex flex-col items-center justify-center gap-1.5 rounded-xl px-1.5 py-2.5 border transition-all"
        style={
          isActive
            ? {
                background: 'var(--accent-soft)',
                borderColor: 'var(--accent-border)',
                color: 'var(--accent)',
              }
            : {
                background: 'var(--surface)',
                borderColor: 'var(--border)',
                color: 'var(--text-2)',
              }
        }
        title={title}
        aria-pressed={isActive}
      >
        {/* 播放中动态微声波指示 */}
        {isActive && (
          <span className="absolute top-1.5 right-1.5 flex items-end gap-[2px] h-2.5" aria-hidden="true">
            <span className="ht-eq-bar" style={{ animationDelay: '0ms' }} />
            <span className="ht-eq-bar" style={{ animationDelay: '160ms' }} />
            <span className="ht-eq-bar" style={{ animationDelay: '320ms' }} />
          </span>
        )}

        <span
          className="w-8 h-8 rounded-lg flex items-center justify-center transition-colors"
          style={
            isActive
              ? { background: 'var(--accent)', color: 'var(--accent-fg)' }
              : isLocal
                ? { background: 'rgba(16, 185, 129, 0.12)', color: 'var(--green)' }
                : { background: 'var(--card)', color: 'var(--text)', border: '1px solid var(--border)' }
          }
        >
          <SoundscapeIcon type={track.type} isLocal={isLocal} size={16} />
        </span>

        <span
          className="w-full truncate text-center text-[10.5px] leading-tight"
          style={{
            color: isActive ? 'var(--accent)' : 'var(--text-2)',
            fontWeight: isActive ? 600 : 500,
          }}
        >
          {track.label}
        </span>
      </button>
    );
  };

  const panel = (
    <div className={collapsible ? '' : 'ht-card p-3.5'}>
      {/* 录音室级声景顶栏 */}
      <div className="flex items-center gap-2 pb-3 mb-3 border-b" style={{ borderColor: 'var(--border)' }}>
        <span
          className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
          style={
            playing
              ? { background: 'var(--accent)', color: 'var(--accent-fg)' }
              : { background: 'var(--surface)', color: 'var(--text-2)', border: '1px solid var(--border)' }
          }
        >
          <UiIcon name="headphones" size={14} />
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-semibold truncate" style={{ color: 'var(--text)' }}>
              {t('music.title')}
            </span>
            {activeLabel && (
              <span
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold truncate max-w-[110px]"
                style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                <span className="w-1.5 h-1.5 rounded-full animate-pulse shrink-0" style={{ background: 'var(--accent)' }} />
                <span className="truncate">{activeLabel}</span>
              </span>
            )}
          </div>
          <div className="text-[10px] ht-num mt-0.5" style={{ color: 'var(--muted)' }}>
            {countLabel}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {playing && playingSlotId && (
            <button
              type="button"
              onClick={() => replaceTrack(playingSlotId)}
              className="ht-btn !px-2 !py-1 !text-[10.5px] inline-flex items-center gap-1"
              title={t('music.replaceTitle')}
            >
              <UiIcon name="replace" size={12} />
              <span>{t('music.replaceBtn')}</span>
            </button>
          )}
          {playing && (
            <button
              type="button"
              onClick={stopAll}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10.5px] font-medium transition-colors"
              style={{
                background: 'rgba(220, 38, 38, 0.1)',
                color: 'var(--red)',
                border: '1px solid rgba(220, 38, 38, 0.22)',
              }}
            >
              <UiIcon name="stop" size={11} />
              <span>{t('music.stopBtn')}</span>
            </button>
          )}
          {collapsible && (
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className="ht-btn !px-2.5 !py-1 !text-[11px]"
            >
              {t('timer.soundClose')}
            </button>
          )}
        </div>
      </div>

      {/* 舒展的 4 列触感声景磁贴 */}
      <div className={`grid gap-2 ${APP_EDITION === 'en' || isEn ? 'grid-cols-4' : 'grid-cols-4 sm:grid-cols-5'}`}>
        {tracks.map(trackButton)}
        {localCount < MAX_LOCAL && (
          <button
            type="button"
            onClick={handleAdd}
            className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed px-1.5 py-2.5 transition-all"
            style={{
              borderColor: 'var(--border-2)',
              color: 'var(--muted)',
              background: 'transparent',
            }}
            title={t('music.addLocalTitle', { max: MAX_LOCAL })}
          >
            <span
              className="w-8 h-8 rounded-lg flex items-center justify-center"
              style={{ background: 'var(--surface)' }}
            >
              <UiIcon name="plus" size={16} />
            </span>
            <span className="w-full truncate text-center text-[10.5px] font-medium leading-tight">
              {t('music.addLocal')}
            </span>
          </button>
        )}
      </div>

      <input ref={fileRef} type="file" accept="audio/*" onChange={handleFile} className="hidden" />
    </div>
  );

  if (!collapsible) {
    return panel;
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          unlockAudio();
          setDrawerOpen(true);
        }}
        className="fixed left-1/2 -translate-x-1/2 w-[calc(100%-2rem)] max-w-[420px] z-30 rounded-2xl ht-floating-nav px-3.5 py-2.5 flex items-center justify-between gap-2.5 transition-all"
        style={{ bottom: 'calc(1rem + env(safe-area-inset-bottom, 0px))' }}
        aria-expanded={drawerOpen}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
            style={
              playing
                ? { background: 'var(--accent-soft)', color: 'var(--accent)', border: '1px solid var(--accent-border)' }
                : { background: 'var(--surface)', color: 'var(--text-2)', border: '1px solid var(--border)' }
            }
          >
            <UiIcon name="headphones" size={15} />
          </span>
          {playing && (
            <span className="flex items-end gap-[2px] h-3 shrink-0" aria-hidden="true">
              <span className="ht-eq-bar" style={{ animationDelay: '0ms' }} />
              <span className="ht-eq-bar" style={{ animationDelay: '160ms' }} />
              <span className="ht-eq-bar" style={{ animationDelay: '320ms' }} />
            </span>
          )}
          <span className="text-xs font-medium truncate" style={{ color: 'var(--text)' }}>
            {activeLabel
              ? t('timer.soundPlaying', { label: activeLabel })
              : t('timer.soundNone')}
          </span>
        </div>
        <span
          className="inline-flex items-center gap-0.5 px-2.5 py-1 rounded-full text-[11px] font-semibold shrink-0"
          style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
        >
          <span>{t('timer.soundOpen')}</span>
          <UiIcon name="chevron-up" size={13} strokeWidth={2.2} />
        </span>
      </button>

      {drawerOpen && (
        <div className="ht-overlay" onClick={() => setDrawerOpen(false)}>
          <div className="ht-sheet" onClick={(e) => e.stopPropagation()}>
            <div
              className="w-10 h-1 rounded-full mx-auto mb-3"
              style={{ background: 'var(--border-2)' }}
            />
            {panel}
          </div>
        </div>
      )}
    </>
  );
}
