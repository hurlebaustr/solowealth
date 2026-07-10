import { BudgetLimit } from '../types';

export type BudgetLimitSource = 'override' | 'default' | 'none';
export type BudgetPlanKind = 'expense' | 'saving' | 'cushion';

export interface ResolvedBudgetLimit {
  activeLimit: number;
  defaultLimit?: BudgetLimit;
  monthOverride?: BudgetLimit;
  source: BudgetLimitSource;
}

export interface LifeBudgetPlanItem {
  id: string;
  category: string;
  monthlyTarget: number;
  kind: BudgetPlanKind;
  aliases?: string[];
}

export const LIFE_BUDGET_PLAN: LifeBudgetPlanItem[] = [
  { id: 'rent', category: 'Rent', monthlyTarget: 1100, kind: 'expense', aliases: ['Rent/Mortgage'] },
  { id: 'utilities', category: 'Utilities / internet / water estimate', monthlyTarget: 175, kind: 'expense', aliases: ['Utilities', 'Phone & Utilities'] },
  { id: 'food', category: 'Food: dinners, weekends, days off', monthlyTarget: 350, kind: 'expense', aliases: ['Food', 'Groceries'] },
  { id: 'gas', category: 'Gas', monthlyTarget: 150, kind: 'expense', aliases: ['Gas'] },
  { id: 'truck-maintenance', category: 'Truck maintenance fund', monthlyTarget: 150, kind: 'saving' },
  { id: 'car-insurance', category: 'Car insurance sinking fund', monthlyTarget: 42, kind: 'saving' },
  { id: 'subscriptions', category: 'Subscriptions', monthlyTarget: 34.9, kind: 'expense', aliases: ['Recurring'] },
  { id: 'household', category: 'Household / toiletries / random needs', monthlyTarget: 150, kind: 'expense', aliases: ['Shopping & Household', 'Other'] },
  { id: 'fun', category: 'Fun money / dates / eating out', monthlyTarget: 400, kind: 'expense', aliases: ['Restaurants/Cafes', 'Bars & Entertainment', 'Travel & Events', 'Hobbies & Projects'] },
  { id: 'roth-ira', category: 'Roth IRA', monthlyTarget: 550, kind: 'saving' },
  { id: 'extra-investing', category: 'Extra investing / house savings / brokerage', monthlyTarget: 550, kind: 'saving' },
  { id: 'emergency-fund', category: 'Emergency fund / cash buffer', monthlyTarget: 350, kind: 'saving' },
  { id: 'leftover-cushion', category: 'Leftover cushion', monthlyTarget: 300, kind: 'cushion' },
];

export const getLifeBudgetPlanTotal = (items = LIFE_BUDGET_PLAN) =>
  items.reduce((total, item) => total + item.monthlyTarget, 0);

export const getLifeBudgetPlanTotalByKind = (kind: BudgetPlanKind, items = LIFE_BUDGET_PLAN) =>
  items
    .filter(item => item.kind === kind)
    .reduce((total, item) => total + item.monthlyTarget, 0);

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
