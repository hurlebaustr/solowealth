import { BudgetLimit } from '../types';

export type BudgetLimitSource = 'override' | 'default' | 'none';

export interface ResolvedBudgetLimit {
  activeLimit: number;
  defaultLimit?: BudgetLimit;
  monthOverride?: BudgetLimit;
  source: BudgetLimitSource;
}

const pickLatestLimit = (limits: BudgetLimit[]): BudgetLimit | undefined => {
  return limits.reduce<BudgetLimit | undefined>((latest, current) => {
    if (!latest) return current;
    return (current.id || 0) > (latest.id || 0) ? current : latest;
  }, undefined);
};

export const resolveBudgetLimit = (
  limits: BudgetLimit[],
  categoryId: number,
  monthKey: string
): ResolvedBudgetLimit => {
  const categoryLimits = limits.filter(limit => limit.categoryId === categoryId);
  const defaultLimit = pickLatestLimit(categoryLimits.filter(limit => !limit.monthKey));
  const monthOverride = pickLatestLimit(categoryLimits.filter(limit => limit.monthKey === monthKey));
  const activeLimit = monthOverride?.monthlyLimit ?? defaultLimit?.monthlyLimit ?? 0;

  return {
    activeLimit,
    defaultLimit,
    monthOverride,
    source: monthOverride ? 'override' : defaultLimit ? 'default' : 'none',
  };
};
