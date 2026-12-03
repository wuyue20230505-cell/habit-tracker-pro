import { afterEach, describe, expect, it } from 'vitest';
import { zh, type TranslationKey } from '../../i18n/zh';
import { en } from '../../i18n/en';
import {
  getCurrentLanguage,
  resolveQueryLanguage,
  setCurrentLanguage,
  subscribeLanguage,
  translate,
} from '../../i18n';
import {
  getAppName,
  isStandalonePrivacyPath,
  resolveDefaultLanguage,
  resolveWeekStartsOn,
} from '../../config/app';
import {
  EN_EXCLUDED_AUDIO_FILES,
  getBuiltinAudioSrc,
  getBuiltinTracksForEdition,
  getDefaultBreakSoundscape,
  getPickerTracksForEdition,
} from '../audio';
import {
  formatDate,
  formatMonthDay,
  formatYearMonth,
  getCalendarWeekdayLabels,
  getMonthName,
  getWeekdayName,
} from '../date';
import { countWorkdaysBetween } from '../holidays';
import {
  GOAL_CATEGORY_KEYS,
  formatGoalRange,
  getCategoryColor,
  getGoalCategoryLabel,
  getRandomQuote,
  goalEventActionLabel,
  goalModeLabel,
  goalUnit,
  normalizeGoalCategory,
  toLegacyGoalCategory,
} from '../goals';
import { formatFrequencyLabel, getTimeOfDayOptions, isHabitScheduledOnDate } from '../habitSchedule';
import { calcDays, formatRepeat, getWeekdayName as getCountdownWeekday } from '../countdown';
import { buildYearHeatmapData } from '../heatmap';
import { buildCountdownNotifications, buildGoalNotifications } from '../notifications';
import { friendlyCloudError } from '../friendlyError';
import { classifyCloudError } from '../cloudSync';
import { getColorThemeDisplay, COLOR_THEMES } from '../theme';
import { buildExportState, normalizeAppState, parseBackup, serializeBackup } from '../migration';
import type { AppState, CanonicalGoalCategory, Goal, Habit, LegacyGoalCategory } from '../../types';

