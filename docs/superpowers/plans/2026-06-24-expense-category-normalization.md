# Expense Category Normalization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace expense categories with the approved list only, preserve existing expense history, and leave income categories unchanged.

**Architecture:** Move the approved expense category list and normalization rules into `utils/expenseCategories.ts` as the source of truth. Add a Dexie version upgrade that creates approved categories, remaps references from old expense categories to approved categories, then deletes non-approved expense categories. Update expense insights, cleanup UI text, budget plan labels, and tests to use the approved names.

**Tech Stack:** React 19, TypeScript, Vite, Dexie, fake-indexeddb, Vitest.

---

## File Structure

- Modify: `utils/expenseCategories.ts`
  - Owns approved expense category names, legacy-to-approved mapping, missing-category creation, and database normalization.
- Modify: `db/index.ts`
  - Imports the approved category utilities, adds Dexie version 12 migration, and updates fresh database seeding.
- Modify: `utils/expenseInsights.ts`
  - Updates merchant and description category suggestions to approved category names and treats `Miscellaneous Buffer` as the catch-all category.
- Modify: `pages/Expenses.tsx`
  - Updates the cleanup flow from `Other` wording to `Miscellaneous Buffer` wording.
- Modify: `utils/budgets.ts`
  - Renames budget plan labels and aliases so displayed categories match approved names while preserving current monthly totals.
- Modify: `tests/expenseInsights.test.ts`
  - Adds utility and database normalization coverage, updates suggestion and catch-all assertions.
- Modify: `tests/budgetAndGoals.test.ts`
  - Updates budget plan expectations for approved labels and preserved totals.
- Run only if Git becomes available: commit the spec and implementation plan before code changes, then commit each completed task.

---

### Task 1: Write Category Normalization Tests

**Files:**
- Modify: `tests/expenseInsights.test.ts`
- Test: `tests/expenseInsights.test.ts`

- [ ] **Step 1: Update imports for the new category utilities**

Replace the existing `expenseCategories` import with:

```ts
import {
  APPROVED_EXPENSE_CATEGORY_NAMES,
  buildExpenseCategoryNormalizationPlan,
  ensureApprovedExpenseCategoriesForDb,
  normalizeApprovedExpenseCategoriesForDb,
} from '../utils/expenseCategories';
```

- [ ] **Step 2: Update the local test categories to approved names**

Replace the `categories` fixture with:

```ts
const categories: Category[] = [
  { id: 1, name: 'Miscellaneous Buffer', type: 'expense' },
  { id: 2, name: 'Groceries', type: 'expense' },
  { id: 3, name: 'Restaurants & Cafés', type: 'expense' },
  { id: 4, name: 'Travel', type: 'expense' },
  { id: 5, name: 'Household Supplies', type: 'expense' },
];
```

- [ ] **Step 3: Update catch-all summary expectations**

In `summarizes category totals and percentages for a month`, expect:

```ts
expect(summaries).toEqual([
  expect.objectContaining({ categoryId: 1, name: 'Miscellaneous Buffer', total: 75, percent: 75, count: 1, isOther: true }),
  expect.objectContaining({ categoryId: 2, name: 'Groceries', total: 25, percent: 25, count: 1, isOther: false }),
]);
```

- [ ] **Step 4: Update grouped ledger expectation**

In `groups ledger rows by category, date, or one flat list`, expect:

```ts
expect(groupLedgerExpenses(expenses, categories, 'category').map(group => group.title)).toEqual(['Groceries', 'Miscellaneous Buffer']);
```

- [ ] **Step 5: Update suggestion target categories**

Replace the `targetCategories` setup and final assertions in `suggests cleanup categories with description rules taking precedence` with:

```ts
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
```

- [ ] **Step 6: Replace the practical category test with approved category coverage**

Replace `adds practical expense categories once` with:

