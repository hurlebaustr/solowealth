import { format } from 'date-fns';
import type { SoloWealthDB } from '../db';
import type { Category, Expense } from '../types';
import { MISCELLANEOUS_EXPENSE_CATEGORY_NAME } from './expenseCategories';
import { formatDate, formatMonth } from './formatters';

export type LedgerGroupMode = 'category' | 'date' | 'list';
export type ExpenseSortKey = 'date' | 'amount' | 'category' | 'merchantName';
export type LedgerSortDirection = 'asc' | 'desc';

export const EXPENSE_SORT_LABELS: Record<ExpenseSortKey, string> = {
  date: 'Date',
  amount: 'Price',
  category: 'Category',
  merchantName: 'Merchant',
};

export const getLedgerGroupModeForSort = (sortKey: ExpenseSortKey): LedgerGroupMode => {
  if (sortKey === 'category') return 'category';
  if (sortKey === 'date') return 'date';
  return 'list';
};

export const getDefaultLedgerSortDirection = (sortKey: ExpenseSortKey): LedgerSortDirection => {
  if (sortKey === 'merchantName' || sortKey === 'category') return 'asc';
  return 'desc';
};

export const shouldShowLedgerSortDirection = (sortKey: ExpenseSortKey) => sortKey !== 'category';

export const getLedgerSortDirectionLabel = (
  sortKey: ExpenseSortKey,
  direction: LedgerSortDirection
) => {
  if (sortKey === 'date') {
    return direction === 'desc' ? 'Newest first' : 'Oldest first';
  }
  if (sortKey === 'merchantName') {
    return direction === 'asc' ? 'A to Z' : 'Z to A';
  }
  if (sortKey === 'amount') {
    return direction === 'desc' ? 'Highest to lowest' : 'Lowest to highest';
  }
  return 'Grouped by category';
};

export interface CategorySummary {
  categoryId: number;
  name: string;
  total: number;
  percent: number;
  count: number;
  isOther: boolean;
}

export interface LedgerExpenseGroup {
  key: string;
  title: string;
  total: number;
  items: Expense[];
}

export interface CategoryCleanupUpdate {
  expenseId: number;
  categoryId: number;
}

const DESCRIPTION_RULES: Array<{ category: string; patterns: RegExp[] }> = [
  { category: 'Travel', patterns: [/mexico/i, /excursion/i, /\btrip\b/i] },
  { category: 'Gifts', patterns: [/birthday/i, /mother/i, /\bmom\b/i, /\bgift\b/i] },
  { category: 'Hobbies & Projects', patterns: [/ammo/i, /tool/i, /parts?/i] },
  { category: 'Bars & Entertainment', patterns: [/\bbeer\b/i, /\bbar\b/i, /theatre/i, /theater/i] },
];

