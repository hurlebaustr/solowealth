import { describe, expect, it } from 'vitest';
import { resolveBudgetLimit } from '../utils/budgets';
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

describe('goal helpers', () => {
  it('includes the emergency fund in total liquid funds and keeps goals informational', () => {
    const liquidFunds = getTotalLiquidFunds({
      id: 1,
      cashBalance: 100,
      checkingBalance: 200,
      moneyMarketBalance: 300,
      emergencyFundBalance: 400,
      currency: 'USD',
    });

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
