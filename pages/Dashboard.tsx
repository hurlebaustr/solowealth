
import React, { useState, useEffect, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/index';
import { formatCurrency, getCurrentMonthKey } from '../utils/formatters';
import { resolveBudgetLimit } from '../utils/budgets';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell,
  PieChart, Pie, AreaChart, Area, ReferenceLine
} from 'recharts';
import { ChevronRight } from 'lucide-react';
import { processRecurringTransactions } from '../services/recurringService';
import { format } from 'date-fns';
import { Link } from 'react-router-dom';
import { MonthPicker } from '../components/MonthPicker';

const COLORS = ['#3b82f6', '#10b981', '#8b5cf6', '#f59e0b', '#ef4444', '#ec4899', '#06b6d4', '#475569', '#1e293b'];
const CHART_THEME = {
  background: '#131722',
  border: '#2a2e39',
  grid: '#1f2633',
  text: '#d1d4dc',
  muted: '#787b86',
  up: '#22ab94',
  down: '#f23645',
};

/** Categories shown in the dashboard Budgets panel (everything else is hidden there). */
const DASHBOARD_BUDGET_CATEGORY_NAMES = new Set([
  'Rent',
  'Gifts',
  'Bars & Entertainment',
  'Water Trash Sewage',
  'Groceries',
  'Hobbies & Projects',
  'Truck Gas',
  'Household Supplies',
  'Subscriptions',
  'Truck Maintenance & Repairs',
  'Electricity',
  'Clothing',
  'Wi-Fi',
  'Car Insurance',
]);

const formatChartAxisValue = (value: number) =>
  new Intl.NumberFormat('en-US', {
    notation: 'compact',
    maximumFractionDigits: value >= 100000 ? 1 : 2,
  }).format(value);

