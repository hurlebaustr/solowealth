import { describe, expect, it } from 'vitest';
import {
  getLifeBudgetPlanTotal,
  getLifeBudgetPlanTotalByKind,
  LIFE_BUDGET_PLAN,
  resolveBudgetLimit,
} from '../utils/budgets';
import { getInformationalGoalSummary, getTotalLiquidFunds } from '../utils/goals';

describe('budget resolution', () => {
  it('prefers the month override and falls back to the default template', () => {
    const limits = [
      { id: 1, categoryId: 7, monthlyLimit: 300 },
      { id: 2, categoryId: 7, monthlyLimit: 450, monthKey: '2026-03' },
    ];

    expect(resolveBudgetLimit(limits, 7, '2026-03')).toMatchObject({
      activeLimit: 450,
      source: 'override',
    });

    expect(resolveBudgetLimit(limits, 7, '2026-04')).toMatchObject({
      activeLimit: 300,
      source: 'default',
    });
  });
});

describe('life budget plan', () => {
  it('keeps the monthly planning table as the budget source of truth', () => {
    expect(LIFE_BUDGET_PLAN.map(item => [item.category, item.monthlyTarget])).toEqual([
      ['Rent', 1100],
      ['Utilities / internet / water estimate', 175],
      ['Food: dinners, weekends, days off', 350],
      ['Gas', 150],
      ['Truck maintenance fund', 150],
      ['Car insurance sinking fund', 42],
      ['Subscriptions', 34.9],
      ['Household / toiletries / random needs', 150],
      ['Fun money / dates / eating out', 400],
      ['Roth IRA', 550],
      ['Extra investing / house savings / brokerage', 550],
      ['Emergency fund / cash buffer', 350],
      ['Leftover cushion', 300],
    ]);

    expect(getLifeBudgetPlanTotal()).toBe(4301.9);
    expect(getLifeBudgetPlanTotalByKind('expense')).toBe(2359.9);
    expect(getLifeBudgetPlanTotalByKind('saving')).toBe(1642);
    expect(getLifeBudgetPlanTotalByKind('cushion')).toBe(300);
  });
});

describe('goal helpers', () => {
  it('includes the emergency fund in total liquid funds and keeps goals informational', () => {
    const liquidFunds = getTotalLiquidFunds({
      id: 1,
      cashBalance: 100,
      checkingBalance: 200,
      emergencyFundBalance: 400,
      currency: 'USD',
    }, 300);

    expect(liquidFunds).toBe(1000);

    const summary = getInformationalGoalSummary(
      { name: 'Trip', targetAmount: 2000, deadline: '2026-12-31' },
      liquidFunds,
      new Date('2026-03-01T00:00:00.000Z')
    );

    expect(summary.currentAmount).toBe(1000);
    expect(summary.progress).toBe(50);
    expect(summary.isCompleted).toBe(false);
  });
});
