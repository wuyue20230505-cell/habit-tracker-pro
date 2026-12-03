import type { CapacitorConfig } from '@capacitor/cli';

const isEn = (process.env.VITE_EDITION || '').trim().toLowerCase() === 'en';
const customAppName = (process.env.VITE_APP_NAME || '').trim();

const config: CapacitorConfig = {
  appId: isEn ? 'com.paperhabit.app' : 'com.habitracker.app',
  appName: customAppName || (isEn ? 'PaperHabit' : '打卡番茄钟'),
  webDir: 'dist',
  plugins: {
    LocalNotifications: {
      smallIcon: 'ic_stat_reminder',
      iconColor: '#6366f1',
    },
  },
};

export default config;
