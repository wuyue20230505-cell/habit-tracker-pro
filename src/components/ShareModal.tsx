import { APP_EDITION, getAppName } from '../config/app';
import { useI18n } from '../i18n';
import { showToast } from '../utils/toast';

interface Props {
  open: boolean;
  onClose: () => void;
}

// 中文版保留蒲公英外链（已记入 CLAUDE.md TODO）；英文版 / 英文模式绝不出现中文蒲公英外链
const CN_PGYER_LINK = 'https://www.pgyer.com/xgzzpro';

export default function ShareModal({ open, onClose }: Props) {
  const { t, lang, isEn } = useI18n();
  if (!open) return null;

  const useCnPgyer = APP_EDITION === 'cn' && !isEn;
  const appName = getAppName(lang);
  const webUrl =
    typeof window !== 'undefined' && /^https?:\/\//i.test(window.location.origin)
      ? window.location.origin
      : '';

  const shareText = isEn
    ? `🎯 ${appName} — Minimalist Paper-Style Habit Tracker & Focus Timer

✅ Unlimited habits, 365-day heatmaps & streak-safe days off
🍅 Pomodoro countdown + Stopwatch with natural ambient audio
🎯 Build & Limit goals + Countdown milestones
☁️ Offline-first with optional cloud sync${webUrl ? `\n\n🌐 Try it: ${webUrl}` : ''}`
    : useCnPgyer
      ? `🎯 ${appName} — 自律打卡神器！

✅ 每日打卡 + 番茄钟专注
🍅 环境白噪音 + 钢琴曲
🏆 全站排行榜 PK
📊 周/月/年数据统计

📥 免费下载：${CN_PGYER_LINK}

我已经坚持打卡了，一起来卷！💪`
      : `🎯 ${appName} — 纸感手账习惯打卡与专注计时器

✅ 无限习惯、365 天热力图与请假护连击
🍅 番茄钟倒计时 + 自由正计时 + 自然白噪音
🎯 养成/戒除目标 + 重要倒数日
☁️ 本地离线可用，支持多端云同步${webUrl ? `\n\n🌐 在线体验：${webUrl}` : ''}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      showToast(useCnPgyer ? t('share.toastCopiedCn') : t('share.toastCopiedEn'));
    } catch {
      showToast(t('share.toastCopyFallback'));
    }
  };

  const canNativeShare = !useCnPgyer && typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const handleNativeShare = async () => {
    try {
      await navigator.share({
        title: appName,
        text: shareText,
        ...(webUrl ? { url: webUrl } : {}),
      });
    } catch {
      /* user cancelled */
    }
  };

  return (
    <div className="ht-overlay" onClick={onClose}>
      <div className="ht-sheet !max-w-sm mx-4" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-bold text-[var(--text)] mb-3">{t('share.title')}</h2>

        <p className="text-sm text-[var(--muted)] mb-3 text-center">
          {useCnPgyer ? t('share.hintCn') : t('share.hintEn')}
        </p>

        <div className="space-y-2 mb-3">
          <button
            onClick={handleCopy}
            className="w-full py-3 rounded-xl bg-emerald-500 text-white font-bold hover:bg-emerald-600 transition-colors text-sm"
          >
            {t('share.copyBtn')}
          </button>
          {canNativeShare && (
            <button
              onClick={handleNativeShare}
              className="w-full py-2.5 rounded-xl bg-indigo-500 text-white font-semibold hover:bg-indigo-600 transition-colors text-sm"
            >
              {t('share.nativeBtn')}
            </button>
          )}
        </div>

        <div className="border border-[var(--border-2)] rounded-xl p-4 mb-3 bg-[var(--surface)] select-all" onClick={handleCopy}>
          <pre className="text-sm text-[var(--text-2)] whitespace-pre-wrap font-sans leading-relaxed select-text pointer-events-auto">{shareText}</pre>
        </div>

        <button
          onClick={onClose}
          className="w-full py-2.5 rounded-xl bg-[var(--surface)] text-[var(--text-2)] hover:bg-[var(--surface-2)] transition-colors text-sm"
        >
          {t('common.close')}
        </button>
      </div>
    </div>
  );
}
