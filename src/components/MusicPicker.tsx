import { useState, useEffect, useRef } from 'react';
import {
  startSoundscape, stopSoundscape,
  saveTrack, loadTrack, hasTrack, playTrack,
  getPlayingState, getSoundscapeType,
  type SoundscapeType,
} from '../utils/audio';

// 内置声音
const BUILTIN: { type: SoundscapeType; icon: string; label: string }[] = [
  { type: 'fire',       icon: '🌧️', label: '雨声' },
  { type: 'rain2',      icon: '💧', label: '雨声2' },
  { type: 'ocean',      icon: '🌊', label: '海浪' },
  { type: 'canon',      icon: '🎻', label: 'Canon' },
  { type: 'fate',       icon: '🎺', label: '命运' },
  { type: 'fivehundred',icon: '🚂', label: '500 Miles' },
  { type: 'hometown',   icon: '🏠', label: '故乡' },
  { type: 'pipa',       icon: '🪕', label: '琵琶语' },
];

// 小程序同款 6 首（文件在 public/weapp-music/，与 App 同名文件分开）
const WEAPP_MUSIC: { type: SoundscapeType; icon: string; label: string }[] = [
  { type: 'weapp-bird',     icon: '🐦', label: '鸟叫' },
  { type: 'weapp-rain',     icon: '🌧️', label: '雨声' },
  { type: 'weapp-ocean',    icon: '🌊', label: '海浪' },
  { type: 'weapp-fire',     icon: '🔥', label: '柴火' },
  { type: 'weapp-peaceful', icon: '🍃', label: '宁静' },
  { type: 'weapp-symphony', icon: '🎻', label: '交响' },
];

type MusicTab = 'weapp' | 'builtin' | 'upload';

const TABS: { key: MusicTab; label: string }[] = [
  { key: 'weapp', label: '小程序' },
  { key: 'builtin', label: '内置' },
  { key: 'upload', label: '我的' },
];

const UPLOAD_SLOTS: { id: string; type: SoundscapeType; icon: string; label: string }[] = [
  { id: '0', type: 'slot0', icon: '🎸', label: 'music.1' },
  { id: '1', type: 'slot1', icon: '🥁', label: 'music.2' },
  { id: '2', type: 'slot2', icon: '🎷', label: 'music.3' },
  { id: '3', type: 'slot3', icon: '🎺', label: 'music.4' },
  { id: '4', type: 'slot4', icon: '🎻', label: 'music.5' },
  { id: '5', type: 'slot5', icon: '🪕', label: 'music.6' },
  { id: '6', type: 'slot6', icon: '🎵', label: 'music.7' },
  { id: '7', type: 'slot7', icon: '🎶', label: 'music.8' },
];

