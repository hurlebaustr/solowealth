import { db } from '../db/index';
import { BrokerageAccount } from '../types';
import {
  DEFAULT_BROKERAGE_ACCOUNT_SUBTITLE,
  DEFAULT_BROKERAGE_ACCOUNT_TITLE,
} from './personalization';

export const getBrokerageAccountCashTotal = (accounts?: BrokerageAccount[]) =>
  (accounts || []).reduce((sum, account) => sum + (account.cashBalance || 0), 0);

export const ensureBrokerageAccounts = async () => {
  const existingCount = await db.brokerageAccounts.count();
  if (existingCount > 0) {
    return db.brokerageAccounts.orderBy('sortOrder').toArray();
  }

  const settings = await db.settings.orderBy('id').first();
  const accountId = await db.brokerageAccounts.add({
    title: settings?.brokerageAccountTitle || DEFAULT_BROKERAGE_ACCOUNT_TITLE,
    subtitle: settings?.brokerageAccountSubtitle || DEFAULT_BROKERAGE_ACCOUNT_SUBTITLE,
    cashBalance: settings?.moneyMarketBalance || 0,
    sortOrder: 0,
    createdAt: new Date().toISOString(),
  });

  await db.stocks.toCollection().modify(stock => {
    if (!stock.accountId) {
      stock.accountId = accountId;
    }
  });

  return db.brokerageAccounts.orderBy('sortOrder').toArray();
};
