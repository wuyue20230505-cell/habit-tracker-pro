import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '../../context/AuthContext';
import { AppProvider } from '../../context/AppContext';
import { setCurrentLanguage } from '../../i18n';
import Layout from '../../components/Layout';
import WelcomePage from '../../pages/WelcomePage';
import AuthPage from '../../pages/AuthPage';
import TodayPage from '../../pages/TodayPage';
import HabitsPage from '../../pages/HabitsPage';
import HabitDetailPage from '../../pages/HabitDetailPage';
import GoalsPage from '../../pages/GoalsPage';
import GoalDetailPage from '../../pages/GoalDetailPage';
import CountdownsPage from '../../pages/CountdownsPage';
import CountdownDetailPage from '../../pages/CountdownDetailPage';
import CountdownFormPage from '../../pages/CountdownFormPage';
import StatsPage from '../../pages/StatsPage';
import LeaderboardPage from '../../pages/LeaderboardPage';
import PomodoroPage from '../../pages/PomodoroPage';
import PomodoroTimerPage from '../../pages/PomodoroTimerPage';
import SettingsPage from '../../pages/SettingsPage';
import BackupPage from '../../pages/BackupPage';
import FeedbackPage from '../../pages/FeedbackPage';
import PrivacyPage from '../../pages/PrivacyPage';
import PrivacyGate from '../../components/PrivacyGate';
import PrivacyConsentModal from '../../components/PrivacyConsentModal';
import ShareModal from '../../components/ShareModal';
import DownloadModal from '../../components/DownloadModal';
import MusicPicker from '../../components/MusicPicker';
import HabitForm from '../../components/HabitForm';
import GoalForm from '../../components/GoalForm';
import DatePicker from '../../components/DatePicker';
import MonthDayPicker from '../../components/MonthDayPicker';
import ConfirmDialog from '../../components/ConfirmDialog';
import GoalCompleteModal from '../../components/GoalCompleteModal';
import ProfileModal from '../../components/ProfileModal';
import type { AppState } from '../../types';

