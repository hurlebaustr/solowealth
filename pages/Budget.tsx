import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/index';
import { formatCurrency, getCurrentMonthKey } from '../utils/formatters';
import {
  getLifeBudgetPlanTotal,
  getLifeBudgetPlanTotalByKind,
  LIFE_BUDGET_PLAN,
} from '../utils/budgets';
import type { LifeBudgetPlanItem } from '../utils/budgets';
import { MonthPicker } from '../components/MonthPicker';
import {
  Banknote,
  CalendarCheck,
  Car,
  CheckCircle2,
  Fuel,
  Home,
  PiggyBank,
  PlayCircle,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  TrendingDown,
  Umbrella,
  Utensils,
  Wallet,
  Wrench,
  Zap,
} from 'lucide-react';

const normalizeCategoryName = (name: string) => name.trim().toLowerCase();

type BudgetTargetItem = LifeBudgetPlanItem & {
  spent: number;
  remaining: number;
  percentage: number;
  isOver: boolean;
};

const groupBudgetItems = (items: BudgetTargetItem[]) => ({
  spending: items.filter(item => item.kind === 'expense'),
  setAside: items.filter(item => item.kind === 'saving'),
  cushion: items.filter(item => item.kind === 'cushion'),
});

interface BudgetSectionProps {
  title: string;
  subtitle: string;
  totalLabel: string;
  totalValue: string;
  items: BudgetTargetItem[];
  renderRow: (item: BudgetTargetItem) => React.ReactNode;
}

const BudgetSection = ({
  title,
  subtitle,
  totalLabel,
  totalValue,
  items,
  renderRow,
}: BudgetSectionProps) => (
  <section className="overflow-hidden rounded-lg border border-slate-100 bg-white shadow-sm">
    <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h3 className="text-sm font-black text-slate-900">{title}</h3>
        <p className="mt-1 text-xs font-semibold text-slate-500">{subtitle}</p>
      </div>
      <div className="flex w-fit items-center gap-2 rounded-lg bg-slate-50 px-3 py-2">
        <span className="text-[10px] font-bold uppercase text-slate-400">{totalLabel}</span>
        <span className="text-sm font-black text-slate-900">{totalValue}</span>
      </div>
    </div>

    <div className="divide-y divide-slate-100">
      {items.length > 0 ? (
        items.map(renderRow)
      ) : (
        <div className="px-5 py-5 text-sm font-semibold text-slate-400">Loading monthly plan...</div>
      )}
    </div>
  </section>
);

const getTargetAmountLabel = (item: BudgetTargetItem) =>
  item.id === 'leftover-cushion'
    ? `About ${formatCurrency(item.monthlyTarget)}`
    : formatCurrency(item.monthlyTarget);

const getInstructionText = (item: BudgetTargetItem) =>
  item.kind === 'saving'
    ? 'Move this amount into its account or sinking fund.'
    : 'Leave this unassigned so the month has breathing room.';

const getIconTone = (item: BudgetTargetItem) => {
  if (item.kind === 'saving') return 'bg-emerald-50 text-emerald-600';
  if (item.kind === 'cushion') return 'bg-amber-50 text-amber-600';
  if (item.isOver) return 'bg-rose-50 text-rose-600';
  if (item.percentage > 85) return 'bg-amber-50 text-amber-600';
  return 'bg-slate-50 text-slate-600';
};

interface BudgetTargetRowProps {
  item: BudgetTargetItem;
  icon: React.ReactNode;
  kindLabel: string;
  progressColor: string;
}

