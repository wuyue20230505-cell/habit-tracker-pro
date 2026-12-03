// 把用户选择的图片压成小尺寸 data URL 存进 localStorage / 备份 JSON / 云端表
// 头像固定压到 96x96 (< 8KB) 存 user_settings.avatar_data，绝不放进 JWT user_metadata。

import { translate } from '../i18n';

const MAX_INPUT_BYTES = 12 * 1024 * 1024;
const AVATAR_MAX_CHARS = 10_800; // base64 约对应 8KB 二进制

function canvasToCompactDataUrl(
  canvas: HTMLCanvasElement,
  webpQuality: number,
  jpegQuality: number,
): string {
  const webp = canvas.toDataURL('image/webp', webpQuality);
  if (webp.startsWith('data:image/webp')) return webp;
  return canvas.toDataURL('image/jpeg', jpegQuality);
}

export async function fileToIconDataUrl(file: File, size = 128): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error(translate('image.selectImage'));
  }
  if (file.size > MAX_INPUT_BYTES) {
    throw new Error(translate('image.tooLarge'));
  }

  const bitmap = await loadBitmap(file);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error(translate('image.unsupported'));

  // cover 裁切，避免图标变形
  const scale = Math.max(size / bitmap.width, size / bitmap.height);
  const w = bitmap.width * scale;
  const h = bitmap.height * scale;
  ctx.drawImage(bitmap, (size - w) / 2, (size - h) / 2, w, h);
  if ('close' in bitmap) bitmap.close();

  return canvasToCompactDataUrl(canvas, 0.82, 0.85);
}

/** 压缩用户自定义头像到 96x96 且 < 8KB，供 user_settings.avatar_data 存储 */
export async function fileToAvatarDataUrl(file: File, size = 96): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error(translate('image.selectImage'));
  }
  if (file.size > MAX_INPUT_BYTES) {
    throw new Error(translate('image.tooLarge'));
  }

  const bitmap = await loadBitmap(file);
  const render = (dim: number, q: number): string => {
    const canvas = document.createElement('canvas');
    canvas.width = dim;
    canvas.height = dim;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error(translate('image.unsupported'));
    const scale = Math.max(dim / bitmap.width, dim / bitmap.height);
    const w = bitmap.width * scale;
    const h = bitmap.height * scale;
    ctx.drawImage(bitmap, (dim - w) / 2, (dim - h) / 2, w, h);
    return canvasToCompactDataUrl(canvas, q, q);
  };

  try {
    let out = render(size, 0.72);
    if (out.length > AVATAR_MAX_CHARS) out = render(size, 0.55);
    if (out.length > AVATAR_MAX_CHARS) out = render(64, 0.55);
    return out;
  } finally {
    if ('close' in bitmap) bitmap.close();
  }
}

/**
 * 同步前二次压缩超限 data:image/*（防 413 与省 Supabase 免费版 5GB 流量）。
 * 非浏览器环境（如 Node 单元测试）直接原样返回或安全兜底。
 */
export async function shrinkDataUrlIfNeeded(
  dataUrl: string | undefined,
  maxChars = 24_000,
  maxDim = 96,
): Promise<string | undefined> {
  if (!dataUrl || !dataUrl.startsWith('data:image/') || dataUrl.length <= maxChars) {
    return dataUrl;
  }
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return dataUrl;
  }

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('image load failed'));
      el.src = dataUrl;
    });

    const attempts: [number, number][] = [
      [maxDim, 0.7],
      [Math.min(maxDim, 72), 0.55],
      [Math.min(maxDim, 56), 0.45],
    ];
    let best = dataUrl;
    for (const [dim, quality] of attempts) {
      const ratio = Math.min(1, dim / Math.max(img.width || dim, img.height || dim));
      const w = Math.max(1, Math.round((img.width || dim) * ratio));
      const h = Math.max(1, Math.round((img.height || dim) * ratio));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) break;
      ctx.drawImage(img, 0, 0, w, h);
      const next = canvasToCompactDataUrl(canvas, quality, quality);
      if (next.length < best.length) best = next;
      if (best.length <= maxChars) return best;
    }
    return best;
  } catch {
    return dataUrl;
  }
}

/** 压缩倒数日等封面大图为可持久化的 data URL，避免 blob: 链接卸载后失效 */
export async function fileToCoverDataUrl(file: File, maxWidth = 720, maxHeight = 480): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error(translate('image.selectImage'));
  }
  if (file.size > MAX_INPUT_BYTES) {
    throw new Error(translate('image.tooLarge'));
  }

  const bitmap = await loadBitmap(file);
  const ratio = Math.min(1, maxWidth / bitmap.width, maxHeight / bitmap.height);
  const w = Math.max(1, Math.round(bitmap.width * ratio));
  const h = Math.max(1, Math.round(bitmap.height * ratio));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error(translate('image.unsupported'));

  ctx.drawImage(bitmap, 0, 0, w, h);
  if ('close' in bitmap) bitmap.close();

  return canvasToCompactDataUrl(canvas, 0.8, 0.82);
}

function loadBitmap(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') {
    return createImageBitmap(file).catch(() => loadImageElement(file));
  }
  return loadImageElement(file);
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(translate('image.readFailed')));
    };
    img.src = url;
  });
}
