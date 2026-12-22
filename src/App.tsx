import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { useI18n } from './i18n';
import PrivacyGate from './components/PrivacyGate';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AppProvider } from './context/AppContext';
import Layout from './components/Layout';
import WelcomePage from './pages/WelcomePage';
import AuthPage from './pages/AuthPage';
import TodayPage from './pages/TodayPage';
import HabitsPage from './pages/HabitsPage';
import HabitDetailPage from './pages/HabitDetailPage';
import StatsPage from './pages/StatsPage';
import SettingsPage from './pages/SettingsPage';
import BackupPage from './pages/BackupPage';
import PomodoroPage from './pages/PomodoroPage';
import PomodoroTimerPage from './pages/PomodoroTimerPage';
import LeaderboardPage from './pages/LeaderboardPage';
import FeedbackPage from './pages/FeedbackPage';
import PrivacyPage from './pages/PrivacyPage';
import GoalsPage from './pages/GoalsPage';
import GoalDetailPage from './pages/GoalDetailPage';
import CountdownsPage from './pages/CountdownsPage';
import CountdownDetailPage from './pages/CountdownDetailPage';
import CountdownFormPage from './pages/CountdownFormPage';
import ToastHost from './components/Toast';
import NotificationBridge from './components/NotificationBridge';
import LocalMigrationModal from './components/LocalMigrationModal';

function AppContent() {
  const { user, loading } = useAuth();
  const { t } = useI18n();

  // 等待 AuthContext 首次 getSession 完成再挂载 AppProvider，彻底消灭 uid='' 首帧抢跑污染
  if (loading) {
    return (
      <div className="min-h-dvh flex items-center justify-center" style={{ background: 'var(--bg)' }}>
        <div className="flex flex-col items-center gap-3">
          <div
            className="w-12 h-12 rounded-2xl flex items-center justify-center animate-pulse"
            style={{ background: 'var(--accent-soft)', color: 'var(--accent)', border: '1px solid var(--accent-border)' }}
          >
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <path d="m8.5 12.2 2.4 2.4 4.8-5.2" />
            </svg>
          </div>
          <p className="text-xs font-medium" style={{ color: 'var(--muted)' }}>{t('common.loading')}</p>
        </div>
      </div>
    );
  }

  const userId = user?.id || '';

  return (
    <AppProvider key={userId} uid={userId}>
      <NotificationBridge />
      <Routes>
        <Route path="/" element={<WelcomePage />} />
        <Route path="/auth" element={<AuthPage />} />
        <Route element={<Layout />}>
          <Route path="checkin" element={<TodayPage />} />
          <Route path="goals" element={<GoalsPage />} />
          <Route path="goals/:id" element={<GoalDetailPage />} />
          <Route path="countdowns" element={<CountdownsPage />} />
          <Route path="countdowns/new" element={<CountdownFormPage />} />
          <Route path="countdowns/:id/edit" element={<CountdownFormPage />} />
          <Route path="countdowns/:id" element={<CountdownDetailPage />} />
          <Route path="pomodoro" element={<PomodoroPage />} />
          <Route path="habits" element={<HabitsPage />} />
          <Route path="habits/:id" element={<HabitDetailPage />} />
          <Route path="stats" element={<StatsPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="backup" element={<BackupPage />} />
          <Route path="leaderboard" element={<LeaderboardPage />} />
          <Route path="feedback" element={<FeedbackPage />} />
        </Route>
        <Route path="pomodoro-timer" element={<PomodoroTimerPage />} />
        <Route path="privacy" element={<PrivacyPage />} />
      </Routes>
      <LocalMigrationModal />
      <ToastHost />
    </AppProvider>
  );
}

export default function App() {
  return (
    <PrivacyGate>
      <AuthProvider>
        <BrowserRouter>
          <AppContent />
        </BrowserRouter>
      </AuthProvider>
    </PrivacyGate>
  );
}