```ts
it('adds approved expense categories once', async () => {
  const database = await createTestDb(`expense-categories-${crypto.randomUUID()}`);
  try {
    await ensureApprovedExpenseCategoriesForDb(database);
    await ensureApprovedExpenseCategoriesForDb(database);

    const categoryNames = (await database.categories.where('type').equals('expense').toArray()).map(category => category.name);
    expect(APPROVED_EXPENSE_CATEGORY_NAMES).toEqual([
      'Rent',
      'Water',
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
  } finally {
    await database.delete();
  }
});
```

- [ ] **Step 7: Add a pure normalization plan test**

Append this test inside `describe('expense insights', () => { ... })`:

```ts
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
```

- [ ] **Step 8: Add a database normalization test**

Append this test inside `describe('expense insights', () => { ... })`:

```ts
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

    expect((await database.expenses.toArray())[0]).toMatchObject({
      categoryId: groceries?.id,
      merchantName: 'Metro Market',
      amount: 42,
      description: 'Weekly groceries',
      paymentMethod: 'Chase',
    });
    expect((await database.recurringRules.toArray())[0]).toMatchObject({
      categoryId: truckGas?.id,
      merchantName: 'Kwik Trip',
    });
    expect((await database.budgetLimits.toArray())[0]).toMatchObject({
      categoryId: miscellaneous?.id,
      monthlyLimit: 300,
    });
    expect(await database.categories.get(Number(salaryId))).toMatchObject({ name: 'Salary', type: 'income' });
  } finally {
    await database.delete();
  }
});
```

- [ ] **Step 9: Run the focused test and verify it fails before implementation**

Run:

```powershell
npm test -- tests/expenseInsights.test.ts
```

Expected: FAIL because the new exports and approved category behavior do not exist yet.

- [ ] **Step 10: Commit the failing tests when Git is available**

Run:

```powershell
git add tests/expenseInsights.test.ts docs/superpowers/specs/2026-06-24-expense-category-normalization-design.md docs/superpowers/plans/2026-06-24-expense-category-normalization.md
git commit -m "test: cover approved expense category normalization"
```

Expected: commit succeeds if Git is installed and available on PATH.

---

### Task 2: Implement Category Source Of Truth And Normalization

**Files:**
- Modify: `utils/expenseCategories.ts`
- Test: `tests/expenseInsights.test.ts`

- [ ] **Step 1: Replace `utils/expenseCategories.ts` with the approved category utility**

Use this complete file content:

```ts
import type { SoloWealthDB } from '../db';
import type { Category } from '../types';

export const APPROVED_EXPENSE_CATEGORY_NAMES = [
  'Rent',
  'Water',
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

const normalizeCategoryName = (name: string) => name.trim().toLowerCase();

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

      for (const [fromCategoryId, toCategoryId] of normalizationPlan.categoryIdReplacements.entries()) {
        await database.expenses.where('categoryId').equals(fromCategoryId).modify({ categoryId: toCategoryId });
        await database.recurringRules.where('categoryId').equals(fromCategoryId).modify({ categoryId: toCategoryId });
        await database.budgetLimits.where('categoryId').equals(fromCategoryId).modify({ categoryId: toCategoryId });
      }

      if (normalizationPlan.categoryIdsToDelete.length > 0) {
        await database.categories.bulkDelete(normalizationPlan.categoryIdsToDelete);
      }
    }
  );
};
```

- [ ] **Step 2: Run the focused test**

Run:

```powershell
npm test -- tests/expenseInsights.test.ts
```

Expected: The new category utility tests pass; tests that still rely on old suggestion names fail until later tasks are complete.

- [ ] **Step 3: Commit the utility when Git is available**

Run:

```powershell
git add utils/expenseCategories.ts tests/expenseInsights.test.ts
git commit -m "feat: add approved expense category normalization"
```

Expected: commit succeeds if Git is installed and available on PATH.

---

### Task 3: Wire Database Migration And Fresh Seed Data

**Files:**
- Modify: `db/index.ts`
- Test: `tests/expenseInsights.test.ts`

- [ ] **Step 1: Update imports in `db/index.ts`**

Replace:

```ts
import { buildMissingPracticalExpenseCategories } from '../utils/expenseCategories';
```

