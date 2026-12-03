import { useMemo } from 'react';
import type { Checkin, Habit } from '../types';
import { calcStreak, calcLongestStreak, buildSkipPredicate } from '../utils/streak';

export function useStreak(checkins: Checkin[], habitId: string, fromDate: string, habit?: Habit | null) {
  return useMemo(() => {
    const skip = buildSkipPredicate(habit);
    const dailyGoal = habit?.dailyGoal ?? 1;
    const current = calcStreak(checkins, habitId, fromDate, skip, dailyGoal);
    const longest = calcLongestStreak(checkins, habitId, skip, dailyGoal);
    return { current, longest };
  }, [checkins, habitId, fromDate, habit]);
}