export const Dashboard = () => {
  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonthKey());
  const [chartView, setChartView] = useState<'daily' | 'monthly' | 'yearly'>('daily');
  const [scaleMode, setScaleMode] = useState<'auto' | 'zero'>('auto');

  // Trigger recurring check when month changes
  useEffect(() => {
    if (/^\d{4}-\d{2}$/.test(selectedMonth)) {
      processRecurringTransactions(selectedMonth);
    }
  }, [selectedMonth]);

  const data = useLiveQuery(async () => {
    if (!selectedMonth || !/^\d{4}-\d{2}$/.test(selectedMonth)) {
        return null;
    }

    const [yearStr] = selectedMonth.split('-');
    const year = parseInt(yearStr);

    const startDate = `${selectedMonth}-01`;
    const endDate = `${selectedMonth}-31`;

    const expenses = await db.expenses.where('date').between(startDate, endDate, true, true).toArray();
    const income = await db.income.where('date').between(startDate, endDate, true, true).toArray();
    const categories = await db.categories.toArray();
    const limits = await db.budgetLimits.toArray();
    const settings = await db.settings.orderBy('id').first();
    const stocks = await db.stocks.toArray();
    const assets = await db.assets.toArray();
    const brokerageAccounts = await db.brokerageAccounts.toArray();

    // Yearly Stats
    const startOfYear = `${yearStr}-01-01`;
    const endOfYear = `${yearStr}-12-31`;
    const yearlyExpenses = await db.expenses.where('date').between(startOfYear, endOfYear, true, true).toArray();
    const yearlyIncome = await db.income.where('date').between(startOfYear, endOfYear, true, true).toArray();

    const yearlyStats = Array.from({ length: 12 }, (_, i) => {
      if (isNaN(year)) return { month: '', income: 0, expense: 0 };
      const d = new Date(year, i, 1);
      return {
        month: format(d, 'MMM'),
        income: 0,
        expense: 0
      };
    });

    yearlyIncome.forEach(i => {
      try {
        const m = parseInt(i.date.split('-')[1]) - 1;
        if (yearlyStats[m]) yearlyStats[m].income += i.amount;
      } catch(e) {}
    });

    yearlyExpenses.forEach(e => {
      try {
        const m = parseInt(e.date.split('-')[1]) - 1;
        if (yearlyStats[m]) yearlyStats[m].expense += e.amount;
      } catch (e) {}
    });

    // Metrics
    const totalIncome = income.reduce((acc, i) => acc + i.amount, 0);
    const totalExpenses = expenses.reduce((acc, e) => acc + e.amount, 0);
    const liquidCash = (settings?.cashBalance || 0) + (settings?.checkingBalance || 0) +
                       (settings?.emergencyFundBalance || 0) +
                       brokerageAccounts.reduce((sum, account) => sum + (account.cashBalance || 0), 0);
    const stockValue = stocks.reduce((acc, s) => acc + (s.shares * (s.manualPrice || 0)), 0);
    const assetValue = assets.reduce((acc, a) => acc + a.value, 0);
    const netWorth = liquidCash + stockValue + assetValue;

    // Budget Progress
    const spendByCategory: Record<number, number> = {};
    expenses.forEach(e => {
      spendByCategory[e.categoryId] = (spendByCategory[e.categoryId] || 0) + e.amount;
    });

    const allCategorySpend = categories
      .filter(c => c.type === 'expense')
      .map(c => {
        const spent = spendByCategory[c.id!] || 0;
        const limit = resolveBudgetLimit(limits, c.id!, selectedMonth).activeLimit;
        return { name: c.name, spent, limit, isOver: limit > 0 && spent > limit };
      })
      .sort((a, b) => {
        if (b.spent !== a.spent) return b.spent - a.spent;
        if (b.limit !== a.limit) return b.limit - a.limit;
        return a.name.localeCompare(b.name);
      });

    const budgetData = allCategorySpend.filter(d => DASHBOARD_BUDGET_CATEGORY_NAMES.has(d.name));
    const pieData = allCategorySpend.filter(d => d.spent > 0).map(d => ({ name: d.name, value: d.spent }));

    const history = await db.netWorthSnapshots.toArray();

    return { totalIncome, totalExpenses, netWorth, budgetData, pieData, rawHistory: history, yearlyStats };
  }, [selectedMonth]);

  // Chart Data Processing based on View
  const chartData = useMemo(() => {
    if (!data?.rawHistory) return [];

    // Parse YYYY-MM-DD as local date to prevent timezone shifts
    const parseLocal = (dateStr: string) => {
      if (!dateStr) return new Date();
      const parts = dateStr.split('-');
      if (parts.length === 3) {
        return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
      }
      return new Date(dateStr);
    };

    const sorted = [...data.rawHistory]
      .filter(s => s.date && /^\d{4}-\d{2}-\d{2}$/.test(s.date))
      .sort((a, b) => a.date.localeCompare(b.date));

    if (chartView === 'daily') {
       return sorted.map((s, index) => {
          const d = parseLocal(s.date);
          return {
            index,
            label: format(d, 'MMM d'),
            fullLabel: format(d, 'MMM d, yyyy'),
            value: s.total
          };
       });
    }

    // Group by month
    const monthlyGroups: Record<string, number[]> = {};
    sorted.forEach(s => {
       const m = s.monthKey;
       if (!monthlyGroups[m]) monthlyGroups[m] = [];
       monthlyGroups[m].push(s.total);
    });

    const monthlyAvgs = Object.keys(monthlyGroups).sort().map(m => {
       const vals = monthlyGroups[m];
       const avg = vals.reduce((sum, v) => sum + v, 0) / vals.length;
       return { monthKey: m, avg };
    });

    if (chartView === 'monthly') {
       return monthlyAvgs.map((item, index) => {
          const [y, m] = item.monthKey.split('-').map(Number);
          const d = new Date(y, m - 1, 1);
          return {
            index,
            label: format(d, 'MMM yy'),
            fullLabel: format(d, 'MMMM yyyy'),
            value: item.avg
          };
       });
    }

    // Yearly aggregation (average of monthly averages)
    const yearlyGroups: Record<string, number[]> = {};
    monthlyAvgs.forEach(m => {
       const year = m.monthKey.split('-')[0];
       if (!yearlyGroups[year]) yearlyGroups[year] = [];
       yearlyGroups[year].push(m.avg);
    });

    return Object.keys(yearlyGroups).sort().map((year, index) => {
       const vals = yearlyGroups[year];
       const avg = vals.reduce((sum, v) => sum + v, 0) / vals.length;
       return { index, label: year, fullLabel: year, value: avg };
    });

  }, [data?.rawHistory, chartView]);

  const chartSummary = useMemo(() => {
    if (!chartData.length) {
      return {
        currentValue: 0, periodChange: 0, periodChangePercent: 0,
        high: 0, low: 0, points: 0,
        startLabel: '', latestLabel: '', isPositive: true,
      };
    }

    const first = chartData[0];
    const last = chartData[chartData.length - 1];
    const values = chartData.map(point => point.value);
    const periodChange = last.value - first.value;

    return {
      currentValue: last.value,
      periodChange,
      periodChangePercent: first.value > 0 ? (periodChange / first.value) * 100 : 0,
      high: Math.max(...values),
      low: Math.min(...values),
      points: chartData.length,
      startLabel: first.fullLabel,
      latestLabel: last.fullLabel,
      isPositive: periodChange >= 0,
    };
  }, [chartData]);

  const chartTone = chartSummary.isPositive ? CHART_THEME.up : CHART_THEME.down;
  const chartYAxisDomain = useMemo(() => {
    if (!chartData.length) return [0, 100];

    const values = chartData.map(point => point.value);
    const minValue = Math.min(...values);
    const maxValue = Math.max(...values);

    if (scaleMode === 'zero') {
      return [0, Math.max(maxValue * 1.08, 1)];
    }

    const spread = maxValue - minValue;
    const padding = Math.max(spread * 0.18, maxValue * 0.015, 200);
    return [Math.max(0, minValue - padding), maxValue + padding];
  }, [chartData, scaleMode]);

  const LightTooltip = ({ active, payload, label }: any) => {
    if (!active || !payload?.length) return null;
    return (
      <div className="bg-white px-3 py-2 rounded-lg shadow-lg border border-slate-200">
        <p className="text-xs text-slate-400 mb-1">{payload[0].payload.fullLabel || payload[0].payload.month || label}</p>
        {payload.map((entry: any, index: number) => (
          <div key={index} className="flex items-center gap-2 text-sm">
            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: entry.color || entry.fill }} />
            <span className="font-semibold text-slate-800">{entry.name}: {formatCurrency(entry.value)}</span>
          </div>
        ))}
      </div>
    );
  };

  const DarkTooltip = ({ active, payload }: any) => {
    if (!active || !payload?.length) return null;
    const point = payload[0].payload;
    const previous = point.index > 0 ? chartData[point.index - 1] : null;
    const change = previous ? point.value - previous.value : 0;
    const changePercent = previous && previous.value > 0 ? (change / previous.value) * 100 : 0;

    return (
      <div className="px-3 py-2 rounded-lg border shadow-xl" style={{ background: CHART_THEME.background, borderColor: CHART_THEME.border }}>
        <p className="text-xs" style={{ color: CHART_THEME.muted }}>{point.fullLabel}</p>
        <p className="text-sm font-semibold tabular-nums" style={{ color: CHART_THEME.text }}>{formatCurrency(point.value)}</p>
        {previous && (
          <p className="text-xs font-medium tabular-nums" style={{ color: change >= 0 ? CHART_THEME.up : CHART_THEME.down }}>
            {change >= 0 ? '+' : ''}{formatCurrency(change)} ({change >= 0 ? '+' : ''}{changePercent.toFixed(2)}%)
          </p>
        )}
      </div>
    );
  };

  return (
    <div className="pb-24">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-3xl font-bold text-slate-900 tracking-tight">Dashboard</h2>
          <p className="text-slate-500 mt-1">Your finances at a glance.</p>
        </div>
        <MonthPicker
          value={selectedMonth}
          onChange={setSelectedMonth}
          ariaLabel="Select dashboard month and year"
        />
      </header>

      {!data ? (
        <p className="mt-16 text-center text-slate-400">Loading…</p>
      ) : (
        <>
          {/* Key figures */}
          <section className="mt-10 grid grid-cols-2 lg:grid-cols-4 gap-x-8 gap-y-6">
            <Stat label="Income" value={data.totalIncome} accent="bg-emerald-500" />
            <Stat label="Expenses" value={data.totalExpenses} accent="bg-rose-500" />
            <Stat label="Net Flow" value={data.totalIncome - data.totalExpenses} accent="bg-blue-500" />
            <Stat label="Net Worth" value={data.netWorth} accent="bg-indigo-500" />
          </section>

          {/* Income vs Expenses */}
          <section className="mt-12 pt-10 border-t border-slate-200">
            <div className="flex items-baseline justify-between mb-6">
              <h3 className="text-lg font-semibold text-slate-900">Income vs Expenses</h3>
              <div className="flex items-center gap-5 text-xs text-slate-500">
                <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-emerald-500" /> Income</span>
                <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-rose-500" /> Expenses</span>
                <span className="text-slate-400">{selectedMonth.split('-')[0]}</span>
              </div>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.yearlyStats} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                  <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{fill: '#94a3b8', fontSize: 11}} dy={10} />
                  <YAxis axisLine={false} tickLine={false} tick={{fill: '#94a3b8', fontSize: 11}} />
                  <Tooltip content={<LightTooltip />} cursor={{fill: '#f1f5f9'}} />
                  <Bar dataKey="income" name="Income" fill="#10b981" radius={[4, 4, 0, 0]} barSize={20} />
                  <Bar dataKey="expense" name="Expenses" fill="#ef4444" radius={[4, 4, 0, 0]} barSize={20} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Net worth history */}
          <section className="mt-12 pt-10 border-t border-slate-200">
            <div className="rounded-2xl overflow-hidden border" style={{ background: CHART_THEME.background, borderColor: CHART_THEME.border }}>
              <div className="flex flex-wrap items-end justify-between gap-4 px-6 pt-5 pb-4">
                <div>
                  <p className="text-xs uppercase tracking-wider" style={{ color: CHART_THEME.muted }}>
                    Net Worth · {chartSummary.points} snapshot{chartSummary.points === 1 ? '' : 's'}
                  </p>
                  <div className="mt-1 flex flex-wrap items-baseline gap-3">
                    <span className="text-3xl font-semibold tabular-nums" style={{ color: CHART_THEME.text }}>
                      {formatCurrency(chartSummary.currentValue)}
                    </span>
                    {chartSummary.points > 1 && (
                      <span className="text-sm font-medium tabular-nums" style={{ color: chartTone }}>
                        {chartSummary.periodChange >= 0 ? '+' : ''}{formatCurrency(chartSummary.periodChange)}
                        {' '}({chartSummary.periodChange >= 0 ? '+' : ''}{chartSummary.periodChangePercent.toFixed(2)}%)
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs" style={{ color: CHART_THEME.muted }}>
                    {chartSummary.points > 1
                      ? `${chartSummary.startLabel} – ${chartSummary.latestLabel} · High ${formatCurrency(chartSummary.high)} · Low ${formatCurrency(chartSummary.low)}`
                      : chartSummary.latestLabel || 'No snapshots yet'}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {([['daily', '1D'], ['monthly', '1M'], ['yearly', '1Y']] as const).map(([value, label]) => (
                    <button
                      key={value}
                      onClick={() => setChartView(value)}
                      className="px-3 py-1 rounded-md text-xs font-semibold transition-colors"
                      style={chartView === value
                        ? { color: '#fff', background: chartTone }
                        : { color: CHART_THEME.muted, background: 'transparent' }}
                    >
                      {label}
                    </button>
                  ))}
                  <span className="mx-1 h-4 w-px" style={{ background: CHART_THEME.border }} />
                  <button
                    onClick={() => setScaleMode(scaleMode === 'auto' ? 'zero' : 'auto')}
                    className="px-3 py-1 rounded-md text-xs font-semibold transition-colors"
                    style={{ color: CHART_THEME.muted, background: 'rgba(120,123,134,0.12)' }}
                    title="Toggle between auto-fit and zero-based scale"
                  >
                    {scaleMode === 'auto' ? 'Auto scale' : 'Zero-based'}
                  </button>
                </div>
              </div>

              <div className="h-64 w-full px-2 pb-2">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData} margin={{ top: 8, right: 12, left: 6, bottom: 8 }}>
                    <defs>
                      <linearGradient id="netWorthFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={chartTone} stopOpacity={0.25} />
                        <stop offset="100%" stopColor={chartTone} stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke={CHART_THEME.grid} />
                    <XAxis
                      dataKey="label"
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: CHART_THEME.muted, fontSize: 11 }}
                      minTickGap={28}
                      dy={8}
                    />
                    <YAxis
                      orientation="right"
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: CHART_THEME.muted, fontSize: 11 }}
                      domain={chartYAxisDomain as [number, number]}
                      tickFormatter={formatChartAxisValue}
                      width={60}
                    />
                    <Tooltip
                      content={<DarkTooltip />}
                      cursor={{ stroke: CHART_THEME.muted, strokeWidth: 1, strokeDasharray: '4 4' }}
                    />
                    <ReferenceLine y={chartSummary.currentValue} stroke={chartTone} strokeOpacity={0.5} strokeDasharray="5 5" />
                    <Area
                      type="monotone"
                      dataKey="value"
                      stroke={chartTone}
                      strokeWidth={2}
                      fill="url(#netWorthFill)"
                      dot={false}
                      activeDot={{ r: 4, fill: chartTone, strokeWidth: 2, stroke: CHART_THEME.background }}
                      isAnimationActive={false}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          </section>

          {/* Spending & Budgets */}
          <section className="mt-12 pt-10 border-t border-slate-200 grid grid-cols-1 lg:grid-cols-2 gap-12">
            {/* Spending breakdown */}
            <div className="min-h-0 flex flex-col">
              <h3 className="text-lg font-semibold text-slate-900 mb-6">Spending Breakdown</h3>
              {data.pieData.length === 0 ? (
                <p className="text-sm text-slate-400">No spending recorded this month.</p>
              ) : (
                <>
                  <div className="relative h-56 shrink-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={data.pieData}
                          cx="50%"
                          cy="50%"
                          innerRadius={65}
                          outerRadius={85}
                          paddingAngle={4}
                          dataKey="value"
                        >
                          {data.pieData.map((_, index) => (
                            <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip content={<LightTooltip />} />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                      <span className="text-xs text-slate-400">Spent</span>
                      <span className="text-xl font-bold text-slate-900">{formatCurrency(data.totalExpenses)}</span>
                    </div>
                  </div>
                  <ul className="mt-4 space-y-2 flex-1 min-h-0 overflow-y-auto pr-1 custom-scrollbar">
                    {data.pieData.map((d, i) => (
                      <li key={i} className="flex justify-between items-center text-sm">
                        <span className="flex items-center gap-2 text-slate-600">
                          <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: COLORS[i % COLORS.length] }} />
                          {d.name}
                        </span>
                        <span className="font-semibold text-slate-900 tabular-nums">{formatCurrency(d.value)}</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>

            {/* Budgets */}
            <div className="min-h-0 flex flex-col">
              <div className="flex items-baseline justify-between mb-6">
                <h3 className="text-lg font-semibold text-slate-900">Budgets</h3>
                <Link to="/budget" className="flex items-center gap-0.5 text-sm font-medium text-blue-600 hover:text-blue-800 transition-colors">
                  Full report <ChevronRight size={16} />
                </Link>
              </div>
              {data.budgetData.length === 0 ? (
                <p className="text-sm text-slate-400">No categories configured.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-10 gap-y-5">
                  {data.budgetData.map((b, i) => {
                    const percentUsed = b.limit > 0 ? Math.round((b.spent / b.limit) * 100) : null;
                    const barWidth = b.limit > 0 ? Math.min(100, (b.spent / b.limit) * 100) : b.spent > 0 ? 100 : 0;

                    return (
                      <div key={i}>
                        <div className="flex justify-between items-baseline gap-3 text-sm">
                          <span className="truncate font-medium text-slate-700">{b.name}</span>
                          <span className={`shrink-0 font-semibold tabular-nums ${b.isOver ? 'text-rose-600' : b.spent > 0 ? 'text-slate-900' : 'text-slate-400'}`}>
                            {formatCurrency(b.spent)}
                          </span>
                        </div>
                        <div className="mt-1.5 h-1 w-full rounded-full bg-slate-200 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-700 ${b.isOver ? 'bg-rose-500' : b.spent > 0 ? 'bg-blue-500' : 'bg-slate-300'}`}
                            style={{ width: `${barWidth}%` }}
                          />
                        </div>
                        <p className="mt-1 text-xs text-slate-400">
                          {b.limit > 0 ? `${percentUsed}% of ${formatCurrency(b.limit)}` : 'No limit set'}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
};

const Stat = ({ label, value, accent }: { label: string; value: number; accent: string }) => (
  <div>
    <div className="flex items-center gap-2">
      <span className={`w-1.5 h-1.5 rounded-full ${accent}`} />
      <span className="text-xs font-medium uppercase tracking-wider text-slate-500">{label}</span>
    </div>
    <div className="mt-1.5 text-2xl lg:text-3xl font-bold text-slate-900 tracking-tight tabular-nums">
      {formatCurrency(value)}
    </div>
  </div>
);