With:

```ts
import {
  buildExpenseCategoryNormalizationPlan,
  buildMissingApprovedExpenseCategories,
} from '../utils/expenseCategories';
```

- [ ] **Step 2: Update version 11 to use approved category helper**

Inside the version 11 upgrade, replace:

```ts
const missingCategories = buildMissingPracticalExpenseCategories(existingCategories);
```

With:

```ts
const missingCategories = buildMissingApprovedExpenseCategories(existingCategories);
```

- [ ] **Step 3: Add Dexie version 12 after version 11**

Add this block after the existing version 11 block:

```ts
    // Version 12: Normalize expense categories to the approved SoloWealth list
    (this as any).version(12).stores({
      categories: '++id, name, type',
      expenses: '++id, date, categoryId, recurringInstanceKey, paymentMethod',
      income: '++id, date, sourceName, recurringInstanceKey',
      budgetLimits: '++id, categoryId, monthKey, [categoryId+monthKey]',
      recurringRules: '++id, type, enabled, paymentMethod',
      recurringInstanceLogs: '&instanceKey, ruleId, monthKey, type',
      stocks: '++id, ticker, accountId',
      brokerageAccounts: '++id, sortOrder',
      assets: '++id, type',
      savingsGoals: '++id',
      netWorthSnapshots: '++id, monthKey, date',
      settings: '++id'
    }).upgrade(async (tx: any) => {
      const categoriesTable = tx.table('categories');
      const existingCategories = await categoriesTable.toArray();
      const missingCategories = buildMissingApprovedExpenseCategories(existingCategories);

      if (missingCategories.length > 0) {
        await categoriesTable.bulkAdd(missingCategories);
      }

      const refreshedCategories = await categoriesTable.toArray();
      const normalizationPlan = buildExpenseCategoryNormalizationPlan(refreshedCategories);

      for (const [fromCategoryId, toCategoryId] of normalizationPlan.categoryIdReplacements.entries()) {
        await tx.table('expenses').where('categoryId').equals(fromCategoryId).modify({ categoryId: toCategoryId });
        await tx.table('recurringRules').where('categoryId').equals(fromCategoryId).modify({ categoryId: toCategoryId });
        await tx.table('budgetLimits').where('categoryId').equals(fromCategoryId).modify({ categoryId: toCategoryId });
      }

      if (normalizationPlan.categoryIdsToDelete.length > 0) {
        await categoriesTable.bulkDelete(normalizationPlan.categoryIdsToDelete);
      }
    });
```

- [ ] **Step 4: Update fresh database expense seed data**

In the `populate` handler, replace the old expense seeds and spread call:

```ts
    { name: 'Rent/Mortgage', type: 'expense', isSystem: true },
    { name: 'Food', type: 'expense', isSystem: true },
    { name: 'Utilities', type: 'expense', isSystem: true },
    { name: 'Gas', type: 'expense', isSystem: true },
    { name: 'Recurring', type: 'expense', isSystem: true },
    { name: 'Other', type: 'expense', isSystem: true },
    ...buildMissingPracticalExpenseCategories([]),
```

With:

```ts
    ...buildMissingApprovedExpenseCategories([]),
```

- [ ] **Step 5: Run the focused database test**

Run:

```powershell
npm test -- tests/expenseInsights.test.ts
```

Expected: The database normalization test passes after the migration and seed changes.

- [ ] **Step 6: Commit database wiring when Git is available**

Run:

```powershell
git add db/index.ts utils/expenseCategories.ts tests/expenseInsights.test.ts
git commit -m "feat: normalize expense categories in database"
```

Expected: commit succeeds if Git is installed and available on PATH.

---

### Task 4: Update Expense Insights And Cleanup UI Wording

**Files:**
- Modify: `utils/expenseInsights.ts`
- Modify: `pages/Expenses.tsx`
- Test: `tests/expenseInsights.test.ts`

- [ ] **Step 1: Import the catch-all category constant in `utils/expenseInsights.ts`**

Add this import:

