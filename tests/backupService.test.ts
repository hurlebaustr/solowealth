import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { SoloWealthDB } from '../db';
import {
  buildExpensesCsv,
  prepareBackupImport,
  restoreDatabaseFromBackup,
} from '../services/backupService';

const createTestDb = async (name: string) => {
  const database = new SoloWealthDB(name);
  await database.open();
  return database;
};

describe('backupService', () => {
  it('rejects malformed backups without touching current data', async () => {
    const database = await createTestDb(`backup-invalid-${crypto.randomUUID()}`);
    try {
      await database.expenses.add({
        date: '2026-03-10',
        categoryId: 1,
        merchantName: 'Grocer',
        amount: 42,
      });
      const beforeCount = await database.expenses.count();

      expect(() => prepareBackupImport({ settings: [] })).toThrow();

      expect(await database.expenses.count()).toBe(beforeCount);
    } finally {
      await database.delete();
    }
  });

  it('restores all tables transactionally', async () => {
    const database = await createTestDb(`backup-transaction-${crypto.randomUUID()}`);
    try {
      await database.expenses.add({
        date: '2026-03-10',
        categoryId: 1,
        merchantName: 'Before Restore',
        amount: 42,
      });

      const prepared = prepareBackupImport({
        settings: [{ id: 1, cashBalance: 10, currency: 'USD' }],
        categories: [{ id: 1, name: 'Food', type: 'expense' }],
        expenses: [],
        income: [],
        budgetLimits: [],
        recurringRules: [],
        stocks: [],
        assets: [],
        savingsGoals: [],
        netWorthSnapshots: [],
        recurringInstanceLogs: [
          { instanceKey: 'dup-key', ruleId: 1, monthKey: '2026-03', type: 'expense', createdAt: '2026-03-01T00:00:00.000Z' },
          { instanceKey: 'dup-key', ruleId: 2, monthKey: '2026-03', type: 'expense', createdAt: '2026-03-01T00:00:00.000Z' },
        ],
      });

      await expect(restoreDatabaseFromBackup(database, prepared)).rejects.toThrow();

      const expenses = await database.expenses.toArray();
      expect(expenses).toHaveLength(1);
      expect(expenses[0].merchantName).toBe('Before Restore');
    } finally {
      await database.delete();
    }
  });

  it('escapes CSV values that contain commas, quotes, and newlines', () => {
    const csv = buildExpensesCsv([
      {
        date: '2026-03-10',
        merchantName: 'Trader, Joe\'s',
        amount: 19.5,
        description: 'He said "hello"\nSecond line',
      },
    ]);

    expect(csv).toContain(`"Trader, Joe's"`);
    expect(csv).toContain('"He said ""hello""\nSecond line"');
  });
});
