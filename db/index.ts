
import Dexie, { Table } from 'dexie';
import {
  Category,
  Expense,
  Income,
  BudgetLimit,
  RecurringRule,
  Stock,
  Asset,
  SavingsGoal,
  NetWorthSnapshot,
  AppSettings,
  RecurringInstanceLog,
  BrokerageAccount,
} from '../types';
import {
  DEFAULT_BROKERAGE_ACCOUNT_SUBTITLE,
  DEFAULT_BROKERAGE_ACCOUNT_TITLE,
} from '../utils/personalization';
import {
  buildExpenseCategoryNormalizationPlan,
  buildMissingApprovedExpenseCategories,
  getApprovedExpenseCategoryName,
} from '../utils/expenseCategories';

export class SoloWealthDB extends Dexie {
  categories!: Table<Category>;
  expenses!: Table<Expense>;
  income!: Table<Income>;
  budgetLimits!: Table<BudgetLimit>;
  recurringRules!: Table<RecurringRule>;
  stocks!: Table<Stock>;
  assets!: Table<Asset>;
  savingsGoals!: Table<SavingsGoal>;
  netWorthSnapshots!: Table<NetWorthSnapshot>;
  settings!: Table<AppSettings>;
  recurringInstanceLogs!: Table<RecurringInstanceLog, string>;
  brokerageAccounts!: Table<BrokerageAccount>;