```ts
import { MISCELLANEOUS_EXPENSE_CATEGORY_NAME } from './expenseCategories';
```

- [ ] **Step 2: Update description and merchant rules to approved names**

Replace the rule constants with:

```ts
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
```

- [ ] **Step 3: Treat `Miscellaneous Buffer` as the highlighted catch-all**

Replace:

```ts
isOther: name.toLowerCase() === 'other',
```

With:

```ts
isOther: name.toLowerCase() === MISCELLANEOUS_EXPENSE_CATEGORY_NAME.toLowerCase(),
```

Replace:

```ts
if (a.title === 'Other') return 1;
if (b.title === 'Other') return -1;
```

With:

```ts
if (a.title === MISCELLANEOUS_EXPENSE_CATEGORY_NAME) return 1;
if (b.title === MISCELLANEOUS_EXPENSE_CATEGORY_NAME) return -1;
```

- [ ] **Step 4: Update cleanup category lookup in `pages/Expenses.tsx`**

Add this import:

```ts
import { MISCELLANEOUS_EXPENSE_CATEGORY_NAME } from '../utils/expenseCategories';
```

Replace:

```ts
const otherCategory = useMemo(() => {
  return categories?.find(category => category.type === 'expense' && category.name.toLowerCase() === 'other');
}, [categories]);
```

With:

```ts
const miscellaneousCategory = useMemo(() => {
  return categories?.find(
    category => category.type === 'expense'
      && category.name.toLowerCase() === MISCELLANEOUS_EXPENSE_CATEGORY_NAME.toLowerCase()
  );
}, [categories]);
```

- [ ] **Step 5: Replace `otherCategory` references**

Replace every `otherCategory` reference in `pages/Expenses.tsx` with `miscellaneousCategory`.

- [ ] **Step 6: Update cleanup text**

Replace these exact strings:

```ts
'Select at least one Other transaction and target category.'
`${updates.length} transaction${updates.length === 1 ? '' : 's'} moved out of Other. A safety backup was downloaded first.`
Review Other
Other Cleanup
No Other transactions in this month.
```

With:

```ts
'Select at least one Miscellaneous Buffer transaction and target category.'
`${updates.length} transaction${updates.length === 1 ? '' : 's'} moved out of Miscellaneous Buffer. A safety backup was downloaded first.`
Review Buffer
Miscellaneous Buffer Cleanup
No Miscellaneous Buffer transactions in this month.
```

- [ ] **Step 7: Run the focused tests**

Run:

```powershell
npm test -- tests/expenseInsights.test.ts
```

Expected: PASS for expense insights and category normalization tests.

- [ ] **Step 8: Commit insights and UI wording when Git is available**

Run:

```powershell
git add utils/expenseInsights.ts pages/Expenses.tsx tests/expenseInsights.test.ts
git commit -m "feat: use approved names in expense insights"
```

Expected: commit succeeds if Git is installed and available on PATH.

---

### Task 5: Update Budget Plan Labels And Tests

**Files:**
- Modify: `utils/budgets.ts`
- Modify: `tests/budgetAndGoals.test.ts`
- Test: `tests/budgetAndGoals.test.ts`

- [ ] **Step 1: Replace `LIFE_BUDGET_PLAN` with approved labels**

Use this array in `utils/budgets.ts`:

