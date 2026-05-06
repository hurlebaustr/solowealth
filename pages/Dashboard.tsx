
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/index';
import { formatCurrency, formatMonth, getCurrentMonthKey } from '../utils/formatters';
import { resolveBudgetLimit } from '../utils/budgets';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell,
  PieChart, Pie, Legend, AreaChart, Area, ReferenceLine
} from 'recharts';
import {
  ArrowUpCircle,
  ArrowDownCircle,
  DollarSign,
  Wallet,
  Calendar,
  TrendingUp,
  Activity,
  ChevronRight,
  Target,
  Info,
  Settings2,
  Check,
  Maximize2,
  Minimize2
} from 'lucide-react';
import { processRecurringTransactions } from '../services/recurringService';
import { format } from 'date-fns';
import { Link } from 'react-router-dom';

const COLORS = ['#3b82f6', '#10b981', '#8b5cf6', '#f59e0b', '#ef4444', '#ec4899', '#06b6d4', '#475569', '#1e293b'];
const TRADING_VIEW_THEME = {
  background: '#131722',
  border: '#2a2e39',
  grid: '#1f2633',
  text: '#d1d4dc',
  muted: '#787b86',
  accent: '#2962ff',
  up: '#22ab94',
  down: '#f23645',
};

const formatChartAxisValue = (value: number) =>
  new Intl.NumberFormat('en-US', {
    notation: 'compact',
    maximumFractionDigits: value >= 100000 ? 1 : 2,
  }).format(value);