const CJK_OR_FULLWIDTH_RE = /[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/;

function extractPlaceholders(str: string): string[] {
  const matches = str.match(/\{[a-zA-Z0-9_]+\}/g) || [];
  return [...new Set(matches)].sort();
}

describe('Phase 3: i18n dictionary integrity & runtime engine', () => {
  afterEach(() => {
    setCurrentLanguage('zh-CN');
  });

  it('keeps zh and en dictionary keys 100% aligned with non-empty strings', () => {
    const zhKeys = Object.keys(zh).sort();
    const enKeys = Object.keys(en).sort();
    expect(enKeys).toEqual(zhKeys);
    expect(zhKeys.length).toBeGreaterThan(300);

    for (const k of zhKeys as TranslationKey[]) {
      expect(zh[k].trim().length, `zh[${k}] should be non-empty`).toBeGreaterThan(0);
      expect(en[k].trim().length, `en[${k}] should be non-empty`).toBeGreaterThan(0);
    }
  });

  it('contains zero CJK or full-width Chinese punctuation characters in en dictionary', () => {
    const offending: string[] = [];
    for (const [k, v] of Object.entries(en)) {
      if (CJK_OR_FULLWIDTH_RE.test(v)) {
        offending.push(`${k}: ${v}`);
      }
    }
    expect(offending).toEqual([]);
  });

  it('matches all {placeholder} tokens between zh and en for every key', () => {
    const mismatches: string[] = [];
    for (const k of Object.keys(zh) as TranslationKey[]) {
      const zp = extractPlaceholders(zh[k]);
      const ep = extractPlaceholders(en[k]);
      if (zp.join(',') !== ep.join(',')) {
        mismatches.push(`${k}: zh=${zp.join(',')} vs en=${ep.join(',')}`);
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('interpolates parameters and notifies subscribers on language change', () => {
    let calls = 0;
    const unsub = subscribeLanguage(() => {
      calls += 1;
    });

    setCurrentLanguage('en');
    expect(getCurrentLanguage()).toBe('en');
    expect(calls).toBe(1);
    expect(translate('goals.activeCount', { count: 4 })).toBe('4 active');
    expect(translate('goals.activeCount', { count: 4 }, 'zh-CN')).toBe('4 个进行中');

    // setting same language does not emit duplicate event
    setCurrentLanguage('en');
    expect(calls).toBe(1);

    unsub();
    setCurrentLanguage('zh-CN');
    expect(calls).toBe(1);
  });
});

describe('Phase 3: GoalCategory migration & WeApp round-trip compatibility', () => {
  const legacyPairs: [LegacyGoalCategory, CanonicalGoalCategory][] = [
    ['学习', 'study'],
    ['健康', 'health'],
    ['财务', 'finance'],
    ['生活', 'life'],
    ['烟酒', 'smoking'],
    ['饮食', 'diet'],
    ['熬夜', 'sleep'],
    ['手机', 'phone'],
    ['消费', 'spending'],
    ['戒除', 'quit'],
    ['其他', 'other'],
  ];

  it('maps every legacy Chinese category to its canonical English key and round-trips back', () => {
    expect(GOAL_CATEGORY_KEYS).toHaveLength(11);
    for (const [legacy, canonical] of legacyPairs) {
      expect(normalizeGoalCategory(legacy)).toBe(canonical);
      expect(normalizeGoalCategory(canonical)).toBe(canonical);
      expect(toLegacyGoalCategory(canonical)).toBe(legacy);
      expect(toLegacyGoalCategory(legacy)).toBe(legacy);

      // Colors and localized labels work for both legacy and canonical values
      expect(getCategoryColor(legacy)).toMatch(/^#[0-9a-f]{6}$/i);
      expect(getCategoryColor(canonical)).toBe(getCategoryColor(legacy));
      expect(getGoalCategoryLabel(legacy, 'en')).not.toMatch(CJK_OR_FULLWIDTH_RE);
      expect(getGoalCategoryLabel(canonical, 'en')).toBe(getGoalCategoryLabel(legacy, 'en'));
      expect(getGoalCategoryLabel(canonical, 'zh-CN')).toBe(legacy);
    }

    // Edge cases: empty / unknown / non-string fall back safely to 'other'
    expect(normalizeGoalCategory('')).toBe('other');
    expect(normalizeGoalCategory('   ')).toBe('other');
    expect(normalizeGoalCategory('未知分类')).toBe('other');
    expect(normalizeGoalCategory(undefined)).toBe('other');
  });

  it('normalizes legacy Chinese categories on import and exports WeApp-compatible Chinese categories', () => {
    const weappBackupJson = JSON.stringify({
      version: 2,
      source: 'weapp',
      state: {
        habits: [],
        checkins: [],
        goals: [
          {
            id: 'g1',
            name: 'Read 12 books',
            emoji: '📚',
            category: '学习',
            targetValue: 12,
            currentValue: 3,
            unit: '本',
            startDate: '2026-01-01',
            status: 'active',
            createdAt: '2026-01-01T00:00:00.000Z',
          },
          {
            id: 'g2',
            name: 'No late nights',
            emoji: '🌙',
            mode: 'quit-quota',
            category: '熬夜',
            targetValue: 0,
            currentValue: 0,
            unit: '次',
            startDate: '2026-01-01',
            endDate: '2026-01-31',
            status: 'active',
            createdAt: '2026-01-01T00:00:00.000Z',
          },
        ],
        countdowns: [],
      },
    });

    const parsed = parseBackup(weappBackupJson);
    expect(parsed.source).toBe('weapp');
    expect(parsed.state.goals[0].category).toBe('study');
    expect(parsed.state.goals[1].category).toBe('sleep');

    // Exporting back writes legacy Chinese categories for WeApp parity
    const exported = buildExportState(parsed.state);
    expect(exported.goals[0].category).toBe('学习');
    expect(exported.goals[1].category).toBe('熬夜');

    // Full serialize -> parse round-trip restores canonical English keys cleanly
    const reParsed = parseBackup(serializeBackup(parsed.state));
    expect(reParsed.state.goals[0].category).toBe('study');
    expect(reParsed.state.goals[1].category).toBe('sleep');

    // normalizeAppState also migrates raw legacy goals in localStorage
    const normalized = normalizeAppState({
      goals: [{ ...parsed.state.goals[0], category: '财务' }],
    });
    expect(normalized.goals[0].category).toBe('finance');
  });
});

describe('Phase 3: Edition-based audio filtering (CN=15, EN=7 nature-only)', () => {
  const EXPECTED_EN_NATURE_SRCS = [
    '/ocean.mp3',
    '/rain.mp3',
    '/rain2.mp3',
    '/weapp-music/bird.mp3',
    '/weapp-music/fire.mp3',
    '/weapp-music/ocean.mp3',
    '/weapp-music/rain.mp3',
  ];

  const EXPECTED_EN_EXCLUDED = [
    'canon.mp3',
    'fate.mp3',
    'fivehundred.mp3',
    'hometown.mp3',
    'mariage.mp3',
    'pipa.mp3',
    'weapp-music/peaceful.mp3',
    'weapp-music/symphony.mp3',
  ];

  it('exposes all 15 tracks for CN and exactly 7 real nature MP3s for EN', () => {
    const cnTracks = getBuiltinTracksForEdition('cn');
    const enTracks = getBuiltinTracksForEdition('en');

    expect(cnTracks).toHaveLength(15);
    expect(enTracks).toHaveLength(7);
    expect(enTracks.every((tr) => tr.category === 'nature')).toBe(true);
    expect(enTracks.map((tr) => tr.src).sort()).toEqual(EXPECTED_EN_NATURE_SRCS);
    expect([...EN_EXCLUDED_AUDIO_FILES].sort()).toEqual(EXPECTED_EN_EXCLUDED);

    // Zero overlap between EN tracks and excluded list; union equals full CN list
    const enSet = new Set(enTracks.map((tr) => tr.src.replace(/^\//, '')));
    for (const ex of EN_EXCLUDED_AUDIO_FILES) {
      expect(enSet.has(ex)).toBe(false);
    }
    expect(enTracks.length + EN_EXCLUDED_AUDIO_FILES.length).toBe(cnTracks.length);
  });

  it('guards picker tracks, break soundscape, and src resolution by edition', () => {
    expect(getPickerTracksForEdition('cn')).toHaveLength(14); // mariage is break-only
    expect(getPickerTracksForEdition('en')).toHaveLength(7);

    expect(getDefaultBreakSoundscape('cn')).toBe('mariage');
    expect(getDefaultBreakSoundscape('en')).toBe('weapp-bird');

    expect(getBuiltinAudioSrc('mariage', 'cn')).toBe('/mariage.mp3');
    expect(getBuiltinAudioSrc('mariage', 'en')).toBeUndefined();
    expect(getBuiltinAudioSrc('canon', 'en')).toBeUndefined();
    expect(getBuiltinAudioSrc('weapp-peaceful', 'en')).toBeUndefined();
    expect(getBuiltinAudioSrc('weapp-symphony', 'en')).toBeUndefined();
    expect(getBuiltinAudioSrc('weapp-bird', 'en')).toBe('/weapp-music/bird.mp3');
  });
});

describe('Phase 3: Regionalization, brand defaults, and English zero-CJK formatting', () => {
  it('resolves default language, brand name, and weekStartsOn accurately', () => {
    expect(getAppName('zh-CN')).toBe('打卡番茄钟');
    expect(getAppName('en')).toBe('PaperHabit');

    expect(resolveWeekStartsOn(undefined, 'en')).toBe('sunday');
    expect(resolveWeekStartsOn(undefined, 'zh-CN')).toBe('monday');
    expect(resolveWeekStartsOn('monday', 'en')).toBe('monday');
    expect(resolveWeekStartsOn('sunday', 'zh-CN')).toBe('sunday');

    expect(resolveDefaultLanguage({ envDefaultLang: 'en', envEdition: 'cn' })).toBe('en');
    expect(resolveDefaultLanguage({ envDefaultLang: 'zh-CN', envEdition: 'en' })).toBe('zh-CN');
    expect(resolveDefaultLanguage({ envDefaultLang: '', envEdition: 'en' })).toBe('en');
    expect(resolveDefaultLanguage({ envDefaultLang: '', envEdition: 'cn' })).toBe('zh-CN');
    expect(resolveDefaultLanguage({ envDefaultLang: '', envEdition: '', isBrowser: true, browserLang: 'en-US' })).toBe('en');
    expect(resolveDefaultLanguage({ envDefaultLang: '', envEdition: '', isBrowser: true, browserLang: 'zh-Hans-CN' })).toBe('zh-CN');
    expect(resolveDefaultLanguage({ envDefaultLang: '', envEdition: '', isBrowser: false })).toBe('zh-CN');
  });

  it('respects weekend-only workday counting without Chinese statutory holidays or makeup workdays', () => {
    // 2026-02-14 (Sat) is a Chinese makeup workday; 2026-02-15..2026-02-23 is Chinese Spring Festival
    expect(countWorkdaysBetween('2026-02-14', '2026-02-20', { includeHolidays: false })).toBe(5); // Mon-Fri only
    expect(countWorkdaysBetween('2026-02-14', '2026-02-20', { includeHolidays: true })).toBe(1); // Only Sat 02-14 makeup day

    const weekendOnlyHabit: Habit = {
      id: 'h-en',
      name: 'Deep Work',
      emoji: '💻',
      color: '#6366f1',
      frequency: { type: 'daily' },
      excludeWeekends: true,
      excludeHolidays: false,
      archived: false,
      createdAt: '2026-01-01T00:00:00.000Z',
    };
    // Saturday 2026-02-14 is skipped even though China made it a makeup workday
    expect(isHabitScheduledOnDate(weekendOnlyHabit, '2026-02-14')).toBe(false);
    // Monday 2026-02-16 is scheduled even though it is Chinese Spring Festival
    expect(isHabitScheduledOnDate(weekendOnlyHabit, '2026-02-16')).toBe(true);
  });

  it('produces zero CJK characters across all English localized formatters and builders', () => {
    const sampleGoal: Goal = {
      id: 'g-en',
      name: 'Finish 10 books',
      emoji: '📚',
      mode: 'build',
      category: 'study',
      targetValue: 10,
      currentValue: 4,
      unit: '',
      startDate: '2026-01-01',
      endDate: '2026-05-02',
      remindEnabled: true,
      status: 'active',
      createdAt: '2026-01-01T00:00:00.000Z',
    };
    const quitGoal: Goal = {
      ...sampleGoal,
      id: 'g-quit',
      name: 'No Soda',
      mode: 'quit-quota',
      category: 'diet',
      targetValue: 2,
      events: [],
    };
    const state: AppState = {
      version: 2,
      settings: { language: 'en', weekStartsOn: 'sunday' },
      habits: [
        {
          id: 'h1',
          name: 'Morning Run',
          emoji: '🏃',
          color: '#10b981',
          frequency: { type: 'weekdays', days: [1, 3, 5] },
          archived: false,
          createdAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      checkins: [{ id: 'c1', habitId: 'h1', date: '2026-05-01', updatedAt: '2026-05-01T08:00:00.000Z' }],
      activePomodoro: null,
      pomodoroRecords: [],
      goals: [sampleGoal, quitGoal],
      countdowns: [
        {
          id: 'cd1',
          name: 'Marathon',
          targetDate: '2026-05-10',
          color: '#6366f1',
          repeat: 'none',
          calendarType: 'solar',
          remindEnabled: true,
          createdAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      deletedHabitIds: [],
      deletedCheckinIds: [],
    };

    const outputs: string[] = [
      formatDate('2026-05-01', 'en'),
      formatYearMonth(2026, 5, 'en'),
      formatMonthDay(5, 1, 'en'),
      ...getCalendarWeekdayLabels('sunday', 'en'),
      ...getCalendarWeekdayLabels('monday', 'en'),
      getWeekdayName(0, 'en'),
      getMonthName(0, 'en'),
      getCountdownWeekday('2026-05-01', 'en'),
      formatFrequencyLabel({ frequency: { type: 'daily' } }, 'en'),
      formatFrequencyLabel({ frequency: { type: 'weekly', count: 4 } }, 'en'),
      formatFrequencyLabel({ frequency: { type: 'monthly', count: 12 } }, 'en'),
      formatFrequencyLabel({ frequency: { type: 'weekdays', days: [1, 2, 3, 4, 5] } }, 'en'),
      formatFrequencyLabel({ frequency: { type: 'weekdays', days: [0, 6] } }, 'en'),
      formatFrequencyLabel({ frequency: { type: 'weekdays', days: [1, 3, 5] } }, 'en'),
      ...getTimeOfDayOptions('en').flatMap((o) => [o.label, o.hint]),
      calcDays('2026-05-01', 'none', undefined, 'solar', '2026-05-01', 'en').label,
      calcDays('2026-05-10', 'none', { weekends: true }, 'solar', '2026-05-01', 'en').label,
      calcDays('2026-04-20', 'none', undefined, 'solar', '2026-05-01', 'en').label,
      formatRepeat('none', 'en'),
      formatRepeat('weekly', 'en'),
      formatRepeat('monthly', 'en'),
      formatRepeat('yearly', 'en'),
      goalUnit(sampleGoal, 'en'),
      goalUnit(quitGoal, 'en'),
      goalModeLabel(sampleGoal, 'en'),
      goalModeLabel(quitGoal, 'en'),
      goalEventActionLabel(quitGoal, 'en'),
      formatGoalRange({ ...sampleGoal, endDate: undefined }, 'en'),
      getRandomQuote('en'),
      ...buildYearHeatmapData(state.habits[0], state.checkins, '2026-05-01', 'sunday', 'en').monthLabels.map((m) => m.label),
      friendlyCloudError('Failed to fetch', 'en'),
      friendlyCloudError('Invalid login credentials', 'en'),
      ...COLOR_THEMES.flatMap((th) => {
        const d = getColorThemeDisplay(th.id, 'en');
        return [d.name, d.desc];
      }),
    ];

    let idSeq = 1;
    const goalNotes = buildGoalNotifications(state, () => idSeq++, '2026-05-01', Date.parse('2026-05-01T08:00:00Z'), 'en');
    const cdNotes = buildCountdownNotifications(state, () => idSeq++, '2026-05-01', Date.parse('2026-05-01T08:00:00Z'), 'en');
    expect(goalNotes.length).toBeGreaterThan(0);
    expect(cdNotes.length).toBeGreaterThan(0);
    outputs.push(...goalNotes.map((n) => n.body), ...cdNotes.map((n) => n.body));

    // Also test classifyCloudError under active 'en' language
    setCurrentLanguage('en');
    outputs.push(classifyCloudError(new Error('Failed to fetch')).message);
    outputs.push(classifyCloudError({ status: 431, message: 'Header too large' }).message);
    setCurrentLanguage('zh-CN');

    const bad = outputs.filter((s) => CJK_OR_FULLWIDTH_RE.test(s));
    expect(bad).toEqual([]);
  });

  it('handles English singular/plural grammar, query language deep-links, standalone /privacy path, and dynamic brand interpolation', () => {
    expect(calcDays('2026-05-02', 'none', undefined, 'solar', '2026-05-01', 'en').label).toBe('In 1 day');
    expect(calcDays('2026-05-03', 'none', undefined, 'solar', '2026-05-01', 'en').label).toBe('In 2 days');
    expect(calcDays('2026-04-30', 'none', undefined, 'solar', '2026-05-01', 'en').label).toBe('1 day ago');
    expect(calcDays('2026-04-29', 'none', undefined, 'solar', '2026-05-01', 'en').label).toBe('2 days ago');
    // 2026-05-01 (Fri) -> 2026-05-04 (Mon): 1 workday (Mon)
    expect(calcDays('2026-05-04', 'none', { weekends: true }, 'solar', '2026-05-01', 'en').label).toBe('In 1 workday');
    expect(calcDays('2026-05-05', 'none', { weekends: true }, 'solar', '2026-05-01', 'en').label).toBe('In 2 workdays');

    expect(formatFrequencyLabel({ frequency: { type: 'weekly', count: 1 } }, 'en')).toBe('1 day / week');
    expect(formatFrequencyLabel({ frequency: { type: 'weekly', count: 3 } }, 'en')).toBe('3 days / week');
    expect(formatFrequencyLabel({ frequency: { type: 'monthly', count: 1 } }, 'en')).toBe('1 day / month');
    expect(formatFrequencyLabel({ frequency: { type: 'monthly', count: 10 } }, 'en')).toBe('10 days / month');

    expect(resolveQueryLanguage('?lang=en')).toBe('en');
    expect(resolveQueryLanguage('?foo=1&lang=en-US')).toBe('en');
    expect(resolveQueryLanguage('?lang=zh')).toBe('zh-CN');
    expect(resolveQueryLanguage('?lang=zh-CN')).toBe('zh-CN');
    expect(resolveQueryLanguage('?foo=bar')).toBeNull();
    expect(resolveQueryLanguage('')).toBeNull();

    expect(isStandalonePrivacyPath('/privacy')).toBe(true);
    expect(isStandalonePrivacyPath('/privacy/')).toBe(true);
    expect(isStandalonePrivacyPath('/checkin')).toBe(false);
    expect(isStandalonePrivacyPath('/')).toBe(false);

    // Brand name is dynamically interpolated rather than hardcoded in translations
    expect(translate('profile.deletedDone', { appName: 'CustomBrand' }, 'en')).toContain('CustomBrand');
    expect(translate('profile.deletedDone', { appName: 'CustomBrand' }, 'en')).not.toContain('PaperHabit');
    expect(translate('backup.shareTitleJson', { appName: 'CustomBrand' }, 'en')).toBe('CustomBrand Backup');
    expect(translate('backup.shareTitleCsv', { appName: 'CustomBrand' }, 'en')).toBe('CustomBrand Export CSV');
  });
});