  constructor(name = 'SoloWealthDB') {
    super(name);

    // Version 1
    (this as any).version(1).stores({
      categories: '++id, name, type',
      expenses: '++id, date, categoryId, recurringInstanceKey',
      income: '++id, date, sourceName, recurringInstanceKey',
      budgetLimits: '++id, categoryId',
      recurringRules: '++id, type, enabled',
      stocks: '++id, ticker',
      assets: '++id, type',
      netWorthSnapshots: '++id, monthKey',
      settings: '++id'
    });

    // Version 2: Preserve legacy data while adding the standard category set
    (this as any).version(2).stores({
      categories: '++id, name, type',
      expenses: '++id, date, categoryId, recurringInstanceKey',
      income: '++id, date, sourceName, recurringInstanceKey',
      budgetLimits: '++id, categoryId',
      recurringRules: '++id, type, enabled',
      stocks: '++id, ticker',
      assets: '++id, type',
      netWorthSnapshots: '++id, monthKey',
      settings: '++id'
    }).upgrade(async (tx: any) => {
      const existingCategories = await tx.table('categories').toArray();
      const existingKeys = new Set(existingCategories.map((category: any) => `${category.name}|${category.type}`));

      const newCategoriesData = [
        { name: 'Rent/Mortgage', type: 'expense', isSystem: true },
        { name: 'Food', type: 'expense', isSystem: true },
        { name: 'Utilities', type: 'expense', isSystem: true },
        { name: 'Gas', type: 'expense', isSystem: true },
        { name: 'Recurring', type: 'expense', isSystem: true },
        { name: 'Other', type: 'expense', isSystem: true },
        { name: 'Salary', type: 'income', isSystem: true },
        { name: 'Freelance', type: 'income', isSystem: true },
        { name: 'Investments', type: 'income', isSystem: true },
      ];

      const missingSystemCategories = newCategoriesData.filter((category) => {
        return !existingKeys.has(`${category.name}|${category.type}`);
      });

      if (missingSystemCategories.length > 0) {
        await tx.table('categories').bulkAdd(missingSystemCategories);
      }
    });

    // Version 3: Add Savings Goals
    (this as any).version(3).stores({
      categories: '++id, name, type',
      expenses: '++id, date, categoryId, recurringInstanceKey',
      income: '++id, date, sourceName, recurringInstanceKey',
      budgetLimits: '++id, categoryId',
      recurringRules: '++id, type, enabled',
      stocks: '++id, ticker',
      assets: '++id, type',
      savingsGoals: '++id',
      netWorthSnapshots: '++id, monthKey',
      settings: '++id'
    });

    // Version 4: Payment Method support
    (this as any).version(4).stores({
      categories: '++id, name, type',
      expenses: '++id, date, categoryId, recurringInstanceKey, paymentMethod',
      income: '++id, date, sourceName, recurringInstanceKey',
      budgetLimits: '++id, categoryId',
      recurringRules: '++id, type, enabled, paymentMethod',
      stocks: '++id, ticker',
      assets: '++id, type',
      savingsGoals: '++id',
      netWorthSnapshots: '++id, monthKey',
      settings: '++id'
    });

    // Version 5: Daily Net Worth support
    (this as any).version(5).stores({
      categories: '++id, name, type',
      expenses: '++id, date, categoryId, recurringInstanceKey, paymentMethod',
      income: '++id, date, sourceName, recurringInstanceKey',
      budgetLimits: '++id, categoryId',
      recurringRules: '++id, type, enabled, paymentMethod',
      stocks: '++id, ticker',
      assets: '++id, type',
      savingsGoals: '++id',
      netWorthSnapshots: '++id, monthKey, date',
      settings: '++id'
    }).upgrade(async (tx: any) => {
       await tx.table('netWorthSnapshots').toCollection().modify((s: any) => {
          if (!s.date) {
             s.date = s.createdAt ? s.createdAt.split('T')[0] : (s.monthKey ? `${s.monthKey}-01` : new Date().toISOString().split('T')[0]);
          }
       });
    });

    // Version 6: Backfill Money Market in Snapshots
    (this as any).version(6).stores({
      categories: '++id, name, type',
      expenses: '++id, date, categoryId, recurringInstanceKey, paymentMethod',
      income: '++id, date, sourceName, recurringInstanceKey',
      budgetLimits: '++id, categoryId',
      recurringRules: '++id, type, enabled, paymentMethod',
      stocks: '++id, ticker',
      assets: '++id, type',
      savingsGoals: '++id',
      netWorthSnapshots: '++id, monthKey, date',
      settings: '++id'
    }).upgrade(async (tx: any) => {
       const settings = await tx.table('settings').orderBy('id').first();
       if (!settings) return;

       const mm = settings.moneyMarketBalance || 0;
       const cash = settings.cashBalance || 0;
       const check = settings.checkingBalance || 0;
       const emerg = settings.emergencyFundBalance || 0;
       const totalLiquid = mm + cash + check + emerg;

       // Calculate current ratio of Money Market to Total Cash
       const ratio = totalLiquid > 0 ? mm / totalLiquid : 0;

       await tx.table('netWorthSnapshots').toCollection().modify((s: any) => {
          // Only backfill if moneyMarket is missing or 0, AND we have a ratio to apply
          if ((s.moneyMarket === undefined || s.moneyMarket === 0) && s.cash > 0 && ratio > 0) {
             s.moneyMarket = parseFloat((s.cash * ratio).toFixed(2));
          } else if (s.moneyMarket === undefined) {
             s.moneyMarket = 0;
          }
       });
    });

    // Version 7: Safer recurring generation, monthly budget overrides, and editable brokerage labels
    (this as any).version(7).stores({
      categories: '++id, name, type',
      expenses: '++id, date, categoryId, recurringInstanceKey, paymentMethod',
      income: '++id, date, sourceName, recurringInstanceKey',
      budgetLimits: '++id, categoryId, monthKey, [categoryId+monthKey]',
      recurringRules: '++id, type, enabled, paymentMethod',
      recurringInstanceLogs: '&instanceKey, ruleId, monthKey, type',
      stocks: '++id, ticker',
      assets: '++id, type',
      savingsGoals: '++id',
      netWorthSnapshots: '++id, monthKey, date',
      settings: '++id'
    }).upgrade(async (tx: any) => {
      const settings = await tx.table('settings').orderBy('id').first();

      if (!settings) {
        await tx.table('settings').add({
          cashBalance: 0,
          checkingBalance: 0,
          moneyMarketBalance: 0,
          emergencyFundBalance: 0,
          currency: 'USD',
          brokerageAccountTitle: DEFAULT_BROKERAGE_ACCOUNT_TITLE,
          brokerageAccountSubtitle: DEFAULT_BROKERAGE_ACCOUNT_SUBTITLE,
        });
        return;
      }

      await tx.table('settings').update(settings.id, {
        brokerageAccountTitle: settings.brokerageAccountTitle || DEFAULT_BROKERAGE_ACCOUNT_TITLE,
        brokerageAccountSubtitle: settings.brokerageAccountSubtitle || DEFAULT_BROKERAGE_ACCOUNT_SUBTITLE,
      });
    });

    // Version 8: Normalize recurring expenses to month-start scheduling
    (this as any).version(8).stores({
      categories: '++id, name, type',
      expenses: '++id, date, categoryId, recurringInstanceKey, paymentMethod',
      income: '++id, date, sourceName, recurringInstanceKey',
      budgetLimits: '++id, categoryId, monthKey, [categoryId+monthKey]',
      recurringRules: '++id, type, enabled, paymentMethod',
      recurringInstanceLogs: '&instanceKey, ruleId, monthKey, type',
      stocks: '++id, ticker',
      assets: '++id, type',
      savingsGoals: '++id',
      netWorthSnapshots: '++id, monthKey, date',
      settings: '++id'
    }).upgrade(async (tx: any) => {
      const recurringRules = await tx.table('recurringRules').toArray();

      await Promise.all(
        recurringRules
          .filter((rule: RecurringRule) => rule.type === 'expense' && rule.dayOfMonth !== 1)
          .map((rule: RecurringRule) => tx.table('recurringRules').update(rule.id, { dayOfMonth: 1 }))
      );
    });

    // Version 9: Rename legacy Visa payment methods to Chase for expenses and recurring rules
    (this as any).version(9).stores({
      categories: '++id, name, type',
      expenses: '++id, date, categoryId, recurringInstanceKey, paymentMethod',
      income: '++id, date, sourceName, recurringInstanceKey',
      budgetLimits: '++id, categoryId, monthKey, [categoryId+monthKey]',
      recurringRules: '++id, type, enabled, paymentMethod',
      recurringInstanceLogs: '&instanceKey, ruleId, monthKey, type',
      stocks: '++id, ticker',
      assets: '++id, type',
      savingsGoals: '++id',
      netWorthSnapshots: '++id, monthKey, date',
      settings: '++id'
    }).upgrade(async (tx: any) => {
      await tx.table('expenses').where('paymentMethod').equals('Visa').modify((expense: any) => {
        expense.paymentMethod = 'Chase';
      });

      await tx.table('recurringRules').where('paymentMethod').equals('Visa').modify((rule: any) => {
        rule.paymentMethod = 'Chase';
      });
    });

    // Version 10: Multiple brokerage accounts for positions
    (this as any).version(10).stores({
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
      const existingAccounts = await tx.table('brokerageAccounts').toArray();
      if (existingAccounts.length > 0) return;

      const settings = await tx.table('settings').orderBy('id').first();
      const accountId = await tx.table('brokerageAccounts').add({
        title: settings?.brokerageAccountTitle || DEFAULT_BROKERAGE_ACCOUNT_TITLE,
        subtitle: settings?.brokerageAccountSubtitle || DEFAULT_BROKERAGE_ACCOUNT_SUBTITLE,
        cashBalance: settings?.moneyMarketBalance || 0,
        sortOrder: 0,
        createdAt: new Date().toISOString(),
      });

      await tx.table('stocks').toCollection().modify((stock: any) => {
        if (!stock.accountId) {
          stock.accountId = accountId;
        }
      });
    });

    // Version 11: Add approved expense categories without rewriting history
    (this as any).version(11).stores({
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
      const existingCategories = await tx.table('categories').toArray();
      const missingCategories = buildMissingApprovedExpenseCategories(existingCategories);

      if (missingCategories.length > 0) {
        await tx.table('categories').bulkAdd(missingCategories);
      }
    });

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
      const categoryIdDeleteSet = new Set(normalizationPlan.categoryIdsToDelete);

      for (const [fromCategoryId, toCategoryId] of normalizationPlan.categoryIdReplacements.entries()) {
        await tx.table('expenses').where('categoryId').equals(fromCategoryId).modify({ categoryId: toCategoryId });
        await tx.table('recurringRules').toCollection().modify((rule: any) => {
          if (rule.type === 'expense' && rule.categoryId === fromCategoryId) {
            rule.categoryId = toCategoryId;
          }
        });
        await tx.table('budgetLimits').where('categoryId').equals(fromCategoryId).modify({ categoryId: toCategoryId });
      }

      if (normalizationPlan.categoryIdsToDelete.length > 0) {
        await categoriesTable.bulkDelete(normalizationPlan.categoryIdsToDelete);
      }

      for (const category of refreshedCategories) {
        if (category.type !== 'expense' || typeof category.id !== 'number' || categoryIdDeleteSet.has(category.id)) {
          continue;
        }

        const canonicalName = getApprovedExpenseCategoryName(category.name);
        if (canonicalName && (category.name !== canonicalName || category.isSystem !== true)) {
          await categoriesTable.update(category.id, { name: canonicalName, isSystem: true });
        }
      }
    });

    // Version 13: Rename Water to Water Trash Sewage
    (this as any).version(13).stores({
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
      await tx.table('categories')
        .where('type').equals('expense')
        .and((category: any) => category.name === 'Water')
        .modify({ name: 'Water Trash Sewage', isSystem: true });
    });
  }
}

export const db = new SoloWealthDB();

(db as any).on('populate', async () => {
  await db.settings.add({
    cashBalance: 0,
    checkingBalance: 0,
    moneyMarketBalance: 0,
    emergencyFundBalance: 0,
    currency: 'USD',
    brokerageAccountTitle: DEFAULT_BROKERAGE_ACCOUNT_TITLE,
    brokerageAccountSubtitle: DEFAULT_BROKERAGE_ACCOUNT_SUBTITLE,
  });

  await db.categories.bulkAdd([
    ...buildMissingApprovedExpenseCategories([]),
    { name: 'Salary', type: 'income', isSystem: true },
    { name: 'Freelance', type: 'income', isSystem: true },
    { name: 'Investments', type: 'income', isSystem: true },
  ]);
});
