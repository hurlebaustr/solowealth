import { differenceInMonths } from 'date-fns';
import { AppSettings, SavingsGoal } from '../types';

export const getTotalLiquidFunds = (
  settings?: AppSettings,
  brokerageAccountCash = 0
): number => {
  if (!settings) return brokerageAccountCash;

  return (
    (settings.cashBalance || 0) +
    (settings.checkingBalance || 0) +
    (settings.emergencyFundBalance || 0) +
    brokerageAccountCash
  );
};

export const getInformationalGoalSummary = (
  goal: SavingsGoal,
  liquidFunds: number,
  now = new Date()
) => {
  const currentAmount = liquidFunds;
  const progress = goal.targetAmount > 0
    ? Math.min(100, Math.max(0, (currentAmount / goal.targetAmount) * 100))
    : 0;
  const remaining = Math.max(0, goal.targetAmount - currentAmount);
  const isCompleted = currentAmount >= goal.targetAmount;

  let monthlyRecommendation = 0;
  if (goal.deadline && !isCompleted) {
    const monthsLeft = Math.max(1, differenceInMonths(new Date(goal.deadline), now));
    monthlyRecommendation = remaining / monthsLeft;
  }

  return {
    currentAmount,
    progress,
    remaining,
    isCompleted,
    monthlyRecommendation,
  };
};