const BudgetTargetRow = ({ item, icon, kindLabel, progressColor }: BudgetTargetRowProps) => {
  const isExpense = item.kind === 'expense';
  const statusLabel = isExpense
    ? item.isOver ? 'Over target' : 'Remaining'
    : 'Status';
  const statusValue = isExpense
    ? item.isOver
      ? `${formatCurrency(Math.abs(item.remaining))} over`
      : `${formatCurrency(item.remaining)} left`
    : item.kind === 'saving'
      ? 'To move'
      : 'Flexible';
  const statusTone = isExpense
    ? item.isOver
      ? 'text-rose-600'
      : item.spent > 0
        ? 'text-emerald-700'
        : 'text-slate-500'
    : item.kind === 'saving'
      ? 'text-emerald-700'
      : 'text-amber-700';
  const progressLabel = item.isOver ? 'Target exceeded' : `${Math.round(item.percentage)}% used`;

  return (
    <div className="group grid grid-cols-1 gap-3 px-4 py-4 transition-colors hover:bg-slate-50/70 md:grid-cols-12 md:items-center md:gap-4">
      <div className="flex min-w-0 items-center gap-3 md:col-span-4">
        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${getIconTone(item)} transition-colors`}>
          {icon}
        </div>
        <div className="min-w-0">
          <h4 className="text-sm font-black leading-5 text-slate-900">{item.category}</h4>
          <div className="mt-0.5 text-[10px] font-bold uppercase text-slate-400">{kindLabel}</div>
        </div>
      </div>

      <div className="flex items-baseline justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2 md:col-span-2 md:block md:bg-transparent md:px-0 md:py-0">
        <div className="text-[10px] font-bold uppercase text-slate-400">Monthly target</div>
        <div className="text-base font-black text-slate-900 md:mt-1">{getTargetAmountLabel(item)}</div>
      </div>

      <div className="min-w-0 md:col-span-4">
        {isExpense ? (
          <>
            <div className="mb-2 flex items-end justify-between gap-3">
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-400">Tracked this month</div>
                <div className="mt-0.5 text-sm font-black text-slate-900">{formatCurrency(item.spent)}</div>
              </div>
              <div className={`shrink-0 text-right text-[10px] font-black uppercase ${item.isOver ? 'text-rose-600' : 'text-slate-400'}`}>
                {progressLabel}
              </div>
            </div>

            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className={`h-full rounded-full transition-all duration-1000 ease-out ${progressColor}`}
                style={{ width: `${Math.min(100, item.percentage)}%` }}
              />
            </div>
          </>
        ) : (
          <div className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
            <p className="text-[11px] font-bold leading-5 text-slate-600">{getInstructionText(item)}</p>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-3 md:col-span-2 md:block md:text-right">
        <div className="text-[10px] font-bold uppercase text-slate-400">{statusLabel}</div>
        <div className={`text-base font-black md:mt-1 ${statusTone}`}>{statusValue}</div>
      </div>
    </div>
  );
};

export const Budget = () => {
  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonthKey());

  const budgetData = useLiveQuery(async () => {
    const categories = await db.categories.where('type').equals('expense').toArray();
    const startDate = `${selectedMonth}-01`;
    const endDate = `${selectedMonth}-31`;
    const expenses = await db.expenses.where('date').between(startDate, endDate, true, true).toArray();

    const categoryNameById = new Map(categories.map(category => [category.id!, category.name]));
    const spendByName = new Map<string, number>();

    expenses.forEach(expense => {
      const categoryName = categoryNameById.get(expense.categoryId);
      if (!categoryName) return;

      const key = normalizeCategoryName(categoryName);
      spendByName.set(key, (spendByName.get(key) || 0) + expense.amount);
    });

    return LIFE_BUDGET_PLAN.map(item => {
      const names = [item.category, ...(item.aliases || [])].map(normalizeCategoryName);
      const spent = item.kind === 'expense'
        ? names.reduce((total, name) => total + (spendByName.get(name) || 0), 0)
        : 0;
      const remaining = item.monthlyTarget - spent;
      const percentage = item.monthlyTarget > 0 ? (spent / item.monthlyTarget) * 100 : 0;

      return {
        ...item,
        spent,
        remaining,
        percentage,
        isOver: item.kind === 'expense' && spent > item.monthlyTarget,
      };
    });
  }, [selectedMonth]);

  const summary = useMemo(() => {
    const totalPlan = getLifeBudgetPlanTotal();
    const expenseTargets = getLifeBudgetPlanTotalByKind('expense');
    const savingsTargets = getLifeBudgetPlanTotalByKind('saving');
    const cushion = getLifeBudgetPlanTotalByKind('cushion');
    const actualSpending = budgetData?.reduce((total, item) => total + item.spent, 0) || 0;
    const spendableRemaining = expenseTargets - actualSpending;

    return {
      totalPlan,
      expenseTargets,
      savingsTargets,
      cushion,
      actualSpending,
      spendableRemaining,
    };
  }, [budgetData]);

  const budgetGroups = useMemo(() => groupBudgetItems(budgetData || []), [budgetData]);

  const getPlanIcon = (id: string) => {
    if (id === 'rent') return <Home size={20} />;
    if (id === 'utilities') return <Zap size={20} />;
    if (id === 'food') return <Utensils size={20} />;
    if (id === 'gas') return <Fuel size={20} />;
    if (id === 'truck-maintenance') return <Wrench size={20} />;
    if (id === 'car-insurance') return <Car size={20} />;
    if (id === 'subscriptions') return <PlayCircle size={20} />;
    if (id === 'household') return <ShoppingBag size={20} />;
    if (id === 'fun') return <Sparkles size={20} />;
    if (id === 'roth-ira') return <PiggyBank size={20} />;
    if (id === 'extra-investing') return <TrendingDown size={20} />;
    if (id === 'emergency-fund') return <Umbrella size={20} />;
    return <Wallet size={20} />;
  };

  const getKindLabel = (kind: string) => {
    if (kind === 'saving') return 'Set aside';
    if (kind === 'cushion') return 'Keep flexible';
    return 'Track spending';
  };

  const getProgressColor = (percentage: number, isOver: boolean) => {
    if (isOver) return 'bg-rose-500';
    if (percentage > 85) return 'bg-amber-500';
    return 'bg-emerald-500';
  };

  return (
    <div className="space-y-8 pb-20">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center bg-white p-6 rounded-2xl shadow-sm border border-slate-100 gap-4">
        <div>
          <h2 className="text-2xl font-black text-slate-800">Monthly Life Plan</h2>
          <p className="text-slate-500 text-sm font-medium">These targets are the source of truth for planning each month.</p>
        </div>

        <MonthPicker
          value={selectedMonth}
          onChange={setSelectedMonth}
          ariaLabel="Select budget month and year"
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-100 flex items-center gap-4">
          <div className="p-3 bg-blue-50 rounded-xl text-blue-600"><Banknote size={24} /></div>
          <div>
            <div className="text-[10px] font-black text-slate-400 uppercase mb-1">Total Monthly Plan</div>
            <div className="text-2xl font-black text-slate-800">{formatCurrency(summary.totalPlan)}</div>
          </div>
        </div>
        <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-100 flex items-center gap-4">
          <div className="p-3 bg-slate-900 rounded-xl text-white"><CalendarCheck size={24} /></div>
          <div>
            <div className="text-[10px] font-black text-slate-400 uppercase mb-1">Bills & Spending</div>
            <div className="text-2xl font-black text-slate-800">{formatCurrency(summary.expenseTargets)}</div>
          </div>
        </div>
        <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-100 flex items-center gap-4">
          <div className="p-3 bg-emerald-50 rounded-xl text-emerald-600"><PiggyBank size={24} /></div>
          <div>
            <div className="text-[10px] font-black text-slate-400 uppercase mb-1">Savings & Investing</div>
            <div className="text-2xl font-black text-slate-800">{formatCurrency(summary.savingsTargets)}</div>
          </div>
        </div>
        <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-100 flex items-center gap-4">
          <div className="p-3 bg-amber-50 rounded-xl text-amber-600"><ShieldCheck size={24} /></div>
          <div>
            <div className="text-[10px] font-black text-slate-400 uppercase mb-1">Leftover Cushion</div>
            <div className="text-2xl font-black text-slate-800">About {formatCurrency(summary.cushion)}</div>
          </div>
        </div>
      </div>

      <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-100 flex flex-col md:flex-row justify-between gap-4">
        <div>
          <div className="text-xs font-black text-slate-400 uppercase mb-1">Spending Check</div>
          <div className="text-sm font-semibold text-slate-700">
            {formatCurrency(summary.actualSpending)} tracked against {formatCurrency(summary.expenseTargets)} in planned spending categories for {selectedMonth}.
          </div>
        </div>
        <div className="flex items-center gap-3">
          <CheckCircle2 className={summary.spendableRemaining < 0 ? 'text-rose-600' : 'text-emerald-600'} size={22} />
          <div>
            <div className="text-[10px] font-black text-slate-400 uppercase">Spendable Remaining</div>
            <div className={`text-xl font-black ${summary.spendableRemaining < 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
              {formatCurrency(summary.spendableRemaining)}
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <div className="flex flex-col gap-1 px-1 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h3 className="text-sm font-black text-slate-900">Source-of-Truth Targets</h3>
            <p className="text-xs font-semibold text-slate-500">Grouped monthly targets with aligned spending, transfer, and cushion status.</p>
          </div>
        </div>

        <BudgetSection
          title="Spending"
          subtitle="Expense targets tracked from this month's transactions."
          totalLabel="Target"
          totalValue={formatCurrency(summary.expenseTargets)}
          items={budgetGroups.spending}
          renderRow={item => (
            <BudgetTargetRow
              key={item.id}
              item={item}
              icon={getPlanIcon(item.id)}
              kindLabel={getKindLabel(item.kind)}
              progressColor={getProgressColor(item.percentage, item.isOver)}
            />
          )}
        />

        <BudgetSection
          title="Set Aside"
          subtitle="Sinking funds and investing targets to move manually."
          totalLabel="Move"
          totalValue={formatCurrency(summary.savingsTargets)}
          items={budgetGroups.setAside}
          renderRow={item => (
            <BudgetTargetRow
              key={item.id}
              item={item}
              icon={getPlanIcon(item.id)}
              kindLabel={getKindLabel(item.kind)}
              progressColor={getProgressColor(item.percentage, item.isOver)}
            />
          )}
        />

        <BudgetSection
          title="Cushion"
          subtitle="Money intentionally left unassigned for the month."
          totalLabel="Keep"
          totalValue={`About ${formatCurrency(summary.cushion)}`}
          items={budgetGroups.cushion}
          renderRow={item => (
            <BudgetTargetRow
              key={item.id}
              item={item}
              icon={getPlanIcon(item.id)}
              kindLabel={getKindLabel(item.kind)}
              progressColor={getProgressColor(item.percentage, item.isOver)}
            />
          )}
        />
      </div>
    </div>
  );
};