const CJK_OR_FULLWIDTH_RE = /[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/g;

/** Strip ONLY explicit language-switcher labels ("简体中文" / "中文") before asserting zero CJK leakage */
function stripLanguageToggleText(html: string): string {
  return html
    .replace(/>简体中文</g, '><')
    .replace(/>中文</g, '><');
}

function findCjkMatches(html: string): string[] {
  const cleaned = stripLanguageToggleText(html);
  const matches = cleaned.match(CJK_OR_FULLWIDTH_RE);
  return matches ? [...new Set(matches)] : [];
}

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return [...store.keys()][index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

const SAMPLE_MIGRATED_STATE: AppState = {
  version: 1,
  settings: {
    language: 'en',
    theme: 'light',
    colorTheme: 'cream',
    todayGroupByTime: true,
    keepScreenOn: true,
  },
  habits: [
    {
      id: 'h-daily',
      name: 'Morning Run',
      emoji: '🏃',
      color: '#10b981',
      frequency: { type: 'daily' },
      timeOfDay: 'morning',
      excludeHolidays: true,
      excludeWeekends: true,
      dailyGoal: 2,
      unit: 'km',
      amountPerCheckin: 3,
      usePomodoro: true,
      pomodoroMinutes: 25,
      reminder: { enabled: true, time: '08:00' },
      archived: false,
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'h-mwf',
      name: 'Read Book',
      emoji: '📚',
      color: '#6366f1',
      frequency: { type: 'weekdays', days: [1, 3, 5] },
      targetWeekdays: [1, 3, 5],
      timeOfDay: 'evening',
      archived: false,
      createdAt: '2026-01-01T00:00:00.000Z',
    },
  ],
  checkins: [
    {
      id: 'c-1',
      habitId: 'h-daily',
      date: '2026-05-01',
      note: 'Felt great!',
      updatedAt: '2026-05-01T08:00:00.000Z',
    },
    {
      id: 'c-2',
      habitId: 'h-mwf',
      date: '2026-05-01',
      skipped: true,
      note: 'Traveling',
      updatedAt: '2026-05-01T09:00:00.000Z',
    },
  ],
  activePomodoro: {
    habitId: 'h-daily',
    habitName: 'Morning Run',
    habitEmoji: '🏃',
    workMinutes: 25,
    breakMinutes: 5,
    startedAt: Date.now() - 60_000,
    totalCycles: 0,
    isBreak: false,
    phaseStartedAt: Date.now() - 60_000,
    mode: 'pomodoro',
    date: '2026-05-01',
  },
  pomodoroRecords: [
    { id: 'p-1', date: '2026-05-01', minutes: 25, habitId: 'h-daily', mode: 'pomodoro' },
  ],
  goals: [
    {
      id: 'g-build',
      name: 'Read 12 Books',
      emoji: '📚',
      category: '学习', // Legacy Chinese category from old backup
      targetValue: 12,
      currentValue: 4,
      unit: 'books',
      startDate: '2026-01-01',
      endDate: '2026-12-31',
      status: 'active',
      mode: 'build',
      remindEnabled: true,
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'g-quota',
      name: 'No Late Snacks',
      emoji: '🚫',
      category: '饮食', // Legacy Chinese category from old backup
      targetValue: 0,
      currentValue: 0,
      unit: '次',
      startDate: '2026-01-01',
      endDate: '2026-12-31',
      status: 'active',
      mode: 'quit-quota',
      events: [],
      createdAt: '2026-01-01T00:00:00.000Z',
    },
  ],
  countdowns: [
    {
      id: 'cd-lunar',
      name: 'Family Reunion',
      color: '#FF8C5A',
      targetDate: '2026-02-17',
      calendarType: 'lunar', // Legacy Chinese lunar countdown
      repeat: 'yearly',
      skipHolidays: true,
      skipWeekends: true,
      pinned: true,
      remindEnabled: true,
      note: 'Dinner together',
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'cd-solar',
      name: 'Launch Day',
      color: '#5B8BD0',
      targetDate: '2026-12-31',
      calendarType: 'solar',
      repeat: 'none',
      skipWeekends: true,
      createdAt: '2026-01-01T00:00:00.000Z',
    },
  ],
  deletedHabitIds: [],
  deletedCheckinIds: [],
  deletedGoalIds: [],
  deletedCountdownIds: [],
};

function renderRoute(initialEntry: string): string {
  return renderToStaticMarkup(
    <AuthProvider>
      <MemoryRouter initialEntries={[initialEntry]}>
        <AppProvider uid="">
          <Routes>
            <Route path="/" element={<WelcomePage />} />
            <Route path="/auth" element={<AuthPage />} />
            <Route element={<Layout />}>
              <Route path="checkin" element={<TodayPage />} />
              <Route path="habits" element={<HabitsPage />} />
              <Route path="habits/:id" element={<HabitDetailPage />} />
              <Route path="goals" element={<GoalsPage />} />
              <Route path="goals/:id" element={<GoalDetailPage />} />
              <Route path="countdowns" element={<CountdownsPage />} />
              <Route path="countdowns/new" element={<CountdownFormPage />} />
              <Route path="countdowns/:id/edit" element={<CountdownFormPage />} />
              <Route path="countdowns/:id" element={<CountdownDetailPage />} />
              <Route path="stats" element={<StatsPage />} />
              <Route path="leaderboard" element={<LeaderboardPage />} />
              <Route path="pomodoro" element={<PomodoroPage />} />
              <Route path="settings" element={<SettingsPage />} />
              <Route path="backup" element={<BackupPage />} />
              <Route path="feedback" element={<FeedbackPage />} />
            </Route>
            <Route path="pomodoro-timer" element={<PomodoroTimerPage />} />
            <Route path="privacy" element={<PrivacyPage />} />
          </Routes>
        </AppProvider>
      </MemoryRouter>
    </AuthProvider>,
  );
}

describe('Phase 3: Full-route & modal React render verification in English mode', () => {
  const originalLocalStorage = globalThis.localStorage;
  const originalWindow = globalThis.window;

  beforeEach(() => {
    const mem = createMemoryStorage();
    mem.setItem('habit-lang-pref', 'en');
    mem.setItem('habit-local', JSON.stringify(SAMPLE_MIGRATED_STATE));
    Object.defineProperty(globalThis, 'localStorage', {
      value: mem,
      configurable: true,
      writable: true,
    });
    setCurrentLanguage('en');
  });

  afterEach(() => {
    setCurrentLanguage('zh-CN');
    Object.defineProperty(globalThis, 'localStorage', {
      value: originalLocalStorage,
      configurable: true,
      writable: true,
    });
    if (originalWindow === undefined) {
      delete (globalThis as Record<string, unknown>).window;
    } else {
      Object.defineProperty(globalThis, 'window', {
        value: originalWindow,
        configurable: true,
        writable: true,
      });
    }
  });

  const allRoutes = [
    '/',
    '/auth',
    '/checkin',
    '/habits',
    '/habits/h-daily',
    '/goals',
    '/goals/g-build',
    '/goals/g-quota',
    '/countdowns',
    '/countdowns/new',
    '/countdowns/cd-lunar',
    '/countdowns/cd-lunar/edit',
    '/countdowns/cd-solar',
    '/stats',
    '/leaderboard',
    '/pomodoro',
    '/pomodoro-timer',
    '/settings',
    '/backup',
    '/feedback',
    '/privacy',
  ];

  it('renders every single route in English mode with zero crashes and zero leftover CJK/fullwidth characters', () => {
    for (const route of allRoutes) {
      const html = renderRoute(route);
      expect(html.length, `Route ${route} should render non-empty HTML`).toBeGreaterThan(50);
      const leaked = findCjkMatches(html);
      expect(leaked, `Route ${route} leaked CJK/fullwidth chars: ${leaked.join(', ')}`).toEqual([]);
    }
  });

  it('renders migrated Chinese GoalCategory and Lunar countdown cleanly in English UI without WeChat/Pgyer text', () => {
    const goalsHtml = renderRoute('/goals');
    expect(goalsHtml).toContain('Study');
    expect(goalsHtml).toContain('Diet');
    expect(goalsHtml).not.toContain('学习');
    expect(goalsHtml).not.toContain('饮食');

    const lunarEditHtml = renderRoute('/countdowns/cd-lunar/edit');
    expect(lunarEditHtml).toContain('Uses Chinese Lunar calendar');
    expect(lunarEditHtml).not.toContain('农历');

    const backupHtml = renderRoute('/backup');
    expect(backupHtml).not.toContain('WeChat');
    expect(backupHtml).not.toContain('微信');
    expect(backupHtml).not.toContain('pgyer');
  });

  it('renders all key modals & pickers in English mode with zero CJK/fullwidth characters and zero Pgyer links', () => {
    const modalsHtml = renderToStaticMarkup(
      <AuthProvider>
        <MemoryRouter initialEntries={['/checkin']}>
          <AppProvider uid="">
            <PrivacyConsentModal onAgree={() => {}} onDisagree={() => {}} />
            <ShareModal open onClose={() => {}} />
            <DownloadModal open onClose={() => {}} />
            <MusicPicker />
            <HabitForm open habit={SAMPLE_MIGRATED_STATE.habits[0]} onSave={() => {}} onClose={() => {}} />
            <GoalForm open initial={SAMPLE_MIGRATED_STATE.goals[0]} onSubmit={() => {}} onClose={() => {}} />
            <DatePicker open value="2026-05-01" onClose={() => {}} onConfirm={() => {}} />
            <MonthDayPicker open kind="yearly" calendar="solar" month={5} day={1} preview="2026-05-01" onClose={() => {}} onSelect={() => {}} />
            <ConfirmDialog open title="Delete?" message="Are you sure?" onConfirm={() => {}} onCancel={() => {}} />
            <GoalCompleteModal open goal={SAMPLE_MIGRATED_STATE.goals[0]} onClose={() => {}} />
            <ProfileModal user={null} onClose={() => {}} />
          </AppProvider>
        </MemoryRouter>
      </AuthProvider>,
    );

    expect(modalsHtml.length).toBeGreaterThan(500);
    expect(modalsHtml).not.toContain('pgyer.com');
    expect(modalsHtml).not.toContain('＋'); // fullwidth plus fixed to ASCII +
    const leaked = findCjkMatches(modalsHtml);
    expect(leaked, `Modals leaked CJK/fullwidth chars: ${leaked.join(', ')}`).toEqual([]);
  });

  it('renders full readable Privacy Policy directly through PrivacyGate on /privacy without prior consent', () => {
    Object.defineProperty(globalThis, 'window', {
      value: { location: { pathname: '/privacy', search: '?lang=en', origin: 'https://paperhabit.vercel.app' } },
      configurable: true,
      writable: true,
    });

    const html = renderToStaticMarkup(
      <PrivacyGate>
        <div>APP_BODY_SHOULD_NOT_MOUNT</div>
      </PrivacyGate>,
    );

    expect(html).toContain('Privacy Policy');
    expect(html).toContain('1. Information We Collect');
    expect(html).toContain('Agree &amp; Continue');
    expect(html).not.toContain('APP_BODY_SHOULD_NOT_MOUNT');
    expect(findCjkMatches(html)).toEqual([]);

    // Meanwhile root "/" still blocks until consent is checked/agreed
    Object.defineProperty(globalThis, 'window', {
      value: { location: { pathname: '/', search: '', origin: 'https://paperhabit.vercel.app' } },
      configurable: true,
      writable: true,
    });
    const rootHtml = renderToStaticMarkup(
      <PrivacyGate>
        <div>APP_BODY_SHOULD_NOT_MOUNT</div>
      </PrivacyGate>,
    );
    expect(rootHtml).not.toContain('APP_BODY_SHOULD_NOT_MOUNT');
    expect(rootHtml).not.toContain('1. Information We Collect');
  });
});
