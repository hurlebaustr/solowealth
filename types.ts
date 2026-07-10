
export type TransactionType = 'expense' | 'income';

export interface Category {
  id?: number;
  name: string;
  type: TransactionType;
  isSystem?: boolean;
}

export interface Merchant {
  id?: number;
  name: string;
}

export interface Expense {
  id?: number;
  date: string; // ISO YYYY-MM-DD
  categoryId: number;
  merchantName: string; // Denormalized for simpler queries/filtering
  amount: number;
  description?: string;
  paymentMethod?: string; // How the expense was paid (Debit, Chase, Discover, Amazon)
  recurringInstanceKey?: string; // To prevent duplicates from recurring rules
}

export interface Income {
  id?: number;
  date: string;
  sourceName: string;
  amount: number;
  description?: string;
  recurringInstanceKey?: string;
}

export interface BudgetLimit {
  id?: number;
  categoryId: number;
  monthlyLimit: number;
  monthKey?: string; // YYYY-MM for month-specific overrides; undefined = default template
}

export interface RecurringRule {
  id?: number;
  type: TransactionType;
  name: string;
  amount: number;
  categoryId?: number; // For expenses
  merchantName?: string; // For expenses
  sourceName?: string; // For income
  paymentMethod?: string; // Default payment method for recurring expenses
  dayOfMonth: number;
  startDate: string;
  endDate?: string;
  enabled: boolean;
  lastGeneratedMonth?: string; // YYYY-MM
}

export interface RecurringInstanceLog {
  instanceKey: string;
  ruleId: number;
  monthKey: string;
  type: TransactionType;
  createdAt: string;
}

export interface Stock {
  id?: number;
  ticker: string;
  shares: number;
  costBasis?: number; // Average purchase price per share
  manualPrice?: number;
  todaysChange?: number; // Daily change ($)
  todaysChangePercent?: number; // Daily change (%)
  accountId?: number;
  updatedAt: string;
}

export interface BrokerageAccount {
  id?: number;
  title: string;
  subtitle?: string;
  cashBalance?: number;
  sortOrder?: number;
  createdAt: string;
}

export interface Asset {
  id?: number;
  name: string;
  type: 'Car' | 'Real Estate' | 'Equipment' | 'Other';
  value: number; // Current Market Value
  purchasePrice?: number; // Initial Cost Basis
  notes?: string;
  updatedAt: string;
}

export interface SavingsGoal {
  id?: number;
  name: string;
  targetAmount: number;
  currentAmount?: number; // Now derived from total liquid assets
  deadline?: string; // ISO YYYY-MM-DD
  color?: string;
  emoji?: string;
}

export interface NetWorthSnapshot {
  id?: number;
  monthKey: string; // YYYY-MM
  date: string; // YYYY-MM-DD (New field for daily tracking)
  total: number;
  cash: number;
  stocks: number;
  assets: number;
  moneyMarket?: number; // Added for specific portfolio tracking (Stocks + Money Market)
  createdAt: string;
}

export interface AppSettings {
  id?: number;
  cashBalance: number;        // Now represents "Cash"
  checkingBalance?: number;   // Checking Account
  moneyMarketBalance?: number;// Money Market Account
  emergencyFundBalance?: number; // New: Emergency Fund
  currency: string;
  lastSnapshotMonth?: string;
  stockApiKey?: string;
  brokerageAccountTitle?: string;
  brokerageAccountSubtitle?: string;
}
