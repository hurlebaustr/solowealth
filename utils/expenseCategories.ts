import type { SoloWealthDB } from '../db';
import type { Category } from '../types';

export const APPROVED_EXPENSE_CATEGORY_NAMES = [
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
] as const;

export const MISCELLANEOUS_EXPENSE_CATEGORY_NAME = 'Miscellaneous Buffer';

export const LEGACY_EXPENSE_CATEGORY_RENAMES: Record<string, string> = {
  Water: 'Water Trash Sewage',
  'Rent/Mortgage': 'Rent',
  Food: 'Groceries',
  Utilities: 'Electricity',
  Gas: 'Truck Gas',
  Recurring: 'Subscriptions',
  Other: 'Miscellaneous Buffer',
  'Restaurants/Cafes': 'Restaurants & Cafés',
  'Shopping & Household': 'Household Supplies',
  'Phone & Utilities': 'Phone',
  'Gifts & Transfers': 'Gifts',
  'Travel & Events': 'Travel',
};

export interface ExpenseCategoryNormalizationPlan {
  categoryIdReplacements: Map<number, number>;
  categoryIdsToDelete: number[];
}

type ExpenseCategoryCanonicalizationUpdate = {
  id: number;
  changes: Pick<Category, 'name' | 'isSystem'>;
};

const normalizeCategoryName = (name: string) => name
  .trim()
  .toLowerCase()
  .replace(/\s*\/\s*/g, '/')
  .replace(/\s*&\s*/g, '&')
  .replace(/\s+/g, ' ');

const approvedExpenseCategoryByKey = new Map(
  APPROVED_EXPENSE_CATEGORY_NAMES.map(name => [normalizeCategoryName(name), name])
);

const legacyExpenseCategoryRenameByKey = new Map(
  Object.entries(LEGACY_EXPENSE_CATEGORY_RENAMES).map(([from, to]) => [normalizeCategoryName(from), to])
);

export const getApprovedExpenseCategoryName = (name: string) => {
  return approvedExpenseCategoryByKey.get(normalizeCategoryName(name));
};

export const getExpenseCategoryReplacementName = (name: string) => {
  return getApprovedExpenseCategoryName(name)
    || legacyExpenseCategoryRenameByKey.get(normalizeCategoryName(name))
    || MISCELLANEOUS_EXPENSE_CATEGORY_NAME;
};

export const buildMissingApprovedExpenseCategories = (categories: Category[]) => {
  const existingNames = new Set(
    categories
      .filter(category => category.type === 'expense')
      .map(category => normalizeCategoryName(category.name))
  );

  return APPROVED_EXPENSE_CATEGORY_NAMES
    .filter(name => !existingNames.has(normalizeCategoryName(name)))
    .map(name => ({ name, type: 'expense' as const, isSystem: true }));
};

const buildApprovedExpenseCategoryCanonicalizationUpdates = (
  categories: Category[],
  categoryIdsToDelete: number[]
): ExpenseCategoryCanonicalizationUpdate[] => {
  const categoryIdDeleteSet = new Set(categoryIdsToDelete);

  return categories.flatMap(category => {
    if (category.type !== 'expense' || typeof category.id !== 'number' || categoryIdDeleteSet.has(category.id)) {
      return [];
    }

    const canonicalName = getApprovedExpenseCategoryName(category.name);
    if (!canonicalName || (category.name === canonicalName && category.isSystem === true)) {
      return [];
    }

    return [{
      id: category.id,
      changes: { name: canonicalName, isSystem: true },
    }];
  });
};

export const buildExpenseCategoryNormalizationPlan = (categories: Category[]): ExpenseCategoryNormalizationPlan => {
  const expenseCategories = categories
    .filter(category => category.type === 'expense' && typeof category.id === 'number')
    .sort((a, b) => (a.id || 0) - (b.id || 0));

  const keeperByName = new Map<string, Category>();

  for (const approvedName of APPROVED_EXPENSE_CATEGORY_NAMES) {
    const approvedKey = normalizeCategoryName(approvedName);
    const keeper = expenseCategories.find(category => normalizeCategoryName(category.name) === approvedKey);
    if (keeper) {
      keeperByName.set(approvedKey, keeper);
    }
  }

  const categoryIdReplacements = new Map<number, number>();
  const categoryIdsToDelete: number[] = [];

  for (const category of expenseCategories) {
    if (!category.id) continue;

    const replacementName = getExpenseCategoryReplacementName(category.name);
    const replacement = keeperByName.get(normalizeCategoryName(replacementName));

    if (!replacement?.id) continue;

    if (category.id !== replacement.id) {
      categoryIdReplacements.set(category.id, replacement.id);
      categoryIdsToDelete.push(category.id);
    }
  }

  return {
    categoryIdReplacements,
    categoryIdsToDelete: Array.from(new Set(categoryIdsToDelete)),
  };
};

export const ensureApprovedExpenseCategoriesForDb = async (database: SoloWealthDB) => {
  const existingCategories = await database.categories.where('type').equals('expense').toArray();
  const missingCategories = buildMissingApprovedExpenseCategories(existingCategories);

  if (missingCategories.length > 0) {
    await database.categories.bulkAdd(missingCategories);
  }
};

export const PRACTICAL_EXPENSE_CATEGORY_NAMES = APPROVED_EXPENSE_CATEGORY_NAMES;
export const buildMissingPracticalExpenseCategories = buildMissingApprovedExpenseCategories;
export const ensurePracticalExpenseCategoriesForDb = ensureApprovedExpenseCategoriesForDb;

export const normalizeApprovedExpenseCategoriesForDb = async (database: SoloWealthDB) => {
  await database.transaction(
    'rw',
    database.categories,
    database.expenses,
    database.recurringRules,
    database.budgetLimits,
    async () => {
      await ensureApprovedExpenseCategoriesForDb(database);
      const categories = await database.categories.toArray();
      const normalizationPlan = buildExpenseCategoryNormalizationPlan(categories);
      const canonicalizationUpdates = buildApprovedExpenseCategoryCanonicalizationUpdates(
        categories,
        normalizationPlan.categoryIdsToDelete
      );

      for (const [fromCategoryId, toCategoryId] of normalizationPlan.categoryIdReplacements.entries()) {
        await database.expenses.where('categoryId').equals(fromCategoryId).modify({ categoryId: toCategoryId });
        await database.recurringRules.toCollection().modify(rule => {
          if (rule.type === 'expense' && rule.categoryId === fromCategoryId) {
            rule.categoryId = toCategoryId;
          }
        });
        await database.budgetLimits.where('categoryId').equals(fromCategoryId).modify({ categoryId: toCategoryId });
      }

      if (normalizationPlan.categoryIdsToDelete.length > 0) {
        await database.categories.bulkDelete(normalizationPlan.categoryIdsToDelete);
      }

      for (const update of canonicalizationUpdates) {
        await database.categories.update(update.id, update.changes);
      }
    }
  );
};
