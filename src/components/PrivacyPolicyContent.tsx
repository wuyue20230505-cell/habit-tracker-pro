// 隐私政策内容 —— 单源维护中英双语，供 PrivacyPage 与首次启动同意弹窗复用，并与 privacy/index.html 保持同步
// 注意：版本号变更(PRIVACY_VERSION)会触发所有用户重新同意(符合政策第7条)
import { getAppName, getSupportEmail } from '../config/app';
import { useI18n } from '../i18n';

export const PRIVACY_VERSION = '1.1';
export const PRIVACY_UPDATED = '2026年12月2日';
export const PRIVACY_UPDATED_EN = 'December 2, 2026';

type Section = { title: string; items: (string | { strong: string; text: string })[] };

function getZhSections(email: string): Section[] {
  return [
    {
      title: '1. 我们收集的信息',
      items: [
        { strong: '账号信息', text: '注册账号时，我们收集您的邮箱地址、昵称和头像（emoji、卡通头像或压缩后的自选图片）。未登录使用时不会收集任何账号信息。' },
        { strong: '习惯与打卡数据', text: '您创建的习惯名称、图标、颜色、频率、排序、打卡日期与备注。' },
        { strong: '目标、倒数日与番茄钟', text: '您创建的养成/戒除目标与记录、倒数日及封面、番茄钟专注时长与偏好设置。' },
        { strong: '设备信息', text: '本应用不收集设备标识符（如 IMEI、MAC 地址、Android ID）、位置信息或其他设备敏感数据。' },
      ],
    },
    {
      title: '2. 信息的使用',
      items: [
        { strong: '仅用于核心功能', text: '习惯打卡记录、目标与倒数日管理、数据统计图表、排行榜排名展示、番茄钟计时与跨设备云同步。' },
        { strong: '公开展示', text: '登录并参与排行时，您的昵称和公开头像（不含本地原图）会在排行榜中展示给其他用户。' },
        { strong: '不用于商业', text: '我们不会将您的个人信息用于广告投放、用户画像分析、自动化决策或任何其他商业目的。' },
        { strong: '不分享', text: '我们不会将您的个人信息出售或分享给任何第三方。' },
      ],
    },
    {
      title: '3. 信息的存储与安全',
      items: [
        { strong: '云端存储', text: '登录后的数据存储在 Supabase 云服务器（开启行级隔离 RLS，仅本人可读写），全程采用 TLS 加密传输。' },
        { strong: '网页托管', text: '网页端托管于 Vercel 平台。' },
        { strong: '本地数据', text: '本地数据存储在您设备的 localStorage 中，支持完全离线使用，仅限您本地访问。' },
      ],
    },
    {
      title: '4. 您的隐私权利',
      items: [
        { strong: '访问权', text: '您可随时在应用内查看您的所有个人数据、打卡、目标与倒数日记录。' },
        { strong: '修改权', text: '您可随时在应用内无限次修改昵称、头像等个人资料。' },
        { strong: '数据导出', text: '您可随时在「统计 → 数据备份与迁移」一键导出完整 JSON 备份或 CSV 表格。' },
        { strong: '删除权', text: '您可在应用内「个人资料」自行永久删除账号，所有云端数据（习惯、打卡、目标、倒数日、番茄钟、设置、排行榜）将立即级联清除，不可恢复。' },
        { strong: '撤回同意', text: '您可随时通过删除账号或卸载应用撤回对隐私政策的同意，无需额外审批。' },
      ],
    },
    {
      title: '5. 第三方服务',
      items: [
        { strong: 'Supabase', text: '提供用户认证与加密云端数据存储服务。隐私政策：https://supabase.com/privacy' },
        { strong: 'Vercel', text: '提供网页托管服务。隐私政策：https://vercel.com/legal/privacy-policy' },
        { strong: '合规声明', text: '以上第三方服务均符合 GDPR 和行业安全标准。' },
      ],
    },
    {
      title: '6. 儿童隐私',
      items: [
        '本应用不面向 13 岁以下儿童。我们不会故意收集儿童的个人信息。如发现儿童信息被收集，请立即联系我们删除。',
      ],
    },
    {
      title: '7. 隐私政策更新',
      items: [
        '本隐私政策可能不时更新。更新后将在应用内以弹窗方式通知您，重大变更将重新征得您的同意。',
      ],
    },
    {
      title: '8. 联系我们',
      items: [
        { strong: '邮箱', text: `如有任何隐私相关问题、投诉或建议，请联系：${email}。我们将在 15 个工作日内回复您的请求。` },
      ],
    },
  ];
}

