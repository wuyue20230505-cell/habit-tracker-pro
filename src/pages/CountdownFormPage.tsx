// 倒数日新建/编辑页
// 重复类型决定日期输入：每年=月+日, 每月=日, 每周=星期, 不重复=完整日期

import { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { resolveWeekStartsOn } from '../config/app';
import { useI18n } from '../i18n';
import { showToast } from '../utils/toast';
import {
  getExactAlarmSetting,
  isNativeApp,
  openExactAlarmSettings,
  requestNotificationPermission,
} from '../utils/notifications';
import {
  CARD_COLORS,
  BORDER_COLORS,
  calcDays,
  nextLunarMonthlyDate,
  nextLunarYearlyDate,
  nextMonthlyDate,
  nextWeeklyDate,
  nextYearlyDate,
} from '../utils/countdown';
import { formatMonthDay, getWeekdayOrder, today as todayLocal } from '../utils/date';
import { getWeekdaySingleLabel } from '../utils/habitSchedule';
import { fileToCoverDataUrl } from '../utils/imageIcon';
import { lunarToSolar, solarToLunar, formatLunarDate, getLunarMonthName, getLunarDayName } from '../utils/lunar';
import LunarCalendarPicker from '../components/LunarCalendarPicker';
import MonthDayPicker from '../components/MonthDayPicker';
import DatePicker from '../components/DatePicker';
import type { CountdownRepeat, CalendarType } from '../types';

export default function CountdownFormPage() {
  const { id } = useParams<{ id?: string }>();
  const navigate = useNavigate();
  const { state, addCountdown, updateCountdown } = useApp();
  const { t, lang, isEn } = useI18n();
  const existing = id ? state.countdowns.find((c) => c.id === id) : undefined;
  const weekdayOrder = getWeekdayOrder(resolveWeekStartsOn(state.settings?.weekStartsOn, lang));

  const repeats: { key: CountdownRepeat; label: string }[] = [
    { key: 'none', label: t('countdown.repeatShortNone') },
    { key: 'yearly', label: t('countdown.repeatShortYearly') },
    { key: 'monthly', label: t('countdown.repeatShortMonthly') },
    { key: 'weekly', label: t('countdown.repeatShortWeekly') },
  ];

  const [name, setName] = useState('');
  const [color, setColor] = useState(CARD_COLORS[0]);
  const [calendarType, setCalendarType] = useState<CalendarType>('solar');
  const [repeat, setRepeat] = useState<CountdownRepeat>('none');
  const [note, setNote] = useState('');
  const [image, setImage] = useState('');
  const [borderColor, setBorderColor] = useState('');
  const [pinned, setPinned] = useState(false);
  const [remind, setRemind] = useState(false);
  const [computedSolar, setComputedSolar] = useState('');

  // 不重复：完整日期
  const [solarYear, setSolarYear] = useState('');
  const [solarMonth, setSolarMonth] = useState('');
  const [solarDay, setSolarDay] = useState('');
  const [lunarYear, setLunarYear] = useState('');
  const [lunarMonth, setLunarMonth] = useState('');
  const [lunarDay, setLunarDay] = useState('');
  const [lunarIsLeap, setLunarIsLeap] = useState(false);
  const [lunarPickerOpen, setLunarPickerOpen] = useState(false);
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  // 每年/每月弹框：'ys'每年公历 'yl'每年农历 'ms'每月公历 'ml'每月农历
  const [picker, setPicker] = useState<null | 'ys' | 'yl' | 'ms' | 'ml'>(null);

  // 休息日跳过（倒数只统计工作日）
  const [skipRest, setSkipRest] = useState(false);

  // 每年：月+日
  const [yearlyMonth, setYearlyMonth] = useState(1);
  const [yearlyDay, setYearlyDay] = useState(1);
  const [yearlyLMonth, setYearlyLMonth] = useState(1);
  const [yearlyLDay, setYearlyLDay] = useState(1);

  // 每月：日
  const [monthlyDay, setMonthlyDay] = useState(1);
  const [monthlyLDay, setMonthlyLDay] = useState(1);

  // 每周：星期几
  const [weeklyDay, setWeeklyDay] = useState(0);
  const [dateEdited, setDateEdited] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // 英文模式默认隐藏农历；但在编辑历史农历倒数日时，若用户未主动修改日期/重复，完整保留原农历排期不损坏数据
  const preservingLegacyLunar = Boolean(isEn && existing?.calendarType === 'lunar' && !dateEdited);
  const effectiveCalendarType: CalendarType = preservingLegacyLunar
    ? 'lunar'
    : isEn
      ? 'solar'
      : calendarType;

  // 计算 targetDate
  const computeTargetFromInputs = useCallback(() => {
    if (preservingLegacyLunar && existing) {
      const next =
        existing.repeat !== 'none'
          ? calcDays(existing.targetDate, existing.repeat, undefined, 'lunar', todayLocal(), lang).nextDate
          : existing.targetDate;
      setComputedSolar(next);
      return;
    }
    if (repeat === 'none') {
      if (effectiveCalendarType === 'lunar') {
        const yn = parseInt(lunarYear, 10);
        const mn = parseInt(lunarMonth, 10);
        const dn = parseInt(lunarDay, 10);
        if (yn && mn && dn) {
          const s = lunarToSolar(yn, mn, dn, lunarIsLeap);
          if (s) setComputedSolar(s);
          else setComputedSolar('');
        }
      } else {
        const y = parseInt(solarYear, 10);
        const m = parseInt(solarMonth, 10);
        const d = parseInt(solarDay, 10);
        if (y && m && d && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
          setComputedSolar(`${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
        } else {
          setComputedSolar('');
        }
      }
      return;
    }

    if (repeat === 'yearly') {
      if (effectiveCalendarType === 'lunar') {
        setComputedSolar(nextLunarYearlyDate(todayLocal(), yearlyLMonth, yearlyLDay));
      } else {
        // 与 countdown.ts 同一套算法：2/29 会逐年找到闰年，不会落到 3/1
        setComputedSolar(nextYearlyDate(todayLocal(), yearlyMonth, yearlyDay));
      }
      return;
    }

    if (repeat === 'monthly') {
      if (effectiveCalendarType === 'lunar') {
        setComputedSolar(nextLunarMonthlyDate(todayLocal(), monthlyLDay));
      } else {
        // 没有这一天的月份直接跳过（如每月31日 → 下个有31号的月份）
        setComputedSolar(nextMonthlyDate(todayLocal(), monthlyDay));
      }
      return;
    }

    if (repeat === 'weekly') {
      // 与 countdown.ts 列表页统一：选今天对应的星期即今天（0天），不再跳到下周
      setComputedSolar(nextWeeklyDate(todayLocal(), weeklyDay));
    }
  }, [preservingLegacyLunar, existing, lang, repeat, effectiveCalendarType, solarYear, solarMonth, solarDay, lunarYear, lunarMonth, lunarDay, lunarIsLeap,
      yearlyMonth, yearlyDay, yearlyLMonth, yearlyLDay, monthlyDay, monthlyLDay, weeklyDay]);

  useEffect(() => {
    computeTargetFromInputs();
  }, [computeTargetFromInputs]);

  // 编辑模式填充
  useEffect(() => {
    setDateEdited(false);
    if (existing) {
      setName(existing.name);
      setColor(existing.color);
      setCalendarType(existing.calendarType || 'solar');
      setRepeat(existing.repeat);
      setNote(existing.note || '');
      setImage(existing.image || '');
      setBorderColor(existing.borderColor || '');
      setPinned(existing.pinned || false);
      setRemind(existing.remindEnabled || false);
      setComputedSolar(existing.targetDate);
      setSkipRest(!!(existing.skipHolidays || existing.skipWeekends));

      const baseDate = new Date(existing.targetDate + 'T00:00:00');
      if (!Number.isNaN(baseDate.getTime())) {
        setSolarYear(String(baseDate.getFullYear()));
        setSolarMonth(String(baseDate.getMonth() + 1));
        setSolarDay(String(baseDate.getDate()));
      }

      if (existing.repeat === 'yearly') {
        setYearlyMonth(baseDate.getMonth() + 1);
        setYearlyDay(baseDate.getDate());
        if (existing.calendarType === 'lunar') {
          try {
            const lunar = solarToLunar(existing.targetDate);
            setYearlyLMonth(lunar.month);
            setYearlyLDay(lunar.day);
          } catch { /* fallback */ }
        }
      } else if (existing.repeat === 'monthly') {
        setMonthlyDay(baseDate.getDate());
        if (existing.calendarType === 'lunar') {
          try {
            const lunar = solarToLunar(existing.targetDate);
            setMonthlyLDay(lunar.day);
          } catch { /* fallback */ }
        }
      } else if (existing.repeat === 'weekly') {
        setWeeklyDay(baseDate.getDay());
      } else if (existing.calendarType === 'lunar') {
        try {
          const lunar = solarToLunar(existing.targetDate);
          setLunarYear(String(lunar.year));
          setLunarMonth(String(lunar.month));
          setLunarDay(String(lunar.day));
          setLunarIsLeap(lunar.isLeap);
        } catch { /* fallback */ }
      }
    }
  }, [id]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    try {
      // 压成可持久化的 data URL，避免 blob: 离开页面或刷新后失效
      setImage(await fileToCoverDataUrl(file));
    } catch (err: any) {
      showToast(err?.message || t('image.readFailed'));
    }
  };

  const handleSave = () => {
    if (!name.trim()) {
      showToast(t('countdownForm.toastEnterName'));
      return;
    }
    if (!computedSolar || !/^\d{4}-\d{2}-\d{2}$/.test(computedSolar)) {
      showToast(t('countdownForm.toastInvalidDate'));
      return;
    }

    const finalTargetDate = preservingLegacyLunar && existing ? existing.targetDate : computedSolar;
    const data = {
      name: name.trim(),
      color,
      targetDate: finalTargetDate,
      calendarType: effectiveCalendarType,
      repeat,
      note: note.trim() || undefined,
      image: image || undefined,
      borderColor: borderColor || undefined,
      pinned,
      remindEnabled: remind,
      skipHolidays: !isEn && skipRest,
      skipWeekends: skipRest,
    };

    if (existing) {
      updateCountdown(existing.id, data as any);
      showToast(t('common.saved'));
    } else {
      addCountdown(data as any);
      showToast(t('common.created'));
    }

    setTimeout(() => navigate(-1), 600);
  };

  const coverStyle: React.CSSProperties = image
    ? { backgroundImage: `url(${image})`, backgroundSize: 'cover', backgroundPosition: 'center' }
    : { background: color };

  // 农历已选日期的展示文本（仅中文模式）
  const lunarDisplay = !isEn && computedSolar
    ? (() => {
        try {
          const l = solarToLunar(computedSolar);
          return `${t('common.yearSuffix', { year: l.year })}${formatLunarDate(l)}`;
        } catch {
          return computedSolar;
        }
      })()
    : '';

  return (
    <div className="ht-page">
      <div className="ht-wrap">
        {/* 导航栏 */}
        <div className="flex items-center justify-between mb-4">
          <button onClick={() => navigate(-1)} className="text-[var(--text-2)] hover:text-[var(--text)] text-sm">
            ← {t('common.back')}
          </button>
          <h1 className="text-lg font-bold text-[var(--text)]">
            {existing ? t('countdownForm.editTitle') : t('countdownForm.newTitle')}
          </h1>
          <div className="w-12" />
        </div>

        {/* 封面预览 */}
        <div
          className="rounded-2xl h-40 flex items-center justify-center mb-4 shadow-lg"
          style={coverStyle}
        >
          {!image && <span className="text-white/60 text-lg">{name || t('countdownForm.preview')}</span>}
        </div>

        {/* 背景图片 */}
        <div className="mb-4">
          <label className="block text-sm font-medium text-[var(--text-2)] mb-2">{t('countdownForm.bgImage')}</label>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleFileChange} />
          {image ? (
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[var(--surface)] hover:bg-[var(--surface-2)] text-sm text-[var(--text)]"
              >
                <img src={image} className="w-8 h-8 rounded-lg object-cover" alt="" />
                {t('countdownForm.changeImage')}
              </button>
              <button
                type="button"
                onClick={() => setImage('')}
                className="text-sm text-red-400 hover:text-red-300"
              >
                {t('common.remove')}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="flex items-center gap-2 px-4 py-3 rounded-xl bg-[var(--surface)] hover:bg-[var(--surface-2)] text-sm text-[var(--text-2)] w-full justify-center"
            >
              <span>📷</span>
              <span>{t('countdownForm.uploadImage')}</span>
            </button>
          )}
        </div>

        {/* 事件名称 */}
        <div className="mb-4">
          <label className="block text-sm font-medium text-[var(--text-2)] mb-2">{t('countdownForm.nameLabel')}</label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('countdownForm.namePlaceholder')}
            maxLength={32}
            className="ht-input"
          />
        </div>

        {/* 重复类型 */}
        <div className="mb-4">
          <label className="block text-sm font-medium text-[var(--text-2)] mb-2">{t('countdownForm.repeatLabel')}</label>
          <div className="flex gap-2">
            {repeats.map((r) => (
              <button
                key={r.key}
                type="button"
                onClick={() => {
                  if (r.key !== repeat) setDateEdited(true);
                  setRepeat(r.key);
                }}
                className={`flex-1 py-2 rounded-xl text-sm font-medium transition-all ${
                  repeat === r.key
                    ? 'bg-indigo-500 text-white'
                    : 'bg-[var(--surface)] text-[var(--text-2)] hover:bg-[var(--surface-2)]'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
          {preservingLegacyLunar && (
            <p className="text-xs text-amber-600 dark:text-amber-400 mt-2">
              {t('countdownForm.lunarPreservedHint')}
            </p>
          )}
        </div>

        {/* 日历类型（中文模式下且非每周重复时显示公历/农历切换） */}
        {!isEn && repeat !== 'weekly' && (
          <div className="mb-4">
            <label className="block text-sm font-medium text-[var(--text-2)] mb-2">{t('countdownForm.calendarTypeLabel')}</label>
            <div className="flex gap-2">
              {(['solar', 'lunar'] as CalendarType[]).map((calType) => (
                <button
                  key={calType}
                  type="button"
                  onClick={() => setCalendarType(calType)}
                  className={`flex-1 py-2 rounded-xl text-sm font-medium transition-all ${
                    calendarType === calType
                      ? 'bg-indigo-500 text-white'
                      : 'bg-[var(--surface)] text-[var(--text-2)] hover:bg-[var(--surface-2)]'
                  }`}
                >
                  {calType === 'solar' ? t('countdownDetail.solar') : t('countdownDetail.lunar')}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* ======== 日期输入区 ======== */}

        {/* 不重复 + 公历：弹出公历日历框选择（与目标截止日期一致） */}
        {repeat === 'none' && (isEn || effectiveCalendarType === 'solar') && (
          <div className="mb-4">
            <label className="block text-sm font-medium text-[var(--text-2)] mb-2">
              {isEn ? t('countdownForm.dateLabel') : t('countdownForm.solarDateLabel')}
            </label>
            <button
              type="button"
              onClick={() => setDatePickerOpen(true)}
              className="ht-input flex items-center justify-between text-left"
            >
              <span>{computedSolar || t('countdownForm.selectDate')}</span>
              <span style={{ color: 'var(--muted)' }}>📅</span>
            </button>
            <DatePicker
              open={datePickerOpen}
              value={computedSolar}
              onClose={() => setDatePickerOpen(false)}
              onConfirm={(v) => {
                const [y, m, d] = v.split('-');
                setDateEdited(true);
                setSolarYear(y); setSolarMonth(m); setSolarDay(d);
                setDatePickerOpen(false);
              }}
            />
          </div>
        )}

        {/* 不重复 + 农历：弹出农历日历框选择（仅中文模式） */}
        {!isEn && repeat === 'none' && effectiveCalendarType === 'lunar' && (
          <div className="mb-4">
            <label className="block text-sm font-medium text-[var(--text-2)] mb-2">{t('countdownForm.lunarDateLabel')}</label>
            <button
              type="button"
              onClick={() => setLunarPickerOpen(true)}
              className="ht-input flex items-center gap-2 text-left"
            >
              <span>📅</span>
              <span className={lunarDisplay ? '' : 'text-[var(--muted-2)]'}>
                {lunarDisplay || t('countdownForm.selectLunarDate')}
              </span>
            </button>
            {computedSolar && (
              <p className="text-[var(--muted)] text-xs mt-1">
                {t('countdownForm.correspondingSolar', { date: computedSolar })}
              </p>
            )}
          </div>
        )}

        {/* 每年 + 公历：弹框选择月日 */}
        {repeat === 'yearly' && (isEn || effectiveCalendarType === 'solar') && (
          <div className="mb-4">
            <label className="block text-sm font-medium text-[var(--text-2)] mb-2">{t('countdownForm.yearlySolarLabel')}</label>
            <button
              type="button"
              onClick={() => setPicker('ys')}
              className="ht-input flex items-center gap-2 text-left"
            >
              <span>📅</span>
              <span>
                {preservingLegacyLunar && computedSolar
                  ? computedSolar
                  : formatMonthDay(yearlyMonth, yearlyDay, lang)}
              </span>
            </button>
            {computedSolar && (
              <p className="text-[var(--muted)] text-xs mt-1">
                {t('countdownForm.nextDate', { date: computedSolar })}
              </p>
            )}
          </div>
        )}

        {/* 每年 + 农历：弹框选择农历月日（仅中文模式） */}
        {!isEn && repeat === 'yearly' && effectiveCalendarType === 'lunar' && (
          <div className="mb-4">
            <label className="block text-sm font-medium text-[var(--text-2)] mb-2">{t('countdownForm.yearlyLunarLabel')}</label>
            <button
              type="button"
              onClick={() => setPicker('yl')}
              className="ht-input flex items-center gap-2 text-left"
            >
              <span>📅</span>
              <span>{getLunarMonthName(yearlyLMonth, false)}{getLunarDayName(yearlyLDay)}</span>
            </button>
            {computedSolar && (
              <p className="text-[var(--muted)] text-xs mt-1">
                {t('countdownForm.nextSolarDate', { date: computedSolar })}
              </p>
            )}
          </div>
        )}

        {/* 每月 + 公历：弹框选择几号 */}
        {repeat === 'monthly' && (isEn || effectiveCalendarType === 'solar') && (
          <div className="mb-4">
            <label className="block text-sm font-medium text-[var(--text-2)] mb-2">{t('countdownForm.monthlySolarLabel')}</label>
            <button
              type="button"
              onClick={() => setPicker('ms')}
              className="ht-input flex items-center gap-2 text-left"
            >
              <span>📅</span>
              <span>
                {preservingLegacyLunar && computedSolar
                  ? computedSolar
                  : t('common.daySuffix', { day: monthlyDay })}
              </span>
            </button>
            {computedSolar && (
              <p className="text-[var(--muted)] text-xs mt-1">
                {t('countdownForm.nextDate', { date: computedSolar })}
              </p>
            )}
          </div>
        )}

        {/* 每月 + 农历：弹框选择农历几日（仅中文模式） */}
        {!isEn && repeat === 'monthly' && effectiveCalendarType === 'lunar' && (
          <div className="mb-4">
            <label className="block text-sm font-medium text-[var(--text-2)] mb-2">{t('countdownForm.monthlyLunarLabel')}</label>
            <button
              type="button"
              onClick={() => setPicker('ml')}
              className="ht-input flex items-center gap-2 text-left"
            >
              <span>📅</span>
              <span>{getLunarDayName(monthlyLDay)}</span>
            </button>
            {computedSolar && (
              <p className="text-[var(--muted)] text-xs mt-1">
                {t('countdownForm.nextSolarDate', { date: computedSolar })}
              </p>
            )}
          </div>
        )}

        {/* 每周：星期几 */}
        {repeat === 'weekly' && (
          <div className="mb-4">
            <label className="block text-sm font-medium text-[var(--text-2)] mb-2">{t('countdownForm.weeklyLabel')}</label>
            <div className="flex gap-1">
              {weekdayOrder.map((dayIdx) => (
                <button
                  key={dayIdx}
                  type="button"
                  onClick={() => { setDateEdited(true); setWeeklyDay(dayIdx); }}
                  className={`flex-1 py-2 px-0.5 rounded-xl text-[11px] sm:text-sm font-medium transition-all ${
                    weeklyDay === dayIdx
                      ? 'bg-indigo-500 text-white'
                      : 'bg-[var(--surface)] text-[var(--text-2)] hover:bg-[var(--surface-2)]'
                  }`}
                >
                  {getWeekdaySingleLabel(dayIdx, lang)}
                </button>
              ))}
            </div>
            {computedSolar && (
              <p className="text-[var(--muted)] text-xs mt-1">
                {t('countdownForm.nextDate', { date: computedSolar })}
              </p>
            )}
          </div>
        )}

        {/* 休息日跳过（倒数只统计工作日） */}
        <div className="mb-4">
          <div className="bg-[var(--surface)] rounded-xl p-4 flex items-center gap-3">
            <div className="flex-1">
              <span className="text-sm font-medium text-[var(--text)]">
                {isEn ? t('countdownForm.skipEnTitle') : t('countdownForm.skipCnTitle')}
              </span>
              <p className="text-xs text-[var(--muted)] mt-0.5">
                {isEn ? t('countdownForm.skipEnDesc') : t('countdownForm.skipCnDesc')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSkipRest(!skipRest)}
              className={`relative w-12 h-7 rounded-full shrink-0 transition-colors ${
                skipRest ? 'bg-indigo-500' : 'bg-[var(--surface-2)]'
              }`}
            >
              <span
                className={`absolute top-0.5 w-6 h-6 rounded-full bg-white shadow transition-all ${
                  skipRest ? 'left-5' : 'left-0.5'
                }`}
              />
            </button>
          </div>
        </div>

        {/* 背景颜色 */}
        <div className="mb-4">
          <label className="block text-sm font-medium text-[var(--text-2)] mb-2">{t('countdownForm.bgColor')}</label>
          <div className="flex flex-wrap gap-2">
            {CARD_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                className={`w-9 h-9 rounded-full transition-all ${
                  color === c ? 'ring-2 ring-white ring-offset-2 ring-offset-[var(--card)] scale-110' : ''
                }`}
                style={{ background: c }}
              />
            ))}
          </div>
        </div>

        {/* 边框颜色 */}
        <div className="mb-4">
          <label className="block text-sm font-medium text-[var(--text-2)] mb-2">{t('countdownForm.borderColor')}</label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setBorderColor('')}
              className={`w-9 h-9 rounded-full transition-all border-2 border-dashed border-[var(--border-2)] bg-[var(--surface)] ${
                borderColor === '' ? 'ring-2 ring-white ring-offset-2 ring-offset-[var(--card)] scale-110' : ''
              }`}
            />
            {BORDER_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setBorderColor(c)}
                className={`w-9 h-9 rounded-full transition-all ${
                  borderColor === c ? 'ring-2 ring-white ring-offset-2 ring-offset-[var(--card)] scale-110' : ''
                }`}
                style={{ background: c }}
              />
            ))}
          </div>
        </div>

        {/* 备注 */}
        <div className="mb-4">
          <label className="block text-sm font-medium text-[var(--text-2)] mb-2">{t('countdownForm.noteLabel')}</label>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t('countdownForm.notePlaceholder')}
            maxLength={100}
            rows={3}
            className="ht-input resize-none"
          />
        </div>

        {/* 置顶 & 提醒 */}
        <div className="space-y-3 mb-6">
          <div className="bg-[var(--surface)] rounded-xl p-4 flex items-center gap-3">
            <div className="flex-1">
              <span className="text-sm font-medium text-[var(--text)]">{t('countdownForm.pin')}</span>
            </div>
            <button
              type="button"
              onClick={() => setPinned(!pinned)}
              className={`relative w-12 h-7 rounded-full shrink-0 transition-colors ${
                pinned ? 'bg-indigo-500' : 'bg-[var(--surface-2)]'
              }`}
            >
              <span
                className={`absolute top-0.5 w-6 h-6 rounded-full bg-white shadow transition-all ${
                  pinned ? 'left-5' : 'left-0.5'
                }`}
              />
            </button>
          </div>

          <div className="bg-[var(--surface)] rounded-xl p-4 flex items-center gap-3">
            <div className="flex-1">
              <span className="text-sm font-medium text-[var(--text)]">{t('countdownForm.remindTitle')}</span>
              <p className="text-xs text-[var(--muted)] mt-0.5">{t('countdownForm.remindDesc')}</p>
            </div>
            <button
              type="button"
              onClick={async () => {
                const next = !remind;
                if (next && isNativeApp()) {
                  const ok = await requestNotificationPermission();
                  if (!ok) {
                    showToast(t('habitForm.toastNotifyDenied'));
                    return;
                  }
                  if (!(await getExactAlarmSetting())) {
                    showToast(t('habitForm.toastExactAlarm'));
                    openExactAlarmSettings();
                  }
                }
                setRemind(next);
              }}
              className={`relative w-12 h-7 rounded-full shrink-0 transition-colors ${
                remind ? 'bg-indigo-500' : 'bg-[var(--surface-2)]'
              }`}
            >
              <span
                className={`absolute top-0.5 w-6 h-6 rounded-full bg-white shadow transition-all ${
                  remind ? 'left-5' : 'left-0.5'
                }`}
              />
            </button>
          </div>
        </div>

        {/* 农历日历选择框（仅中文模式） */}
        {!isEn && (
          <LunarCalendarPicker
            open={lunarPickerOpen}
            initialYear={lunarYear ? parseInt(lunarYear, 10) : undefined}
            initialMonth={lunarMonth ? parseInt(lunarMonth, 10) : undefined}
            initialIsLeap={lunarIsLeap}
            onClose={() => setLunarPickerOpen(false)}
            onSelect={(y, m, d, isLeap, solar) => {
              setLunarYear(String(y));
              setLunarMonth(String(m));
              setLunarDay(String(d));
              setLunarIsLeap(isLeap);
              setComputedSolar(solar);
              setLunarPickerOpen(false);
            }}
          />
        )}

        {/* 每年/每月 月日选择弹框 */}
        <MonthDayPicker
          open={picker !== null}
          kind={picker === 'ms' || picker === 'ml' ? 'monthly' : 'yearly'}
          calendar={!isEn && (picker === 'yl' || picker === 'ml') ? 'lunar' : 'solar'}
          month={picker === 'yl' ? yearlyLMonth : yearlyMonth}
          day={picker === 'ys' ? yearlyDay : picker === 'yl' ? yearlyLDay : picker === 'ms' ? monthlyDay : monthlyLDay}
          preview={computedSolar}
          onClose={() => setPicker(null)}
          onSelect={(m, d) => {
            setDateEdited(true);
            if (picker === 'ys') { setYearlyMonth(m); setYearlyDay(d); }
            else if (picker === 'yl') { setYearlyLMonth(m); setYearlyLDay(d); }
            else if (picker === 'ms') { setMonthlyDay(d); }
            else if (picker === 'ml') { setMonthlyLDay(d); }
            setPicker(null);
          }}
        />

        {/* 保存按钮 */}
        <button
          type="button"
          onClick={handleSave}
          className="w-full py-3 rounded-xl bg-indigo-500 text-white font-medium hover:bg-indigo-600 transition-colors"
        >
          {existing ? t('common.save') : t('common.create')}
        </button>
      </div>
    </div>
  );
}
