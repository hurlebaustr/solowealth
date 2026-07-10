
import Dexie from 'dexie';
import { format } from 'date-fns';
import { db, SoloWealthDB } from '../db';
import { RecurringRule } from '../types';

const parseLocalDate = (dateString: string) => {
  const [year, month, day] = dateString.split('-').map(Number);
  return new Date(year, month - 1, day);
};

const getMonthDateForRecurringRule = (rule: RecurringRule, currentMonthKey: string) => {
  const [yearStr, monthStr] = currentMonthKey.split('-');
  const targetYear = parseInt(yearStr);
  const targetMonth = parseInt(monthStr) - 1; // 0-indexed
  const daysInMonth = new Date(targetYear, targetMonth + 1, 0).getDate();
  const requestedDay = rule.type === 'expense' ? 1 : rule.dayOfMonth;
  const targetDay = Math.min(requestedDay, daysInMonth);

  return new Date(targetYear, targetMonth, targetDay);
};

export interface RecurringExpenseRuleUpdate {
  name: string;
  amount: number;
  categoryId: number;
  merchantName: string;
  paymentMethod: string;
  startDate: string;
}

export const updateRecurringExpenseRuleForDb = async (
  database: SoloWealthDB,
  ruleId: number,
  update: RecurringExpenseRuleUpdate
) => {
  const updatedCount = await database.recurringRules.update(ruleId, {
    type: 'expense',
    name: update.name,
    amount: update.amount,
    categoryId: update.categoryId,
    merchantName: update.merchantName,
    paymentMethod: update.paymentMethod,
    dayOfMonth: 1,
    startDate: update.startDate,
  });

  if (updatedCount === 0) {
    throw new Error('Recurring rule not found.');
  }
};

export const processRecurringTransactionsForDb = async (database: SoloWealthDB, currentMonthKey: string) => {
  const rules = await database.recurringRules.filter(rule => rule.enabled).toArray();

  for (const rule of rules) {
    const targetDateObj = getMonthDateForRecurringRule(rule, currentMonthKey);
    const targetDateStr = format(targetDateObj, 'yyyy-MM-dd');
    const start = parseLocalDate(rule.startDate);
    if (targetDateObj < start) continue;
    if (rule.endDate) {
      const end = parseLocalDate(rule.endDate);
      if (targetDateObj > end) continue;
    }

    const instanceKey = `${rule.id}-${currentMonthKey}`;

    try {
      await database.transaction(
        'rw',
        database.recurringInstanceLogs,
        database.expenses,
        database.income,
        async () => {
          const existingLog = await database.recurringInstanceLogs.get(instanceKey);
          if (existingLog) return;

          if (rule.type === 'expense') {
            const existingExpense = await database.expenses.where('recurringInstanceKey').equals(instanceKey).first();
            if (existingExpense) {
              await database.recurringInstanceLogs.put({
                instanceKey,
                ruleId: rule.id!,
                monthKey: currentMonthKey,
                type: rule.type,
                createdAt: new Date().toISOString(),
              });
              return;
            }
          } else {
            const existingIncome = await database.income.where('recurringInstanceKey').equals(instanceKey).first();
            if (existingIncome) {
              await database.recurringInstanceLogs.put({
                instanceKey,
                ruleId: rule.id!,
                monthKey: currentMonthKey,
                type: rule.type,
                createdAt: new Date().toISOString(),
              });
              return;
            }
          }

          await database.recurringInstanceLogs.add({
            instanceKey,
            ruleId: rule.id!,
            monthKey: currentMonthKey,
            type: rule.type,
            createdAt: new Date().toISOString(),
          });

          if (rule.type === 'expense') {
            await database.expenses.add({
              date: targetDateStr,
              categoryId: rule.categoryId!,
              merchantName: rule.merchantName || 'Recurring',
              amount: rule.amount,
              description: `Recurring: ${rule.name}`,
              paymentMethod: rule.paymentMethod || 'Debit',
              recurringInstanceKey: instanceKey
            });
            return;
          }

          await database.income.add({
            date: targetDateStr,
            sourceName: rule.sourceName || 'Recurring',
            amount: rule.amount,
            description: `Recurring: ${rule.name}`,
            recurringInstanceKey: instanceKey
          });
        }
      );
    } catch (error) {
      if (error instanceof Dexie.ConstraintError) {
        continue;
      }

      throw error;
    }
  }
};

export const processRecurringTransactions = async (currentMonthKey: string) => {
  await processRecurringTransactionsForDb(db, currentMonthKey);
};

export const updateRecurringExpenseRule = async (ruleId: number, update: RecurringExpenseRuleUpdate) => {
  await updateRecurringExpenseRuleForDb(db, ruleId, update);
};
