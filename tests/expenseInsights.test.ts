import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { SoloWealthDB } from '../db';
import type { Category, Expense } from '../types';
import {
  applyExpenseCategoryUpdatesForDb,
  calculateCategorySummaries,
  calculateDailyBurnRate,
  EXPENSE_SORT_LABELS,
  getDefaultLedgerSortDirection,
  getExpenseMonthRange,
  getLedgerGroupModeForSort,
  getLedgerSortDirectionLabel,
  groupLedgerExpenses,
  shouldShowLedgerSortDirection,
  shiftMonthKey,
  suggestExpenseCategory,
} from '../utils/expenseInsights';
import {
  APPROVED_EXPENSE_CATEGORY_NAMES,
  buildExpenseCategoryNormalizationPlan,
  ensureApprovedExpenseCategoriesForDb,
  normalizeApprovedExpenseCategoriesForDb,
} from '../utils/expenseCategories';

const categories: Category[] = [
  { id: 1, name: 'Miscellaneous Buffer', type: 'expense' },
  { id: 2, name: 'Groceries', type: 'expense' },
  { id: 3, name: 'Restaurants & Cafés', type: 'expense' },
  { id: 4, name: 'Travel', type: 'expense' },
  { id: 5, name: 'Household Supplies', type: 'expense' },
];

const createTestDb = async (name: string) => {
  const database = new SoloWealthDB(name);
  await database.open();
  return database;
};

