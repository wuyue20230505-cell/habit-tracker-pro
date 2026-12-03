import { APP_EDITION } from '../config/app';
import { useI18n } from '../i18n';
import { showToast } from '../utils/toast';

interface Props {
  open: boolean;
  onClose: () => void;
}

// 中文版暂保留蒲公英外链（已记入 CLAUDE.md TODO）；英文版 / 英文模式改展示 PWA 安装指南，不展示中文蒲公英外链
const PGYER_URL = 'https://www.pgyer.com/xgzz';
const QR_URL = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(PGYER_URL)}`;

export default function DownloadModal({ open, onClose }: Props) {
  const { t, isEn } = useI18n();
  if (!open) return null;

  const showCnPgyer = APP_EDITION === 'cn' && !isEn;
  const currentUrl =
    typeof window !== 'undefined' && /^https?:\/\//i.test(window.location.origin)
      ? window.location.origin
      : '';

  const copyAppUrl = async () => {
    if (!currentUrl) return;
    try {
      await navigator.clipboard.writeText(currentUrl);
      showToast(t('download.linkCopied'));
    } catch {
      showToast(t('common.copyFailed'));
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div
        className="bg-black/75 backdrop-blur-md border border-white/15 rounded-3xl p-6 max-w-sm w-full shadow-2xl text-center max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-xl font-bold text-white mb-2 drop-shadow">{t('download.title')}</h2>

        {showCnPgyer ? (
          <>
            <p className="text-sm text-white/60 mb-4">{t('download.subtitleCn')}</p>

            {/* 蒲公英 — 微信扫码安装（中文版保留） */}
            <div className="bg-emerald-50/15 border-2 border-emerald-300/30 rounded-2xl p-4 mb-4">
              <div className="flex items-center justify-center gap-2 mb-3">
                <span className="text-lg">📱</span>
                <h3 className="font-bold text-emerald-300 text-sm">{t('download.wechatScan')}</h3>
              </div>
              <div className="bg-white rounded-xl p-2 mb-3 inline-block">
                <img src={QR_URL} alt={t('download.qrAlt')} className="w-40 h-40" />
              </div>
              <p className="text-xs text-emerald-300">{t('download.wechatSteps')}</p>
            </div>

            <a
              href={PGYER_URL}
              target="_blank"
              rel="noopener"
              className="block w-full py-3 rounded-xl bg-indigo-500 text-white font-bold text-sm text-center hover:bg-indigo-600 transition-colors mb-2"
            >
              {t('download.directDownload')}
            </a>
            <p className="text-[10px] text-white/40 mb-4">{t('download.unknownSources')}</p>

            <div className="bg-white/10 rounded-2xl p-3 mb-4">
              <p className="text-xs text-white/60">
                {t('download.webHintPrefix')}
                <span className="text-white/80 font-mono text-[10px]">my-project-rust-six-71.vercel.app</span>
                {t('download.webHintSuffix')}
              </p>
            </div>
          </>
        ) : (
          <>
            <p className="text-xs text-white/75 mb-4 leading-relaxed">{t('download.pwaSubtitle')}</p>
            <div className="space-y-2.5 text-left mb-4">
              <div className="bg-white/10 rounded-2xl p-3">
                <div className="text-xs font-bold text-white">{t('download.pwaIosTitle')}</div>
                <p className="text-[11px] text-white/75 mt-0.5 leading-relaxed">{t('download.pwaIosDesc')}</p>
              </div>
              <div className="bg-white/10 rounded-2xl p-3">
                <div className="text-xs font-bold text-white">{t('download.pwaAndroidTitle')}</div>
                <p className="text-[11px] text-white/75 mt-0.5 leading-relaxed">{t('download.pwaAndroidDesc')}</p>
              </div>
              <div className="bg-white/10 rounded-2xl p-3">
                <div className="text-xs font-bold text-white">{t('download.pwaDesktopTitle')}</div>
                <p className="text-[11px] text-white/75 mt-0.5 leading-relaxed">{t('download.pwaDesktopDesc')}</p>
              </div>
            </div>
            {currentUrl && (
              <button
                type="button"
                onClick={copyAppUrl}
                className="w-full py-2.5 rounded-xl bg-indigo-500 text-white font-semibold text-sm hover:bg-indigo-600 transition-colors mb-3"
              >
                {t('download.copyLink')}
              </button>
            )}
          </>
        )}

        <button
          onClick={onClose}
          className="w-full py-3 rounded-2xl bg-white/10 text-white/80 font-medium hover:bg-white/15 transition-colors text-sm"
        >
          {t('common.close')}
        </button>
      </div>
    </div>
  );
}