export const Dashboard = () => {
  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonthKey());
  const [chartView, setChartView] = useState<'daily' | 'monthly' | 'yearly'>('daily');
  const [scaleMode, setScaleMode] = useState<'auto' | 'zero'>('auto'); // 'auto' = fit to data, 'zero' = start at 0
  const [showScaleMenu, setShowScaleMenu] = useState(false);
  const scaleMenuRef = useRef<HTMLDivElement>(null);

  // Close menu when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (scaleMenuRef.current && !scaleMenuRef.current.contains(event.target as Node)) {
        setShowScaleMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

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

    const [yearStr, monthStr] = selectedMonth.split('-');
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

    // Yearly Stats
    const startOfYear = `${yearStr}-01-01`;
    const endOfYear = `${yearStr}-12-31`;
    const yearlyExpenses = await db.expenses.where('date').between(startOfYear, endOfYear, true, true).toArray();
    const yearlyIncome = await db.income.where('date').between(startOfYear, endOfYear, true, true).toArray();

    const yearlyStats = Array.from({ length: 12 }, (_, i) => {
      // Safely construct date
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
                       (settings?.moneyMarketBalance || 0) + (settings?.emergencyFundBalance || 0);
    const stockValue = stocks.reduce((acc, s) => acc + (s.shares * (s.manualPrice || 0)), 0);
    const assetValue = assets.reduce((acc, a) => acc + a.value, 0);
    const netWorth = liquidCash + stockValue + assetValue;

    // Budget Progress
    const spendByCategory: Record<number, number> = {};
    expenses.forEach(e => {
      spendByCategory[e.categoryId] = (spendByCategory[e.categoryId] || 0) + e.amount;
    });

    const budgetData = categories
      .filter(c => c.type === 'expense')
      .map(c => {
        const spent = spendByCategory[c.id!] || 0;
        const limit = resolveBudgetLimit(limits, c.id!, selectedMonth).activeLimit;
        return { name: c.name, spent, limit, isOver: limit > 0 && spent > limit };
      })
      .filter(item => item.spent > 0 || item.limit > 0)
      .sort((a, b) => b.spent - a.spent);

    const pieData = budgetData.filter(d => d.spent > 0).map(d => ({ name: d.name, value: d.spent }));

    // Fetch complete history for aggregation
    const history = await db.netWorthSnapshots.toArray();

    return { totalIncome, totalExpenses, netWorth, budgetData, pieData, rawHistory: history, yearlyStats };
  }, [selectedMonth]);

  // Chart Data Processing based on View
  const chartData = useMemo(() => {
    if (!data?.rawHistory) return [];

    // Helper to parse YYYY-MM-DD as local date to prevent timezone shifts
    const parseLocal = (dateStr: string) => {
      if (!dateStr) return new Date();
      const parts = dateStr.split('-');
      if (parts.length === 3) {
        return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
      }
      return new Date(dateStr); // Fallback
    };

    // Filter valid dates and sort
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
       const m = s.monthKey; // YYYY-MM
       if (!monthlyGroups[m]) monthlyGroups[m] = [];
       monthlyGroups[m].push(s.total);
    });

    // Calculate monthly averages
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

    // Yearly Aggregation (Average of Monthly Averages)
    const yearlyGroups: Record<string, number[]> = {};
    monthlyAvgs.forEach(m => {
       const year = m.monthKey.split('-')[0];
       if (!yearlyGroups[year]) yearlyGroups[year] = [];
       yearlyGroups[year].push(m.avg);
    });

    return Object.keys(yearlyGroups).sort().map((year, index) => {
       const vals = yearlyGroups[year];
       const avg = vals.reduce((sum, v) => sum + v, 0) / vals.length;
       return {
          index,
          label: year,
          fullLabel: year,
          value: avg
       };
    });

  }, [data?.rawHistory, chartView]);

  const chartSummary = useMemo(() => {
    if (!chartData.length) {
      return {
        currentValue: 0,
        periodChange: 0,
        periodChangePercent: 0,
        latestMove: 0,
        latestMovePercent: 0,
        high: 0,
        low: 0,
        points: 0,
        startLabel: '',
        latestLabel: '',
        isPositive: true,
      };
    }

    const first = chartData[0];
    const last = chartData[chartData.length - 1];
    const previous = chartData.length > 1 ? chartData[chartData.length - 2] : last;
    const values = chartData.map(point => point.value);
    const periodChange = last.value - first.value;
    const latestMove = last.value - previous.value;

    return {
      currentValue: last.value,
      periodChange,
      periodChangePercent: first.value > 0 ? (periodChange / first.value) * 100 : 0,
      latestMove,
      latestMovePercent: previous.value > 0 ? (latestMove / previous.value) * 100 : 0,
      high: Math.max(...values),
      low: Math.min(...values),
      points: chartData.length,
      startLabel: first.fullLabel,
      latestLabel: last.fullLabel,
      isPositive: periodChange >= 0,
    };
  }, [chartData]);

  const chartTone = chartSummary.isPositive ? TRADING_VIEW_THEME.up : TRADING_VIEW_THEME.down;
  const chartGradientTop = chartSummary.isPositive ? 'rgba(34, 171, 148, 0.28)' : 'rgba(242, 54, 69, 0.24)';
  const chartGradientBottom = chartSummary.isPositive ? 'rgba(34, 171, 148, 0.02)' : 'rgba(242, 54, 69, 0.02)';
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

  const chartViewOptions = [
    { value: 'daily' as const, shortLabel: '1D' },
    { value: 'monthly' as const, shortLabel: '1M' },
    { value: 'yearly' as const, shortLabel: '1Y' },
  ];

  const CustomTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      return (
        <div className="bg-white p-3 rounded-xl shadow-xl border border-slate-100 animate-in fade-in zoom-in-95">
          <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">{payload[0].payload.fullLabel || label}</p>
          {payload.map((entry: any, index: number) => (
            <div key={index} className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full" style={{ backgroundColor: entry.color || entry.fill }} />
              <span className="text-xs font-black text-slate-800">{entry.name}: {formatCurrency(entry.value)}</span>
            </div>
          ))}
        </div>
      );
    }
    return null;
  };

  const TvChartTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      const currentPoint = payload[0].payload;
      const previousPoint = currentPoint.index > 0 ? chartData[currentPoint.index - 1] : null;
      const pointChange = previousPoint ? currentPoint.value - previousPoint.value : 0;
      const pointChangePercent = previousPoint && previousPoint.value > 0
        ? (pointChange / previousPoint.value) * 100
        : 0;
      const tone = pointChange >= 0 ? TRADING_VIEW_THEME.up : TRADING_VIEW_THEME.down;

      return (
        <div className="min-w-[190px] rounded-2xl border px-4 py-3 shadow-2xl backdrop-blur-sm" style={{ background: 'rgba(19, 23, 34, 0.96)', borderColor: TRADING_VIEW_THEME.border }}>
          <p className="text-[10px] font-semibold uppercase tracking-[0.22em]" style={{ color: TRADING_VIEW_THEME.muted }}>
            {payload[0].payload.fullLabel || label}
          </p>
          <div className="mt-2 flex items-baseline gap-3">
            <p className="text-base font-semibold tabular-nums" style={{ color: TRADING_VIEW_THEME.text }}>
              {formatCurrency(payload[0].value)}
            </p>
            {previousPoint && (
              <p className="text-xs font-semibold tabular-nums" style={{ color: tone }}>
                {pointChange >= 0 ? '+' : ''}{formatCurrency(pointChange)}
                {' '}
                ({pointChange >= 0 ? '+' : ''}{pointChangePercent.toFixed(2)}%)
              </p>
            )}
          </div>
          <div className="mt-3 text-[10px] font-medium uppercase tracking-[0.16em]" style={{ color: TRADING_VIEW_THEME.muted }}>
            Snapshot history
          </div>
        </div>
      );
    }
    return null;
  };

  return (
    <div className="space-y-8 pb-24">
      {/* Dynamic Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center bg-white p-6 rounded-2xl shadow-sm border border-slate-100 gap-6">
        <div>
           <h2 className="text-2xl font-black text-slate-800 tracking-tight flex items-center gap-2">
             <Activity className="text-blue-600" /> Command Center
           </h2>
           <p className="text-slate-500 text-sm font-medium">Global overview of your financial architecture.</p>
        </div>

        <div className="flex items-center gap-4 w-full md:w-auto">
          {/* Enhanced Period Picker */}
          <div className="flex items-center gap-2 bg-slate-50 p-1 border border-slate-200 rounded-xl w-full md:w-auto">
            <div className="relative">
               <input
                 type="month"
                 value={selectedMonth}
                 onChange={e => setSelectedMonth(e.target.value)}
                 className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-20"
               />
               <div className="p-2 bg-white rounded-lg shadow-sm border border-slate-100 text-slate-900 hover:text-blue-600 transition-all">
                  <Calendar size={16} />
               </div>
            </div>
            <div className="pr-3 pl-1 text-xs font-black text-slate-900 uppercase tracking-tight">
               {selectedMonth}
            </div>
          </div>

          <div className="hidden lg:flex items-center gap-2 px-3 py-2 bg-emerald-50 text-emerald-700 rounded-xl border border-emerald-100">
             <div className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse" />
             <span className="text-[10px] font-black uppercase tracking-widest">Local-first Data</span>
          </div>
        </div>
      </div>

      {!data ? (
         <div className="p-20 text-center text-slate-300 font-bold bg-white rounded-2xl border border-dashed border-slate-200">
            Initialising data streams...
         </div>
      ) : (
        <>
          {/* Summary Cards Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            <HeroCard title="Revenue Inflow" val={data.totalIncome} icon={ArrowUpCircle} color="emerald" />
            <HeroCard title="Total Outflow" val={data.totalExpenses} icon={ArrowDownCircle} color="rose" />
            <HeroCard title="Month Net Flow" val={data.totalIncome - data.totalExpenses} icon={DollarSign} color="blue" />
            <HeroCard title="Global Net Worth" val={data.netWorth} icon={Wallet} color="indigo" />
          </div>

          {/* Primary Visualization Group */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Yearly Trend */}
            <div className="lg:col-span-8 bg-white p-6 rounded-2xl shadow-sm border border-slate-100">
              <div className="flex justify-between items-center mb-8">
                 <div>
                    <h3 className="text-sm font-black text-slate-800 uppercase tracking-tight">Revenue vs Velocity</h3>
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-1">Calendar Year {selectedMonth.split('-')[0]}</p>
                 </div>
                 <div className="flex gap-4">
                    <div className="flex items-center gap-2">
                       <div className="w-2 h-2 bg-emerald-500 rounded-full" />
                       <span className="text-[10px] font-black text-slate-500 uppercase">Inflow</span>
                    </div>
                    <div className="flex items-center gap-2">
                       <div className="w-2 h-2 bg-rose-500 rounded-full" />
                       <span className="text-[10px] font-black text-slate-500 uppercase">Outflow</span>
                    </div>
                 </div>
              </div>

              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.yearlyStats} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                    <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{fill: '#94a3b8', fontSize: 10, fontWeight: 700}} dy={10} />
                    <YAxis axisLine={false} tickLine={false} tick={{fill: '#94a3b8', fontSize: 10, fontWeight: 700}} />
                    <Tooltip content={<CustomTooltip />} cursor={{fill: '#f8fafc'}} />
                    <Bar dataKey="income" fill="#10b981" radius={[4, 4, 0, 0]} barSize={24} />
                    <Bar dataKey="expense" fill="#ef4444" radius={[4, 4, 0, 0]} barSize={24} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Spend Breakdown */}
            <div className="lg:col-span-4 bg-white p-6 rounded-2xl shadow-sm border border-slate-100 flex flex-col">
              <h3 className="text-sm font-black text-slate-800 uppercase tracking-tight mb-8">Outflow Breakdown</h3>
              <div className="flex-1 flex items-center justify-center relative">
                <div className="h-64 w-full">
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
                      <Tooltip content={<CustomTooltip />} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                {/* Center Label */}
                <div className="absolute flex flex-col items-center">
                   <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Spent</div>
                   <div className="text-xl font-black text-slate-800 leading-none">{formatCurrency(data.totalExpenses)}</div>
                </div>
              </div>

              <div className="mt-6 space-y-2 max-h-48 overflow-y-auto pr-1">
                 {data.pieData.map((d, i) => (
                    <div key={i} className="flex justify-between items-center text-[10px] font-black uppercase tracking-tight">
                       <div className="flex items-center gap-2">
                          <div className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: COLORS[i % COLORS.length] }} />
                          <span className="text-slate-600">{d.name}</span>
                       </div>
                       <span className="text-slate-900">{formatCurrency(d.value)}</span>
                    </div>
                 ))}
              </div>
            </div>
          </div>

          {/* Secondary Data Section */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
             {/* Net Worth Projection — TradingView Style */}
             <div
               className="relative overflow-hidden rounded-[26px] border shadow-[0_18px_48px_rgba(15,23,42,0.24)]"
               style={{ background: TRADING_VIEW_THEME.background, borderColor: TRADING_VIEW_THEME.border }}
             >
                <div
                  className="pointer-events-none absolute inset-0 opacity-90"
                  style={{
                    background: `
                      radial-gradient(circle at top left, rgba(41,98,255,0.16), transparent 34%),
                      radial-gradient(circle at top right, ${chartSummary.isPositive ? 'rgba(34,171,148,0.12)' : 'rgba(242,54,69,0.12)'}, transparent 30%),
                      linear-gradient(180deg, rgba(255,255,255,0.018), transparent 42%)
                    `,
                  }}
                />

                <div className="relative z-10 border-b px-5 pb-4 pt-5" style={{ borderColor: 'rgba(120,123,134,0.14)' }}>
                  <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center gap-3">
                        <div className="flex items-center gap-2">
                          <span className="h-2 w-2 rounded-full" style={{ background: chartTone, boxShadow: `0 0 16px ${chartTone}` }} />
                          <span className="text-[10px] font-semibold uppercase tracking-[0.2em]" style={{ color: TRADING_VIEW_THEME.muted }}>
                            Snapshot History
                          </span>
                        </div>
                        <div
                          className="rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.18em]"
                          style={{ borderColor: 'rgba(120,123,134,0.22)', color: TRADING_VIEW_THEME.muted, background: 'rgba(30,34,45,0.7)' }}
                        >
                          {chartSummary.points} points
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <div
                          className="flex h-10 w-10 items-center justify-center rounded-2xl border"
                          style={{ borderColor: 'rgba(41,98,255,0.22)', background: 'rgba(41,98,255,0.12)', color: TRADING_VIEW_THEME.accent }}
                        >
                          <TrendingUp size={18} />
                        </div>
                        <div>
                          <h3 className="text-[24px] font-semibold leading-none tracking-tight" style={{ color: TRADING_VIEW_THEME.text }}>
                            Wealth Trajectory
                          </h3>
                          <div className="mt-1 text-sm" style={{ color: TRADING_VIEW_THEME.muted }}>
                            Net worth snapshot history
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
                        <div className="text-[38px] font-semibold leading-none tracking-[-0.03em] tabular-nums" style={{ color: TRADING_VIEW_THEME.text }}>
                          {formatCurrency(chartSummary.currentValue)}
                        </div>
                        {chartSummary.points > 1 && (
                          <div className="pb-1">
                            <div className="text-base font-semibold tabular-nums" style={{ color: chartTone }}>
                              {chartSummary.periodChange >= 0 ? '+' : ''}{formatCurrency(chartSummary.periodChange)}
                              {' '}
                              ({chartSummary.periodChange >= 0 ? '+' : ''}{chartSummary.periodChangePercent.toFixed(2)}%)
                            </div>
                            <div className="mt-1 text-[10px] font-medium uppercase tracking-[0.18em]" style={{ color: TRADING_VIEW_THEME.muted }}>
                              Range change
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-[10px] font-medium uppercase tracking-[0.16em]" style={{ color: TRADING_VIEW_THEME.muted }}>
                        <Calendar size={12} />
                        <span>{chartSummary.latestLabel || 'No snapshots yet'}</span>
                        {chartSummary.points > 1 && (
                          <>
                            <span style={{ color: TRADING_VIEW_THEME.border }}>|</span>
                            <span>{chartSummary.startLabel} to {chartSummary.latestLabel}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex w-full flex-col gap-3 md:w-auto md:min-w-[260px]">
                      <div className="flex justify-end">
                        <div className="relative" ref={scaleMenuRef}>
                          <button
                            onClick={() => setShowScaleMenu(!showScaleMenu)}
                            className="flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors"
                            style={{
                              color: showScaleMenu ? TRADING_VIEW_THEME.text : TRADING_VIEW_THEME.muted,
                              borderColor: showScaleMenu ? 'rgba(41,98,255,0.32)' : 'rgba(120,123,134,0.2)',
                              background: showScaleMenu ? 'rgba(41,98,255,0.12)' : 'rgba(30,34,45,0.72)',
                            }}
                            title="Chart Scale Settings"
                          >
                            <Settings2 size={14} />
                            Chart Settings
                          </button>

                          {showScaleMenu && (
                            <div className="absolute right-0 top-full z-50 mt-2 w-56 rounded-2xl border p-2 shadow-2xl" style={{ background: 'rgba(22,27,38,0.98)', borderColor: TRADING_VIEW_THEME.border }}>
                              <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.2em]" style={{ color: TRADING_VIEW_THEME.muted }}>
                                Scale Mode
                              </div>
                              <button
                                onClick={() => { setScaleMode('auto'); setShowScaleMenu(false); }}
                                className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-medium transition-colors"
                                style={{ color: scaleMode === 'auto' ? TRADING_VIEW_THEME.accent : TRADING_VIEW_THEME.text, background: scaleMode === 'auto' ? 'rgba(41,98,255,0.14)' : 'transparent' }}
                              >
                                <span className="flex items-center gap-2"><Maximize2 size={14} /> Auto Scale</span>
                                {scaleMode === 'auto' && <Check size={14} />}
                              </button>
                              <button
                                onClick={() => { setScaleMode('zero'); setShowScaleMenu(false); }}
                                className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-medium transition-colors"
                                style={{ color: scaleMode === 'zero' ? TRADING_VIEW_THEME.accent : TRADING_VIEW_THEME.text, background: scaleMode === 'zero' ? 'rgba(41,98,255,0.14)' : 'transparent' }}
                              >
                                <span className="flex items-center gap-2"><Minimize2 size={14} /> Zero-Based</span>
                                {scaleMode === 'zero' && <Check size={14} />}
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div className="rounded-2xl border px-4 py-3" style={{ borderColor: 'rgba(120,123,134,0.18)', background: 'rgba(18,22,33,0.64)' }}>
                          <div className="text-[10px] font-semibold uppercase tracking-[0.18em]" style={{ color: TRADING_VIEW_THEME.muted }}>High</div>
                          <div className="mt-2 text-base font-semibold tabular-nums" style={{ color: TRADING_VIEW_THEME.text }}>{formatCurrency(chartSummary.high)}</div>
                        </div>
                        <div className="rounded-2xl border px-4 py-3" style={{ borderColor: 'rgba(120,123,134,0.18)', background: 'rgba(18,22,33,0.64)' }}>
                          <div className="text-[10px] font-semibold uppercase tracking-[0.18em]" style={{ color: TRADING_VIEW_THEME.muted }}>Low</div>
                          <div className="mt-2 text-base font-semibold tabular-nums" style={{ color: TRADING_VIEW_THEME.text }}>{formatCurrency(chartSummary.low)}</div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="relative px-2 pb-2 pt-3">
                  <div className="pointer-events-none absolute bottom-5 left-5 z-10">
                    <div className="text-[22px] font-black tracking-tight opacity-90" style={{ color: 'rgba(209,212,220,0.16)' }}>
                      SoloWealth
                    </div>
                  </div>

                  <div className="h-[280px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={chartData} margin={{ top: 8, right: 18, left: 6, bottom: 34 }}>
                        <defs>
                          <linearGradient id="tvGradDash" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor={chartGradientTop} />
                            <stop offset="72%" stopColor={chartGradientBottom} />
                            <stop offset="100%" stopColor="rgba(0,0,0,0)" />
                          </linearGradient>
                          <linearGradient id="tvStrokeDash" x1="0" y1="0" x2="1" y2="0">
                            <stop offset="0%" stopColor={chartTone} />
                            <stop offset="100%" stopColor={chartTone} />
                          </linearGradient>
                          <filter id="tvLineGlowDash" x="-30%" y="-30%" width="160%" height="160%">
                            <feDropShadow dx="0" dy="0" stdDeviation="4" floodColor={chartTone} floodOpacity="0.24" />
                          </filter>
                        </defs>
                        <CartesianGrid horizontal vertical stroke={TRADING_VIEW_THEME.grid} strokeOpacity={0.72} />
                        <XAxis
                          dataKey="label"
                          axisLine={false}
                          tickLine={false}
                          tick={{ fill: TRADING_VIEW_THEME.muted, fontSize: 11, fontWeight: 500 }}
                          minTickGap={28}
                          dy={12}
                          tickMargin={6}
                        />
                        <YAxis
                          orientation="right"
                          axisLine={false}
                          tickLine={false}
                          tick={{ fill: TRADING_VIEW_THEME.muted, fontSize: 11, fontWeight: 500 }}
                          domain={chartYAxisDomain as [number, number]}
                          tickFormatter={formatChartAxisValue}
                          width={64}
                          tickMargin={8}
                        />
                        <Tooltip
                          content={<TvChartTooltip />}
                          cursor={{ stroke: 'rgba(120,123,134,0.8)', strokeWidth: 1, strokeDasharray: '4 4' }}
                        />
                        <ReferenceLine
                          y={chartSummary.currentValue}
                          stroke={chartTone}
                          strokeOpacity={0.55}
                          strokeDasharray="5 5"
                        />
                        <Area
                          type="monotone"
                          dataKey="value"
                          stroke="url(#tvStrokeDash)"
                          strokeWidth={2.2}
                          fill="url(#tvGradDash)"
                          filter="url(#tvLineGlowDash)"
                          dot={false}
                          activeDot={{ r: 4.5, fill: chartTone, strokeWidth: 2, stroke: TRADING_VIEW_THEME.background }}
                          isAnimationActive={false}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="relative z-10 border-t px-5 py-3.5" style={{ borderColor: 'rgba(120,123,134,0.14)', background: 'rgba(16,21,31,0.68)' }}>
                  <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                    <div className="flex flex-wrap items-center gap-2">
                      {chartViewOptions.map(option => (
                        <button
                          key={option.value}
                          onClick={() => setChartView(option.value)}
                          className="rounded-full border px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] transition-all"
                          style={chartView === option.value
                            ? {
                                color: '#ffffff',
                                background: chartTone,
                                borderColor: chartTone,
                                boxShadow: `0 10px 24px ${chartSummary.isPositive ? 'rgba(34,171,148,0.18)' : 'rgba(242,54,69,0.18)'}`,
                              }
                            : {
                                color: TRADING_VIEW_THEME.muted,
                                background: 'transparent',
                                borderColor: 'rgba(120,123,134,0.2)',
                              }}
                        >
                          {option.shortLabel}
                        </button>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium" style={{ color: TRADING_VIEW_THEME.muted }}>
                      <span>Current: {formatCurrency(chartSummary.currentValue)}</span>
                      <span style={{ color: TRADING_VIEW_THEME.border }}>|</span>
                      <span>{scaleMode === 'auto' ? 'Auto-fit scale' : 'Zero-based scale'}</span>
                    </div>
                  </div>
                </div>
             </div>

             {/* Budget Pulse */}
             <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100 flex flex-col">
                <div className="flex justify-between items-center mb-8">
                   <h3 className="text-sm font-black text-slate-800 uppercase tracking-tight">Budget Pulse</h3>
                   <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Limit Adherence</div>
                </div>

                <div className="flex-1 space-y-6 max-h-72 overflow-y-auto pr-1">
                   {data.budgetData.length === 0 ? (
                      <div className="flex flex-col items-center justify-center h-full text-slate-300 gap-3 py-10">
                         <Target size={48} className="opacity-10" />
                         <span className="text-[10px] font-black uppercase tracking-widest">No limits configured</span>
                      </div>
                   ) : (
                      data.budgetData.map((b, i) => (
                        <div key={i} className="space-y-2">
                           <div className="flex justify-between items-end">
                              <div>
                                 <div className="text-xs font-black text-slate-800">{b.name}</div>
                                 <div className="text-[9px] font-black text-slate-400 uppercase tracking-tighter">
                                    Limit: {formatCurrency(b.limit)}
                                 </div>
                              </div>
                              <div className="text-right">
                                 <div className={`text-xs font-black ${b.isOver ? 'text-rose-600' : 'text-blue-600'}`}>
                                    {formatCurrency(b.spent)}
                                 </div>
                                 <div className="text-[9px] font-black text-slate-400 uppercase tracking-tighter">
                                    {b.limit > 0 ? `${Math.round((b.spent / b.limit) * 100)}% Used` : 'No Limit'}
                                 </div>
                              </div>
                           </div>
                           <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden border border-slate-50">
                              <div
                                 className={`h-full rounded-full transition-all duration-1000 ${b.isOver ? 'bg-rose-500' : 'bg-blue-600'}`}
                                 style={{ width: `${b.limit > 0 ? Math.min(100, (b.spent / b.limit) * 100) : 100}%` }}
                              />
                           </div>
                        </div>
                      ))
                   )}
                </div>

                <div className="mt-8 pt-6 border-t border-slate-50 flex justify-between items-center">
                   <div className="flex items-center gap-2">
                      <Info size={14} className="text-slate-300" />
                      <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest leading-none">Automated Local Sync Active</span>
                   </div>
                   <Link
                     to="/budget"
                     className="flex items-center gap-1 text-[10px] font-black text-blue-600 uppercase tracking-widest hover:text-blue-800 transition-colors"
                   >
                      Full Report <ChevronRight size={14} />
                   </Link>
                </div>
             </div>
          </div>
        </>
      )}
    </div>
  );
};

const HeroCard = ({ title, val, icon: Icon, color }: any) => {
  const themes = {
    emerald: { bg: 'bg-emerald-50', text: 'text-emerald-600', ring: 'group-hover:ring-emerald-100' },
    rose: { bg: 'bg-rose-50', text: 'text-rose-600', ring: 'group-hover:ring-rose-100' },
    blue: { bg: 'bg-blue-50', text: 'text-blue-600', ring: 'group-hover:ring-blue-100' },
    indigo: { bg: 'bg-indigo-50', text: 'text-indigo-600', ring: 'group-hover:ring-indigo-100' },
  };
  const theme = (themes as any)[color];

  return (
    <div className="group bg-white p-6 rounded-2xl shadow-sm border border-slate-100 hover:border-slate-200 transition-all hover:shadow-md cursor-default">
      <div className="flex justify-between items-start">
         <div className={`p-3 rounded-xl transition-all ${theme.bg} ${theme.text}`}>
            <Icon size={24} />
         </div>
         <div className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em]">{title}</div>
      </div>
      <div className="mt-6">
         <div className="text-2xl font-black text-slate-900 tracking-tight">{formatCurrency(val)}</div>
         <div className="mt-1 flex items-center gap-1">
            <div className={`w-1 h-1 rounded-full ${theme.text} bg-current`} />
            <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Verified Inflow</span>
         </div>
      </div>
    </div>
  );
};
