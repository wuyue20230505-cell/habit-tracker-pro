// Screen Wake Lock API Hook（专注时保持屏幕常亮，切后台自动释放、切回前台自动续锁，并暴露真实锁状态）

import { useEffect, useState } from 'react';

interface WakeLockSentinelLike {
  released?: boolean;
  release: () => Promise<void>;
  addEventListener?: (type: 'release', listener: () => void) => void;
  removeEventListener?: (type: 'release', listener: () => void) => void;
}

interface NavigatorWithWakeLock {
  wakeLock?: {
    request: (type: 'screen') => Promise<WakeLockSentinelLike>;
  };
}

export function isWakeLockSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    Boolean((navigator as unknown as NavigatorWithWakeLock).wakeLock?.request)
  );
}

export function useWakeLock(enabled: boolean): { supported: boolean; active: boolean } {
  const supported = isWakeLockSupported();
  const [locked, setLocked] = useState(false);

  useEffect(() => {
    if (!enabled || !supported) {
      setLocked(false);
      return;
    }

    let cancelled = false;
    let sentinel: WakeLockSentinelLike | null = null;
    const nav = navigator as unknown as NavigatorWithWakeLock;

    const handleRelease = () => {
      sentinel = null;
      if (!cancelled) setLocked(false);
    };

    const acquire = async () => {
      if (cancelled || document.visibilityState !== 'visible') return;
      try {
        if (sentinel && !sentinel.released) {
          setLocked(true);
          return;
        }
        const lock = await nav.wakeLock!.request('screen');
        if (cancelled) {
          await lock.release().catch(() => {});
          return;
        }
        sentinel = lock;
        lock.addEventListener?.('release', handleRelease);
        setLocked(true);
      } catch {
        // 浏览器低电量/权限策略拒绝时静默降级，并保持 active=false 避免误报常亮中
        if (!cancelled) setLocked(false);
      }
    };

    const release = () => {
      if (!sentinel) {
        if (!cancelled) setLocked(false);
        return;
      }
      const toRelease = sentinel;
      sentinel = null;
      toRelease.removeEventListener?.('release', handleRelease);
      toRelease.release().catch(() => {});
      if (!cancelled) setLocked(false);
    };

    void acquire();

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void acquire();
      } else {
        release();
      }
    };

    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      release();
    };
  }, [enabled, supported]);

  return { supported, active: enabled && supported && locked };
}