describe('expense insights', () => {
  it('summarizes category totals and percentages for a month', () => {
    const expenses: Expense[] = [
      { id: 1, date: '2026-05-01', categoryId: 1, merchantName: 'Walmart', amount: 75 },
      { id: 2, date: '2026-05-02', categoryId: 2, merchantName: 'ALDI', amount: 25 },
    ];

    const summaries = calculateCategorySummaries(expenses, categories);

    expect(summaries).toEqual([
      expect.objectContaining({ categoryId: 1, name: 'Miscellaneous Buffer', total: 75, percent: 75, count: 1, isOther: true }),
      expect.objectContaining({ categoryId: 2, name: 'Groceries', total: 25, percent: 25, count: 1, isOther: false }),
    ]);
  });

  it('navigates months across year boundaries and reports actual month length', () => {
    expect(shiftMonthKey('2026-01', -1)).toBe('2025-12');
    expect(shiftMonthKey('2026-12', 1)).toBe('2027-01');
    expect(getExpenseMonthRange('2026-02')).toEqual({
      start: '2026-02-01',
      end: '2026-02-28',
      label: 'February 2026',
      dayCount: 28,
    });
    expect(getExpenseMonthRange('2024-02').dayCount).toBe(29);
  });

  it('calculates daily burn using the selected month day count', () => {
    expect(calculateDailyBurnRate(290, '2024-02')).toBe(10);
    expect(calculateDailyBurnRate(310, '2026-05')).toBe(10);
    expect(calculateDailyBurnRate(300, '2026-04')).toBe(10);
  });

  it('groups ledger rows by category, date, or one flat list', () => {
    const expenses: Expense[] = [
      { id: 1, date: '2026-05-02', categoryId: 2, merchantName: 'ALDI', amount: 10 },
      { id: 2, date: '2026-05-01', categoryId: 1, merchantName: 'Walmart', amount: 50 },
      { id: 3, date: '2026-05-01', categoryId: 2, merchantName: 'Metro', amount: 20 },
    ];

    expect(groupLedgerExpenses(expenses, categories, 'category').map(group => group.title)).toEqual(['Groceries', 'Miscellaneous Buffer']);
    expect(groupLedgerExpenses(expenses, categories, 'date').map(group => group.title)).toEqual(['May 02, 2026', 'May 01, 2026']);
    expect(groupLedgerExpenses(expenses, categories, 'list')).toEqual([
      expect.objectContaining({ key: 'all', title: 'All Transactions', total: 80, items: expenses }),
    ]);
  });

  it('respects ascending and descending date group direction', () => {
    const expenses: Expense[] = [
      { id: 1, date: '2026-05-02', categoryId: 2, merchantName: 'ALDI', amount: 10 },
      { id: 2, date: '2026-05-01', categoryId: 1, merchantName: 'Walmart', amount: 50 },
    ];

    expect(groupLedgerExpenses(expenses, categories, 'date', 'asc').map(group => group.title)).toEqual([
      'May 01, 2026',
      'May 02, 2026',
    ]);
    expect(groupLedgerExpenses(expenses, categories, 'date', 'desc').map(group => group.title)).toEqual([
      'May 02, 2026',
      'May 01, 2026',
    ]);
  });

  it('maps ledger sort choices to the matching grouped or flat presentation', () => {
    expect(getLedgerGroupModeForSort('category')).toBe('category');
    expect(getLedgerGroupModeForSort('date')).toBe('date');
    expect(getLedgerGroupModeForSort('merchantName')).toBe('list');
    expect(getLedgerGroupModeForSort('amount')).toBe('list');
  });

  it('uses price wording and sort direction labels for the side control', () => {
    expect(EXPENSE_SORT_LABELS.amount).toBe('Price');
    expect(getDefaultLedgerSortDirection('date')).toBe('desc');
    expect(getDefaultLedgerSortDirection('merchantName')).toBe('asc');
    expect(getDefaultLedgerSortDirection('amount')).toBe('desc');
    expect(shouldShowLedgerSortDirection('category')).toBe(false);
    expect(shouldShowLedgerSortDirection('date')).toBe(true);
    expect(getLedgerSortDirectionLabel('date', 'desc')).toBe('Newest first');
    expect(getLedgerSortDirectionLabel('date', 'asc')).toBe('Oldest first');
    expect(getLedgerSortDirectionLabel('merchantName', 'asc')).toBe('A to Z');
    expect(getLedgerSortDirectionLabel('merchantName', 'desc')).toBe('Z to A');
    expect(getLedgerSortDirectionLabel('amount', 'desc')).toBe('Highest to lowest');
    expect(getLedgerSortDirectionLabel('amount', 'asc')).toBe('Lowest to highest');
  });

  it('suggests cleanup categories with description rules taking precedence', () => {
    const targetCategories = [
      ...categories,
      { id: 6, name: 'Gifts', type: 'expense' as const },
    ];

    expect(suggestExpenseCategory(
      { date: '2026-05-01', categoryId: 1, merchantName: 'Metro Market', amount: 42 },
      targetCategories
    )?.name).toBe('Groceries');
    expect(suggestExpenseCategory(
      { date: '2026-05-01', categoryId: 1, merchantName: 'Metro Market', amount: 42, description: 'Birthday for mom' },
      targetCategories
    )?.name).toBe('Gifts');
    expect(suggestExpenseCategory(
      { date: '2026-05-01', categoryId: 1, merchantName: 'Target', amount: 83, description: 'Mexico' },
      targetCategories
    )?.name).toBe('Travel');
  });

  it('applies cleanup updates without changing purchase details', async () => {
    const database = await createTestDb(`expense-cleanup-${crypto.randomUUID()}`);
    try {
      await database.expenses.add({
        id: 10,
        date: '2026-05-09',
        categoryId: 1,
        merchantName: 'Walmart',
        amount: 568.2,
        description: 'TV and Mattress',
        paymentMethod: 'Chase',
        recurringInstanceKey: 'keep-this-key',
      });

      await applyExpenseCategoryUpdatesForDb(database, [{ expenseId: 10, categoryId: 5 }]);

      const expense = await database.expenses.get(10);
      expect(expense).toEqual({
        id: 10,
        date: '2026-05-09',
        categoryId: 5,
        merchantName: 'Walmart',
        amount: 568.2,
        description: 'TV and Mattress',
        paymentMethod: 'Chase',
        recurringInstanceKey: 'keep-this-key',
      });
    } finally {
      await database.delete();
    }
  });

  it('adds approved expense categories once', async () => {
    const database = await createTestDb(`expense-categories-${crypto.randomUUID()}`);
    try {
      await ensureApprovedExpenseCategoriesForDb(database);
      await ensureApprovedExpenseCategoriesForDb(database);

      const categoryNames = (await database.categories.where('type').equals('expense').toArray()).map(category => category.name);
      expect(APPROVED_EXPENSE_CATEGORY_NAMES).toEqual([
        'Rent',
        'Water Trash Sewage',
        'Electricity',
        'Wi-Fi',
        'Subscriptions',
        'Phone',
        'Truck Gas',
        'Car Insurance',
        'Truck Maintenance & Repairs',
        'Groceries',
        'Restaurants & Cafés',
        'Bars & Entertainment',
        'Hobbies & Projects',
        'Household Supplies',
        'Personal Care / Toiletries',
        'Medical / Copays / Prescriptions',
        'Clothing',
        'Gifts',
        'Travel',
        'Emergency Fund',
        'Roth IRA / Investing',
        'Future Truck / Major Purchases',
        'Miscellaneous Buffer',
      ]);

      for (const name of APPROVED_EXPENSE_CATEGORY_NAMES) {
        expect(categoryNames.filter(categoryName => categoryName === name)).toHaveLength(1);
      }
      expect([...categoryNames].sort()).toEqual([...APPROVED_EXPENSE_CATEGORY_NAMES].sort());
    } finally {
      await database.delete();
    }
  });

  it('plans legacy expense category remaps without changing income categories', () => {
    const plan = buildExpenseCategoryNormalizationPlan([
      { id: 1, name: 'Food', type: 'expense' },
      { id: 2, name: 'Groceries', type: 'expense' },
      { id: 3, name: 'Custom Catchall', type: 'expense' },
      { id: 4, name: 'Miscellaneous Buffer', type: 'expense' },
      { id: 5, name: 'Salary', type: 'income' },
    ]);

    expect(Array.from(plan.categoryIdReplacements.entries())).toEqual([
      [1, 2],
      [3, 4],
    ]);
    expect(plan.categoryIdsToDelete).toEqual([1, 3]);
  });

  it('normalizes expense categories and preserves linked records', async () => {
    const database = await createTestDb(`expense-category-normalize-${crypto.randomUUID()}`);
    try {
      const foodId = await database.categories.add({ name: 'Food', type: 'expense' });
      const gasId = await database.categories.add({ name: 'Gas', type: 'expense' });
      const customId = await database.categories.add({ name: 'Custom Catchall', type: 'expense' });
      const salaryId = await database.categories.add({ name: 'Salary', type: 'income' });

      await database.expenses.add({
        date: '2026-05-01',
        categoryId: Number(foodId),
        merchantName: 'Metro Market',
        amount: 42,
        description: 'Weekly groceries',
        paymentMethod: 'Chase',
      });
      await database.recurringRules.add({
        type: 'expense',
        name: 'Fuel',
        amount: 150,
        categoryId: Number(gasId),
        merchantName: 'Kwik Trip',
        dayOfMonth: 1,
        startDate: '2026-05-01',
        enabled: true,
      });
      await database.budgetLimits.add({
        categoryId: Number(customId),
        monthlyLimit: 300,
      });

      await normalizeApprovedExpenseCategoriesForDb(database);

      const allCategories = await database.categories.toArray();
      const expenseNames = allCategories.filter(category => category.type === 'expense').map(category => category.name).sort();
      const incomeNames = allCategories.filter(category => category.type === 'income').map(category => category.name);
      expect(expenseNames).toEqual([...APPROVED_EXPENSE_CATEGORY_NAMES].sort());
      expect(incomeNames).toContain('Salary');

      const groceries = allCategories.find(category => category.name === 'Groceries' && category.type === 'expense');
      const truckGas = allCategories.find(category => category.name === 'Truck Gas' && category.type === 'expense');
      const miscellaneous = allCategories.find(category => category.name === 'Miscellaneous Buffer' && category.type === 'expense');

      const persistedExpenses = await database.expenses.toArray();
      const persistedRecurringRules = await database.recurringRules.toArray();
      const persistedBudgetLimits = await database.budgetLimits.toArray();

      expect(persistedExpenses).toHaveLength(1);
      expect(persistedRecurringRules).toHaveLength(1);
      expect(persistedBudgetLimits).toHaveLength(1);
      expect(persistedExpenses[0]).toMatchObject({
        categoryId: groceries?.id,
        merchantName: 'Metro Market',
        amount: 42,
        description: 'Weekly groceries',
        paymentMethod: 'Chase',
      });
      expect(persistedRecurringRules[0]).toMatchObject({
        type: 'expense',
        name: 'Fuel',
        amount: 150,
        categoryId: truckGas?.id,
        merchantName: 'Kwik Trip',
        dayOfMonth: 1,
        startDate: '2026-05-01',
        enabled: true,
      });
      expect(persistedBudgetLimits[0]).toMatchObject({
        categoryId: miscellaneous?.id,
        monthlyLimit: 300,
      });
      expect(await database.categories.get(Number(salaryId))).toMatchObject({ name: 'Salary', type: 'income' });
    } finally {
      await database.delete();
    }
  });
});