const MERCHANT_RULES: Array<{ category: string; patterns: RegExp[] }> = [
  { category: 'Groceries', patterns: [/^aldi$/i, /pick'?n save/i, /metro market/i, /^metro$/i] },
  { category: 'Restaurants & Cafés', patterns: [/culvers/i, /cafe zupas/i, /tropical smoothie/i, /toppers/i, /caramel crisp/i, /piloras cafe/i] },
  { category: 'Bars & Entertainment', patterns: [/red rock/i, /^kellys$/i, /kellys bar/i, /liquor land/i, /up down/i, /marcus theatres/i, /underground/i] },
  { category: 'Household Supplies', patterns: [/walmart/i, /target/i, /^mall$/i, /menards/i] },
  { category: 'Hobbies & Projects', patterns: [/harbor freight/i, /fleet farm/i, /bear arms/i, /sendcutsend/i] },
  { category: 'Phone', patterns: [/us mobile/i] },
  { category: 'Gifts', patterns: [/venmo/i, /cash app/i, /^mom$/i] },
];

const roundMoney = (amount: number) => Math.round(amount * 100) / 100;

const findCategoryByName = (categories: Category[], name: string) => {
  return categories.find(category => category.type === 'expense' && category.name.toLowerCase() === name.toLowerCase());
};

export const getExpenseMonthRange = (monthKey: string) => {
  const [year, month] = monthKey.split('-').map(Number);
  const firstDay = new Date(year, month - 1, 1);
  const lastDay = new Date(year, month, 0);

  return {
    start: format(firstDay, 'yyyy-MM-dd'),
    end: format(lastDay, 'yyyy-MM-dd'),
    label: formatMonth(monthKey),
    dayCount: lastDay.getDate(),
  };
};

export const shiftMonthKey = (monthKey: string, offset: number) => {
  const [year, month] = monthKey.split('-').map(Number);
  const target = new Date(year, month - 1 + offset, 1);
  return format(target, 'yyyy-MM');
};

export const calculateDailyBurnRate = (total: number, monthKey: string) => {
  return roundMoney(total / getExpenseMonthRange(monthKey).dayCount);
};

export const calculateCategorySummaries = (expenses: Expense[], categories: Category[]): CategorySummary[] => {
  const totals = new Map<number, { total: number; count: number }>();

  expenses.forEach(expense => {
    const current = totals.get(expense.categoryId) || { total: 0, count: 0 };
    totals.set(expense.categoryId, {
      total: current.total + expense.amount,
      count: current.count + 1,
    });
  });

  const monthTotal = expenses.reduce((sum, expense) => sum + expense.amount, 0);

  return Array.from(totals.entries())
    .map(([categoryId, value]) => {
      const category = categories.find(item => item.id === categoryId);
      const name = category?.name || 'Uncategorized';
      const total = roundMoney(value.total);

      return {
        categoryId,
        name,
        total,
        percent: monthTotal > 0 ? roundMoney((value.total / monthTotal) * 100) : 0,
        count: value.count,
        isOther: name.toLowerCase() === MISCELLANEOUS_EXPENSE_CATEGORY_NAME.toLowerCase(),
      };
    })
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
};

export const groupLedgerExpenses = (
  expenses: Expense[],
  categories: Category[],
  mode: LedgerGroupMode,
  direction: 'asc' | 'desc' = 'desc'
): LedgerExpenseGroup[] => {
  if (mode === 'list') {
    return [{
      key: 'all',
      title: 'All Transactions',
      total: roundMoney(expenses.reduce((sum, expense) => sum + expense.amount, 0)),
      items: expenses,
    }];
  }

  const groups = new Map<string, LedgerExpenseGroup>();

  expenses.forEach(expense => {
    const category = categories.find(item => item.id === expense.categoryId);
    const key = mode === 'category'
      ? String(expense.categoryId)
      : expense.date;
    const title = mode === 'category'
      ? category?.name || 'Uncategorized'
      : formatDate(expense.date);
    const current = groups.get(key) || { key, title, total: 0, items: [] };
    current.total = roundMoney(current.total + expense.amount);
    current.items.push(expense);
    groups.set(key, current);
  });

  return Array.from(groups.values()).sort((a, b) => {
    if (mode === 'date') {
      return direction === 'asc'
        ? a.key.localeCompare(b.key)
        : b.key.localeCompare(a.key);
    }
    if (a.title === MISCELLANEOUS_EXPENSE_CATEGORY_NAME) return 1;
    if (b.title === MISCELLANEOUS_EXPENSE_CATEGORY_NAME) return -1;
    return a.title.localeCompare(b.title);
  });
};

export const suggestExpenseCategory = (expense: Expense, categories: Category[]) => {
  const merchantName = expense.merchantName || '';
  const description = expense.description || '';

  for (const rule of DESCRIPTION_RULES) {
    if (rule.patterns.some(pattern => pattern.test(description))) {
      return findCategoryByName(categories, rule.category);
    }
  }

  for (const rule of MERCHANT_RULES) {
    if (rule.patterns.some(pattern => pattern.test(merchantName))) {
      return findCategoryByName(categories, rule.category);
    }
  }

  return undefined;
};

export const applyExpenseCategoryUpdatesForDb = async (
  database: SoloWealthDB,
  updates: CategoryCleanupUpdate[]
) => {
  const uniqueUpdates = new Map<number, number>();

  updates.forEach(update => {
    uniqueUpdates.set(update.expenseId, update.categoryId);
  });

  await database.transaction('rw', database.expenses, async () => {
    for (const [expenseId, categoryId] of uniqueUpdates.entries()) {
      await database.expenses.update(expenseId, { categoryId });
    }
  });
};