function getEnSections(email: string): Section[] {
  return [
    {
      title: '1. Information We Collect',
      items: [
        { strong: 'Account Information', text: 'When you create an account, we collect your email address, display name, and avatar (emoji, cartoon avatar, or a compressed uploaded image). No account information is collected in offline local mode.' },
        { strong: 'Habits & Check-ins', text: 'Habit titles, icons, colors, schedules, order, check-in dates, skip flags, and notes you create.' },
        { strong: 'Goals, Countdowns & Focus', text: 'Build/limit goals and event logs, countdowns and cover images, Pomodoro/Stopwatch session logs, and app preferences.' },
        { strong: 'Device Identifiers', text: 'We do NOT collect IMEI, MAC address, Android ID, GPS location, or other sensitive hardware identifiers.' },
      ],
    },
    {
      title: '2. How We Use Information',
      items: [
        { strong: 'Core Features Only', text: 'Daily habit tracking, goal and countdown management, statistics charts, optional leaderboard rankings, focus timers, and cross-device cloud sync.' },
        { strong: 'Public Leaderboard', text: 'If you sign in and appear on the leaderboard, your display name and public avatar (never your private uploaded photo) are visible to other signed-in users.' },
        { strong: 'No Ads or Profiling', text: 'We never use your personal data for advertising, behavioral profiling, automated decision-making, or commercial resale.' },
        { strong: 'No Third-Party Selling', text: 'We never sell or rent your personal information to third parties.' },
      ],
    },
    {
      title: '3. Storage & Security',
      items: [
        { strong: 'Cloud Storage', text: 'Signed-in data is stored on Supabase with Row-Level Security (RLS) so only your account can read or modify your rows, transmitted over TLS encryption.' },
        { strong: 'Web Hosting', text: 'The Web PWA is hosted on Vercel.' },
        { strong: 'Local Storage', text: 'Local data is stored in your device browser storage for 100% offline use and stays accessible only on your device.' },
      ],
    },
    {
      title: '4. Your Privacy Rights',
      items: [
        { strong: 'Access', text: 'View all your habits, check-ins, goals, countdowns, and focus history inside the app at any time.' },
        { strong: 'Edit', text: 'Update your display name, avatar, and records freely without limits.' },
        { strong: 'Data Export', text: 'Export a complete JSON backup or CSV spreadsheet anytime under Stats → Backup & Cloud Sync.' },
        { strong: 'Account Deletion', text: 'Permanently delete your account in Profile at any time. All cloud data (habits, check-ins, goals, countdowns, focus logs, settings, and leaderboard entry) is immediately and irreversibly erased.' },
        { strong: 'Withdraw Consent', text: 'You may withdraw consent anytime by deleting your account or uninstalling the app.' },
      ],
    },
    {
      title: '5. Third-Party Infrastructure',
      items: [
        { strong: 'Supabase', text: 'Authentication and encrypted cloud database (https://supabase.com/privacy).' },
        { strong: 'Vercel', text: 'Static web application hosting (https://vercel.com/legal/privacy-policy).' },
        { strong: 'Compliance', text: 'Both providers adhere to GDPR and industry security standards.' },
      ],
    },
    {
      title: '6. Children\'s Privacy',
      items: [
        'This app is not directed to children under 13. We do not knowingly collect personal information from children. Contact us immediately if you believe a child has provided personal data.',
      ],
    },
    {
      title: '7. Policy Updates',
      items: [
        'We may update this Privacy Policy periodically. Material changes will be presented inside the app for your renewed consent.',
      ],
    },
    {
      title: '8. Contact Us',
      items: [
        { strong: 'Email', text: `For privacy questions, requests, or feedback, email ${email}. We respond within 15 business days.` },
      ],
    },
  ];
}

export default function PrivacyPolicyContent() {
  const { lang, isEn } = useI18n();
  const appName = getAppName(lang);
  const email = getSupportEmail(lang);
  const sections = isEn ? getEnSections(email) : getZhSections(email);

  return (
    <div className="space-y-5 text-sm leading-relaxed" style={{ color: 'var(--text-2)' }}>
      <p>
        {isEn
          ? `${appName} ("the App") respects your privacy. This Privacy Policy explains what information we collect, how we use and store it, and the rights you have over your data.`
          : `${appName}（以下简称“本应用”）非常重视用户隐私。本隐私政策说明本应用如何收集、使用、存储和保护您的个人信息，以及您对这些信息所享有的权利。`}
      </p>
      {sections.map((s) => (
        <section key={s.title}>
          <h2 className="text-base font-bold mb-2" style={{ color: 'var(--text)' }}>{s.title}</h2>
          <ul className="list-disc pl-5 space-y-1">
            {s.items.map((it, i) =>
              typeof it === 'string' ? (
                <li key={i}>{it}</li>
              ) : (
                <li key={i}>
                  <strong style={{ color: 'var(--text)' }}>{it.strong}</strong>
                  {isEn ? ': ' : '：'}
                  {it.text}
                </li>
              ),
            )}
          </ul>
        </section>
      ))}
    </div>
  );
}
