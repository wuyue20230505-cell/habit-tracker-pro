import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { App as CapacitorApp } from '@capacitor/app';
import { LocalNotifications } from '@capacitor/local-notifications';
import { useApp } from '../context/AppContext';
import {
  ensureReminderChannel,
  hasEnabledReminders,
  isNativeApp,
  syncReminders,
} from '../utils/notifications';

/** 通知排期 + 点击通知跳转。放在 BrowserRouter 内部。 */
export default function NotificationBridge() {
  const { state, isCheckedIn, isSkippedOnDate } = useApp();
  const navigate = useNavigate();
  const stateRef = useRef(state);
  const isDoneRef = useRef((habitId: string, date: string) => isCheckedIn(habitId, date) || isSkippedOnDate(habitId, date));
  const askedRef = useRef(false);
  stateRef.current = state;
  isDoneRef.current = (habitId: string, date: string) => isCheckedIn(habitId, date) || isSkippedOnDate(habitId, date);

  useEffect(() => {
    if (!isNativeApp()) return;

    ensureReminderChannel().catch(() => {});
    let actionHandle: { remove: () => void } | undefined;
    let appHandle: { remove: () => void } | undefined;

    LocalNotifications.addListener('localNotificationActionPerformed', (action) => {
      const route = action.notification.extra?.route;
      if (typeof route === 'string' && route.startsWith('/')) navigate(route);
    }).then((h) => { actionHandle = h; }).catch(() => {});

    CapacitorApp.addListener('appStateChange', ({ isActive }) => {
      if (!isActive) return;
      syncReminders(
        stateRef.current,
        (habit, date) => isDoneRef.current(habit.id, date),
      ).catch(() => {});
    }).then((h) => { appHandle = h; }).catch(() => {});

    return () => {
      actionHandle?.remove();
      appHandle?.remove();
    };
  }, [navigate]);

  // 数据变化后重排；第一次如果已有提醒，顺便申请一次通知权限
  useEffect(() => {
    if (!isNativeApp()) return;
    const t = setTimeout(() => {
      const shouldAsk = !askedRef.current && hasEnabledReminders(stateRef.current);
      if (shouldAsk) askedRef.current = true;
      syncReminders(
        stateRef.current,
        (habit, date) => isDoneRef.current(habit.id, date),
        { requestPermission: shouldAsk },
      ).catch(() => {});
    }, 1200);
    return () => clearTimeout(t);
  }, [state]);

  return null;
}