export default function MusicPicker() {
  const [active, setActive] = useState<SoundscapeType>(getSoundscapeType());
  const [playing, setPlaying] = useState(getPlayingState());
  const [uploaded, setUploaded] = useState<Set<string>>(new Set());
  const [playingSlotId, setPlayingSlotId] = useState<string>('');
  const [tab, setTab] = useState<MusicTab>(() => {
    const t = getSoundscapeType();
    if (t.startsWith('slot')) return 'upload';
    if (t.startsWith('weapp-') || t === 'none') return 'weapp';
    return 'builtin';
  });
  const fileRef = useRef<HTMLInputElement>(null);
  const pendingId = useRef<string>('');

  // 检查哪些槽已上传
  useEffect(() => {
    (async () => {
      const s = new Set<string>();
      for (const slot of UPLOAD_SLOTS) {
        if (await hasTrack(slot.id)) s.add(slot.id);
      }
      setUploaded(s);
    })();
  }, []);

  // 自动恢复上次播放的上传音乐
  useEffect(() => {
    const saved = localStorage.getItem('habit-music-active');
    if (saved) {
      loadTrack(saved).then(record => {
        if (record) playTrack(saved, record.name, record.blob);
        setActive(getSoundscapeType());
        setPlaying(getPlayingState());
      });
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const toggleBuiltin = (type: SoundscapeType) => {
    if (active === type && playing) {
      stopSoundscape(); setPlaying(false); setActive('none'); setPlayingSlotId('');
    } else {
      startSoundscape(type); setPlaying(true); setActive(type); setPlayingSlotId('');
      localStorage.removeItem('habit-music-active');
    }
  };

  const handleUploadSlot = async (slot: typeof UPLOAD_SLOTS[number]) => {
    const record = await loadTrack(slot.id);
    if (record) {
      // 已上传：点一下播放/停止，长按更换
      if (active === slot.type && playing) {
        stopSoundscape(); setPlaying(false); setActive('none'); setPlayingSlotId('');
        localStorage.removeItem('habit-music-active');
        return;
      }
      playTrack(slot.id, record.name, record.blob);
      setActive(slot.type); setPlaying(true); setPlayingSlotId(slot.id);
      localStorage.setItem('habit-music-active', slot.id);
      return;
    }
    // 未上传 → 弹出文件选择
    pendingId.current = slot.id;
    fileRef.current?.click();
  };

  // 长按/右键更换音乐
  const handleReplace = (slotId: string) => {
    pendingId.current = slotId;
    fileRef.current?.click();
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const id = pendingId.current;
    const slot = UPLOAD_SLOTS.find(s => s.id === id);
    const label = slot?.label || id;

    await saveTrack(id, label, file);
    playTrack(id, label, file);
    setActive(slot?.type || 'none'); setPlaying(true);
    setUploaded(prev => new Set([...prev, id]));
    localStorage.setItem('habit-music-active', id);
    e.target.value = '';
  };

  useEffect(() => {
    const i = setInterval(() => {
      setPlaying(getPlayingState());
      setActive(getSoundscapeType());
    }, 500);
    return () => clearInterval(i);
  }, []);

  // 当前播放的曲目属于哪个分组：切换分组时用一个小绿点提示「音乐还在响」
  const activeTab: MusicTab | null = active === 'none'
    ? null
    : active.startsWith('slot')
      ? 'upload'
      : active.startsWith('weapp-')
        ? 'weapp'
        : 'builtin';

  const builtinButton = (o: { type: SoundscapeType; icon: string; label: string }) => (
    <button key={o.type} onClick={() => toggleBuiltin(o.type)}
      className={`flex flex-col items-center gap-0.5 px-2 py-1.5 rounded-xl transition-all text-xs ${
        active === o.type && playing
          ? 'bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 scale-105 shadow-sm'
          : 'text-[var(--muted)] hover:bg-[var(--surface-2)]'
      }`}
      title={o.label}
    >
      <span className="text-lg">{o.icon}</span>
      <span className="text-[10px]">{o.label}</span>
    </button>
  );

  return (
    <div className="ht-card p-2.5">
      {/* 分组切换：小程序 6 首 / App 内置 / 我的上传 */}
      <div className="flex items-center justify-center gap-1 pb-2">
        {TABS.map(t => (
          <button key={t.key} onClick={() => setTab(t.key)}
            className={`relative px-2.5 py-1 rounded-full text-[11px] transition-all ${
              tab === t.key
                ? 'bg-indigo-500 text-white shadow-sm'
                : 'text-[var(--muted)] hover:bg-[var(--surface-2)]'
            }`}
          >
            {t.label}
            {activeTab === t.key && playing && (
              <span className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full bg-emerald-400" />
            )}
          </button>
        ))}
      </div>

      <div className="flex items-center gap-1 justify-center flex-wrap">
        {tab === 'weapp' && WEAPP_MUSIC.map(builtinButton)}
        {tab === 'builtin' && BUILTIN.map(builtinButton)}

        {/* 上传槽 */}
        {tab === 'upload' && UPLOAD_SLOTS.map(s => (
          <button key={s.id}
            onClick={() => handleUploadSlot(s)}
            onContextMenu={(e) => { e.preventDefault(); if (uploaded.has(s.id)) handleReplace(s.id); }}
            className={`relative flex flex-col items-center gap-0.5 px-2 py-1.5 rounded-xl transition-all text-xs ${
              active === s.type && playing
                ? 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 scale-105 shadow-sm'
                : uploaded.has(s.id)
                  ? 'text-emerald-500 hover:bg-emerald-50 dark:hover:bg-emerald-900/20'
                  : 'text-[var(--muted-2)] hover:bg-[var(--surface-2)]'
            }`}
            title={uploaded.has(s.id) ? `${s.label}（已就绪，右键/长按更换）` : `上传 ${s.label}`}
          >
            <span className="text-lg">{uploaded.has(s.id) ? s.icon : '➕'}</span>
            <span className="text-[10px]">{s.label}</span>
            {uploaded.has(s.id) && active !== s.type && (
              <span className="absolute top-0 right-0 text-[8px]">🔄</span>
            )}
          </button>
        ))}

        <input ref={fileRef} type="file" accept="audio/*" onChange={handleFile} className="hidden" />
      </div>

      {playing && (
        <div className="flex items-center justify-center gap-1 pt-2 mt-1.5 border-t border-[var(--border)]">
          <button
            onClick={() => { stopSoundscape(); setPlaying(false); setActive('none'); setPlayingSlotId(''); localStorage.removeItem('habit-music-active'); }}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 text-[11px] transition-all"
          >
            <span>⏹</span>
            <span>停止</span>
          </button>
          {playingSlotId && (
            <button
              onClick={() => { pendingId.current = playingSlotId; fileRef.current?.click(); }}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-900/20 text-[11px] transition-all"
              title="更换当前音乐"
            >
              <span>🔄</span>
              <span>更换</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
