import { format } from 'date-fns';
import { SoloWealthDB } from '../db';

const REQUIRED_BACKUP_TABLES = ['settings', 'categories'] as const;
const OPTIONAL_BACKUP_TABLES = [
  'expenses',
  'income',
  'budgetLimits',
  'recurringRules',
  'stocks',
  'brokerageAccounts',
  'assets',
  'savingsGoals',
  'netWorthSnapshots',
  'recurringInstanceLogs',
] as const;

export const KNOWN_BACKUP_TABLES = [
  ...REQUIRED_BACKUP_TABLES,
  ...OPTIONAL_BACKUP_TABLES,
] as const;

type KnownBackupTable = (typeof KNOWN_BACKUP_TABLES)[number];
type BackupPayload = Record<KnownBackupTable, unknown[]>;
const DANGEROUS_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export interface PreparedBackupImport {
  data: BackupPayload;
  summary: {
    tables: Array<{ name: KnownBackupTable; count: number }>;
    totalRecords: number;
  };
}

const isObjectRecord = (value: unknown): value is Record<string, unknown> => {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
};

const hasDangerousObjectKey = (value: unknown): boolean => {
  if (Array.isArray(value)) {
    return value.some(hasDangerousObjectKey);
  }

  if (!isObjectRecord(value)) {
    return false;
  }

  return Object.entries(value).some(([key, nestedValue]) => {
    return DANGEROUS_OBJECT_KEYS.has(key) || hasDangerousObjectKey(nestedValue);
  });
};

export const exportDatabaseBackup = async (database: SoloWealthDB): Promise<Record<string, unknown[]>> => {
  const snapshot: Record<string, unknown[]> = {};

  for (const table of database.tables) {
    const rows = await table.toArray();

    if (table.name === 'settings') {
      snapshot[table.name] = rows.map((row: any) => {
        const { stockApiKey, ...safeSettings } = row;
        return safeSettings;
      });
    } else {
      snapshot[table.name] = rows;
    }
  }

  return snapshot;
};

export const downloadJsonFile = (filename: string, data: unknown) => {
  const dataStr = `data:text/json;charset=utf-8,${encodeURIComponent(JSON.stringify(data, null, 2))}`;
  const anchor = document.createElement('a');
  anchor.setAttribute('href', dataStr);
  anchor.setAttribute('download', filename);
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
};

export const createDatedBackupFilename = (prefix: string) => {
  return `${prefix}_${format(new Date(), 'yyyy-MM-dd')}.json`;
};

export const prepareBackupImport = (rawBackup: unknown): PreparedBackupImport => {
  if (!isObjectRecord(rawBackup)) {
    throw new Error('Backup must be a JSON object with table arrays.');
  }

  const backup = rawBackup as Record<string, unknown>;
  const normalized = {} as BackupPayload;

  for (const tableName of KNOWN_BACKUP_TABLES) {
    const value = backup[tableName];

    if (value === undefined) {
      if ((REQUIRED_BACKUP_TABLES as readonly string[]).includes(tableName)) {
        throw new Error(`Backup is missing required table "${tableName}".`);
      }
      normalized[tableName] = [];
      continue;
    }

    if (!Array.isArray(value)) {
      throw new Error(`Backup table "${tableName}" must be an array.`);
    }
    if (value.some(row => !isObjectRecord(row))) {
      throw new Error(`Backup table "${tableName}" must contain object records only.`);
    }
    if (hasDangerousObjectKey(value)) {
      throw new Error(`Backup table "${tableName}" contains unsafe object keys.`);
    }

    normalized[tableName] = value;
  }

  if (normalized.settings.length === 0) {
    throw new Error('Backup must include at least one settings record.');
  }

  const tables = KNOWN_BACKUP_TABLES.map(name => ({ name, count: normalized[name].length }));
  const totalRecords = tables.reduce((sum, table) => sum + table.count, 0);

  return {
    data: normalized,
    summary: {
      tables,
      totalRecords,
    },
  };
};

export const restoreDatabaseFromBackup = async (
  database: SoloWealthDB,
  preparedBackup: PreparedBackupImport
) => {
  const tableNames = KNOWN_BACKUP_TABLES.map(name => database.table(name));

  await database.transaction('rw', tableNames, async () => {
    for (const tableName of KNOWN_BACKUP_TABLES) {
      await database.table(tableName).clear();
    }

    for (const tableName of KNOWN_BACKUP_TABLES) {
      const rows = preparedBackup.data[tableName];
      if (rows.length > 0) {
        await database.table(tableName).bulkAdd(rows as any[]);
      }
    }
  });
};

const escapeCsvValue = (value: string | number | undefined) => {
  const raw = value === undefined ? '' : String(value);
  const formulaSafe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  const escaped = formulaSafe.replace(/"/g, '""');
  return /[",\n\r]/.test(formulaSafe) ? `"${escaped}"` : escaped;
};

export const buildExpensesCsv = (
  expenses: Array<{ date: string; merchantName: string; amount: number; description?: string }>
) => {
  const rows = expenses.map(expense => [
    escapeCsvValue(expense.date),
    escapeCsvValue(expense.merchantName),
    escapeCsvValue(expense.amount),
    escapeCsvValue(expense.description || ''),
  ].join(','));

  return ['Date,Merchant,Amount,Description', ...rows].join('\n');
};
