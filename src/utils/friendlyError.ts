// 云同步/登录的网络错误统一转成用户能看懂的话（支持中英双语）。
// 注意：离线打卡本身不依赖网络，这里只影响云功能。

import type { AppLanguage } from '../types';
import { getCurrentLanguage, translate } from '../i18n';

const NETWORK_PATTERNS = [
  /failed to fetch/i,
  /networkerror/i,
  /load failed/i,
  /network request failed/i,
  /fetch failed/i,
  /err_connection/i,
  /err_name_not_resolved/i,
  /err_internet_disconnected/i,
  /timeout/i,
  /aborted/i,
  /offline/i,
];

export function isNetworkError(message?: string | null): boolean {
  if (!message) return false;
  return NETWORK_PATTERNS.some((re) => re.test(message));
}

export function friendlyCloudError(
  message?: string | null,
  lang: AppLanguage = getCurrentLanguage(),
): string {
  if (isNetworkError(message)) {
    return translate('error.network', undefined, lang);
  }
  if (message && /invalid login credentials/i.test(message)) {
    return translate('error.invalidLogin', undefined, lang);
  }
  if (message && /user already registered/i.test(message)) {
    return translate('error.userExists', undefined, lang);
  }
  if (message && /email not confirmed/i.test(message)) {
    return translate('error.emailNotConfirmed', undefined, lang);
  }
  if (message && /rate limit|too many requests/i.test(message)) {
    return translate('error.rateLimit', undefined, lang);
  }
  return message || translate('error.generic', undefined, lang);
}