```ts
export const LIFE_BUDGET_PLAN: LifeBudgetPlanItem[] = [
  { id: 'rent', category: 'Rent', monthlyTarget: 1100, kind: 'expense', aliases: ['Rent/Mortgage'] },
  { id: 'electricity', category: 'Electricity', monthlyTarget: 175, kind: 'expense', aliases: ['Utilities', 'Phone & Utilities'] },
  { id: 'groceries', category: 'Groceries', monthlyTarget: 350, kind: 'expense', aliases: ['Food'] },
  { id: 'truck-gas', category: 'Truck Gas', monthlyTarget: 150, kind: 'expense', aliases: ['Gas'] },
  { id: 'truck-maintenance-repairs', category: 'Truck Maintenance & Repairs', monthlyTarget: 150, kind: 'saving' },
  { id: 'car-insurance', category: 'Car Insurance', monthlyTarget: 42, kind: 'saving' },
  { id: 'subscriptions', category: 'Subscriptions', monthlyTarget: 34.9, kind: 'expense', aliases: ['Recurring'] },
  { id: 'household-supplies', category: 'Household Supplies', monthlyTarget: 150, kind: 'expense', aliases: ['Shopping & Household', 'Other'] },
  { id: 'restaurants-cafes', category: 'Restaurants & Cafés', monthlyTarget: 400, kind: 'expense', aliases: ['Restaurants/Cafes', 'Bars & Entertainment', 'Travel & Events', 'Hobbies & Projects'] },
  { id: 'roth-ira-investing', category: 'Roth IRA / Investing', monthlyTarget: 1100, kind: 'saving', aliases: ['Roth IRA', 'Extra investing / house savings / brokerage'] },
  { id: 'emergency-fund', category: 'Emergency Fund', monthlyTarget: 350, kind: 'saving', aliases: ['Emergency fund / cash buffer'] },
  { id: 'miscellaneous-buffer', category: 'Miscellaneous Buffer', monthlyTarget: 300, kind: 'cushion', aliases: ['Leftover cushion'] },
];
```

- [ ] **Step 2: Update budget plan test expectations**

Replace the expected category and amount list in `tests/budgetAndGoals.test.ts` with:

```ts
expect(LIFE_BUDGET_PLAN.map(item => [item.category, item.monthlyTarget])).toEqual([
  ['Rent', 1100],
  ['Electricity', 175],
  ['Groceries', 350],
  ['Truck Gas', 150],
  ['Truck Maintenance & Repairs', 150],
  ['Car Insurance', 42],
  ['Subscriptions', 34.9],
  ['Household Supplies', 150],
  ['Restaurants & Cafés', 400],
  ['Roth IRA / Investing', 1100],
  ['Emergency Fund', 350],
  ['Miscellaneous Buffer', 300],
]);
```

Keep the existing total expectations:

```ts
expect(getLifeBudgetPlanTotal()).toBe(4301.9);
expect(getLifeBudgetPlanTotalByKind('expense')).toBe(2359.9);
expect(getLifeBudgetPlanTotalByKind('saving')).toBe(1642);
expect(getLifeBudgetPlanTotalByKind('cushion')).toBe(300);
```

- [ ] **Step 3: Run the budget test**

Run:

```powershell
npm test -- tests/budgetAndGoals.test.ts
```

Expected: PASS.

- [ ] **Step 4: Commit budget labels when Git is available**

Run:

```powershell
git add utils/budgets.ts tests/budgetAndGoals.test.ts
git commit -m "feat: align budget labels with approved categories"
```

Expected: commit succeeds if Git is installed and available on PATH.

---

### Task 6: Full Verification

**Files:**
- Verify: all modified files

- [ ] **Step 1: Search for removed expense category labels in source**

Run:

```powershell
rg -n "Rent/Mortgage|Restaurants/Cafes|Travel & Events|Shopping & Household|Phone & Utilities|Gifts & Transfers|\\bOther\\b|\\bFood\\b|\\bUtilities\\b|\\bGas\\b|\\bRecurring\\b" utils db pages tests
```

Expected: Any remaining matches are intentional aliases, backup/import test data, non-expense asset type values, or recurring wording that does not define an expense category.

- [ ] **Step 2: Run the full test suite**

Run:

```powershell
npm test
```

Expected: PASS.

- [ ] **Step 3: Build the app**

Run:

```powershell
npm run build
```

Expected: PASS with Vite build output and no TypeScript errors.

- [ ] **Step 4: Commit verification fixes when Git is available**

Run:

```powershell
git add utils db pages tests docs/superpowers/specs docs/superpowers/plans
git commit -m "feat: replace expense categories with approved list"
```

Expected: commit succeeds if Git is installed and available on PATH and there are uncommitted implementation changes.
