import { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { getAppName, getSupportEmail } from '../config/app';
import { translate, useI18n } from '../i18n';
import { showToast } from '../utils/toast';

interface ScreenshotItem {
  previewUrl: string;
  blob: Blob;
  name: string;
}

const MAX_SCREENSHOTS = 4;

function compressScreenshot(file: File): Promise<ScreenshotItem> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 960 / Math.max(img.width || 1, img.height || 1));
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error(translate('feedback.errCompressUnsupported')));
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new Error(translate('feedback.errCompressFailed')));
            return;
          }
          const previewUrl = URL.createObjectURL(blob);
          const safeName = (file.name || 'screenshot').replace(/\.[^.]+$/, '') + '.jpg';
          resolve({ previewUrl, blob, name: safeName });
        },
        'image/jpeg',
        0.65,
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error(translate('feedback.errReadImage')));
    };
    img.src = objectUrl;
  });
}

export default function FeedbackPage() {
  const navigate = useNavigate();
  const { t, lang } = useI18n();
  const appName = getAppName(lang);
  const supportEmail = getSupportEmail(lang);

  const [text, setText] = useState('');
  const [screenshots, setScreenshots] = useState<ScreenshotItem[]>([]);
  const [sent, setSent] = useState(false);
  const [sending, setSending] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const shotsRef = useRef(screenshots);
  shotsRef.current = screenshots;

  useEffect(() => {
    return () => {
      shotsRef.current.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    };
  }, []);

  const addScreenshot = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    if (screenshots.length >= MAX_SCREENSHOTS) {
      showToast(t('feedback.toastMaxShots', { max: MAX_SCREENSHOTS }));
      return;
    }
    try {
      const item = await compressScreenshot(file);
      setScreenshots((prev) => [...prev, item]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('feedback.toastAddFailed'));
    }
  };

  const removeScreenshot = (index: number) => {
    setScreenshots((prev) => {
      const target = prev[index];
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((_, j) => j !== index);
    });
  };

  const resetForm = () => {
    screenshots.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    setScreenshots([]);
    setText('');
    setSent(false);
  };

  const handleSend = async () => {
    if (!text.trim() || sending) return;
    setSending(true);
    try {
      const endpoint = `https://formsubmit.co/ajax/${encodeURIComponent(supportEmail)}`;
      let ok = false;

      if (screenshots.length > 0) {
        const formData = new FormData();
        formData.append('name', `${appName} User`);
        formData.append('_subject', `${appName} Feedback`);
        formData.append('message', `${text.trim()}\n\nScreenshots attached: ${screenshots.length}`);
        screenshots.forEach((item, idx) => {
          const field = idx === 0 ? 'attachment' : `attachment${idx + 1}`;
          formData.append(field, item.blob, item.name);
        });
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { Accept: 'application/json' },
          body: formData,
        });
        ok = res.ok;
      }

      if (!ok) {
        const shotSummary = screenshots.length > 0
          ? `\n\nScreenshots (${screenshots.length}): ${screenshots.map((s) => `${s.name} (${Math.round(s.blob.size / 1024)}KB)`).join(', ')}`
          : '';
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            name: `${appName} User`,
            message: `${text.trim()}${shotSummary}`,
            _subject: `${appName} Feedback`,
          }),
        });
        ok = res.ok;
      }

      if (ok) {
        setSent(true);
      } else {
        showToast(t('feedback.toastSendFailed'));
      }
    } catch {
      showToast(t('feedback.toastNetworkErr'));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="ht-page">
      <div className="ht-wrap">
        <div className="flex items-center justify-between mb-1">
          <h1 className="ht-title">{t('feedback.title')}</h1>
          <button onClick={() => navigate(-1)} className="ht-muted text-sm">← {t('common.back')}</button>
        </div>
        <p className="ht-sub mb-5">{t('feedback.subtitle')}</p>

        {sent ? (
          <div className="text-center py-12">
            <span className="text-5xl block mb-4">📬</span>
            <h2 className="text-lg font-bold text-[var(--text)] mb-2">{t('feedback.thanksTitle')}</h2>
            <p className="text-[var(--muted)] text-sm mb-4">{t('feedback.thanksDesc')}</p>
            <button onClick={resetForm} className="text-[var(--accent)] text-sm">{t('feedback.sendMore')}</button>
          </div>
        ) : (
          <div className="space-y-4">
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t('feedback.placeholder')}
              rows={6}
              className="w-full px-4 py-3 rounded-2xl bg-[var(--card)] border border-[var(--border)] text-[var(--text)] text-sm placeholder:text-[var(--muted-2)] resize-none focus:outline-none focus:ring-2 focus:ring-[var(--accent-border)]"
            />

            {screenshots.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {screenshots.map((s, i) => (
                  <div key={s.previewUrl} className="relative">
                    <img src={s.previewUrl} alt={t('feedback.shotAlt', { index: i + 1 })} className="w-20 h-20 object-cover rounded-lg border border-[var(--border)]" />
                    <button
                      type="button"
                      onClick={() => removeScreenshot(i)}
                      className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-red-500 text-white text-[10px] flex items-center justify-center"
                      aria-label={t('feedback.removeShotAria')}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={screenshots.length >= MAX_SCREENSHOTS}
                className="flex-1 py-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-[var(--text-2)] text-sm hover:bg-[var(--surface-2)] disabled:opacity-40 transition-colors"
              >
                {t('feedback.addShotBtn', { count: screenshots.length, max: MAX_SCREENSHOTS })}
              </button>
              <input ref={fileRef} type="file" accept="image/*" onChange={addScreenshot} className="hidden" />
              <button
                type="button"
                onClick={handleSend}
                disabled={!text.trim() || sending}
                className="flex-1 py-3 rounded-xl bg-[var(--accent)] text-white font-semibold text-sm hover:brightness-110 disabled:opacity-30 transition-all"
              >
                {sending ? t('feedback.sending') : t('feedback.sendBtn')}
              </button>
            </div>
            <p className="text-[10px] text-[var(--muted-2)] text-center">
              {t('feedback.footerEmail', { email: supportEmail })}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
