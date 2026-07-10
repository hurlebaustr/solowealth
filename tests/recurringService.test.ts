import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { SoloWealthDB } from '../db';
import {
  processRecurringTransactionsForDb,
  updateRecurringExpenseRuleForDb,
} from '../services/recurringService';

const createTestDb = async (name: string) => {
  const database = new SoloWealthDB(name);
  await database.open();
  return database;
};

describe('processRecurringTransactionsForDb', () => {
  it('only generates one transaction when the same month is processed concurrently', async () => {
    const database = await createTestDb(`recurring-idempotent-${crypto.randomUUID()}`);
    try {
      const ruleId = await database.recurringRules.add({
        type: 'expense',
        name: 'Rent',
        amount: 1200,
        categoryId: 1,
        merchantName: 'Landlord',
        dayOfMonth: 15,
        startDate: '2026-03-01',
        enabled: true,
      });

      await Promise.all([
        processRecurringTransactionsForDb(database, '2026-03'),
        processRecurringTransactionsForDb(database, '2026-03'),
      ]);

      const expenses = await database.expenses.toArray();
      const logs = await database.recurringInstanceLogs.toArray();

      expect(expenses).toHaveLength(1);
      expect(expenses[0].date).toBe('2026-03-01');
      expect(expenses[0].recurringInstanceKey).toBe(`${ruleId}-2026-03`);
      expect(logs).toHaveLength(1);
    } finally {
      await database.delete();
    }
  });

  it('normalizes recurring expenses to the first day of the month', async () => {
    const database = await createTestDb(`recurring-month-start-${crypto.randomUUID()}`);
    try {
      await database.recurringRules.add({
        type: 'expense',
        name: 'Gym Membership',
        amount: 25,
        categoryId: 1,
        merchantName: 'Gym',
        dayOfMonth: 28,
        startDate: '2026-02-01',
        enabled: true,
      });

      await processRecurringTransactionsForDb(database, '2026-02');

      const expenses = await database.expenses.toArray();
      expect(expenses).toHaveLength(1);
      expect(expenses[0].date).toBe('2026-02-01');
    } finally {
      await database.delete();
    }
  });

  it('backfills a recurring instance log when a generated expense already exists', async () => {
    const database = await createTestDb(`recurring-backfill-log-${crypto.randomUUID()}`);
    try {
      const ruleId = await database.recurringRules.add({
        type: 'expense',
        name: 'Internet',
        amount: 80,
        categoryId: 1,
        merchantName: 'ISP',
        dayOfMonth: 1,
        startDate: '2026-03-01',
        enabled: true,
      });

      await database.expenses.add({
        date: '2026-03-01',
        categoryId: 1,
        merchantName: 'ISP',
        amount: 80,
        description: 'Recurring: Internet',
        paymentMethod: 'Debit',
        recurringInstanceKey: `${ruleId}-2026-03`,
      });

      await processRecurringTransactionsForDb(database, '2026-03');

      const expenses = await database.expenses.toArray();
      const logs = await database.recurringInstanceLogs.toArray();

      expect(expenses).toHaveLength(1);
      expect(logs).toHaveLength(1);
      expect(logs[0].instanceKey).toBe(`${ruleId}-2026-03`);
    } finally {
      await database.delete();
    }
  });
});

describe('updateRecurringExpenseRuleForDb', () => {
  it('updates the editable fields for a subscription rule', async () => {
    const database = await createTestDb(`recurring-edit-rule-${crypto.randomUUID()}`);
    try {
      const ruleId = await database.recurringRules.add({
        type: 'expense',
        name: 'Old Streaming',
        amount: 9.99,
        categoryId: 1,
        merchantName: 'Old Stream',
        paymentMethod: 'Debit',
        dayOfMonth: 1,
        startDate: '2026-01-01',
        enabled: true,
      });

      await updateRecurringExpenseRuleForDb(database, ruleId, {
        name: 'New Streaming',
        amount: 14.99,
        categoryId: 2,
        merchantName: 'New Stream',
        paymentMethod: 'Chase',
        startDate: '2026-02-01',
      });

      const rule = await database.recurringRules.get(ruleId);
      expect(rule).toMatchObject({
        type: 'expense',
        name: 'New Streaming',
        amount: 14.99,
        categoryId: 2,
        merchantName: 'New Stream',
        paymentMethod: 'Chase',
        dayOfMonth: 1,
        startDate: '2026-02-01',
        enabled: true,
      });
    } finally {
      await database.delete();
    }
  });
});
