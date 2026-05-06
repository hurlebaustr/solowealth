
import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/index';
import { formatCurrency, getCurrentMonthKey } from '../utils/formatters';
import { format } from 'date-fns';
import {
  DEFAULT_BROKERAGE_ACCOUNT_SUBTITLE,
  DEFAULT_BROKERAGE_ACCOUNT_TITLE,
} from '../utils/personalization';
import { parseNonNegativeAmount, parsePositiveAmount } from '../utils/validation';
import { DecimalInput } from '../components/DecimalInput';
import {
  RefreshCw, Plus, Trash2, TrendingUp,
  DollarSign, Car, Edit2, Save, X,
  ArrowUpDown, ArrowUp, ArrowDown,
  Building2, Wallet, ShieldCheck, Search,
  PieChart as PieChartIcon,
  Info,
  Briefcase,
  Box,
  Hash,
  ChevronDown,
  ChevronUp,
  Check,
  MoreVertical,
  Clock,
  Percent,
  SlidersHorizontal,
  RotateCcw,
  Activity,
  Maximize2,
  Minimize2,
  Settings2,
  LineChart,
  Layers,
  BarChart3,
  Coins,
  Banknote
} from 'lucide-react';
import {
  PieChart, Pie, Cell, ResponsiveContainer, Tooltip as RechartsTooltip,
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine
} from 'recharts';

const COLORS = ['#3b82f6', '#10b981', '#8b5cf6', '#f59e0b', '#ef4444', '#ec4899', '#06b6d4'];
const TRADING_VIEW_THEME = {
  background: '#131722',
  backgroundGlow: '#182233',
  panel: '#161b26',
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
const TICKER_PATTERN = /^[A-Z0-9.-]{1,12}$/;

// Reusable Card for Liquid Assets
const LiquidAssetCard = ({
  title,
  balance,
  onSave,
  icon: Icon,
  iconColorClass
}: {
  title: string,
  balance: number,
  onSave: (val: number) => Promise<void>,
  icon: any,
  iconColorClass: string
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [tempVal, setTempVal] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleStartEdit = () => {
    setTempVal(balance === 0 ? '' : balance.toString());
    setError(null);
    setIsEditing(true);
  };

  const handleSave = async () => {
    const rawValue = tempVal.trim() === '' ? '0' : tempVal;
    const parsedValue = parseNonNegativeAmount(rawValue);
    if (parsedValue === null) {
      setError('Enter a valid balance that is zero or greater.');
      return;
    }

    await onSave(parsedValue);
    setError(null);
    setIsEditing(false);
  };

  return (
    <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-100 flex flex-col justify-between h-full hover:shadow-md transition-shadow">
      <div className="flex justify-between items-start mb-4">
         <h3 className="text-sm font-bold flex items-center gap-2 text-slate-500 uppercase tracking-tight">
           <Icon size={18} className={iconColorClass} /> {title}
         </h3>
         {!isEditing && (
           <button onClick={handleStartEdit} className="text-xs text-blue-600 hover:text-blue-800 font-bold transition-colors">
             Update
           </button>
         )}
      </div>

      {isEditing ? (
         <div className="space-y-2">
           <div className="flex gap-2">
             <DecimalInput
               autoFocus
               value={tempVal}
               placeholder="0.00"
               maxDecimalPlaces={2}
               onChangeValue={value => {
                 setTempVal(value);
                 setError(null);
               }}
               className="bg-slate-50 text-slate-900 border border-slate-300 p-2 rounded-lg w-full text-xl font-bold focus:outline-none focus:ring-2 focus:ring-blue-500"
               onKeyDown={e => e.key === 'Enter' && handleSave()}
             />
             <button onClick={handleSave} className="bg-blue-600 text-white px-3 py-2 rounded-lg hover:bg-blue-700 transition">
               <Save size={18} />
             </button>
             <button onClick={() => { setIsEditing(false); setError(null); }} className="text-slate-400 hover:text-slate-600 px-2">
               <X size={20} />
             </button>
           </div>
           {error && <div className="text-xs font-semibold text-rose-600">{error}</div>}
         </div>
      ) : (
         <div className="text-2xl font-black text-slate-800 tracking-tight">{formatCurrency(balance)}</div>
      )}
    </div>
  );
};

export const Assets = () => {
  const [newStock, setNewStock] = useState({ ticker: '', shares: '', cost: '' });
  const [newAsset, setNewAsset] = useState({ name: '', type: 'Other', value: '', purchasePrice: '', notes: '' });
  const [stockSearch, setStockSearch] = useState('');
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Customization (Filter) Modal State
  const [showFilterModal, setShowFilterModal] = useState(false);
  const [activeFilters, setActiveFilters] = useState({
    showStocks: true,
    showETFs: true,
    showCash: true,
    largestFive: false
  });
  const [tempFilters, setTempFilters] = useState({ ...activeFilters });

  // Refresh State
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshProgress, setRefreshProgress] = useState({ current: 0, total: 0 });

  // Sorting State
  const [sortConfig, setSortConfig] = useState<{ key: string, direction: 'asc' | 'desc' }>({
    key: 'value',
    direction: 'desc'
  });

  // Chart State
  const [chartView, setChartView] = useState<'daily' | 'monthly' | 'yearly'>('daily');
  const [scaleMode, setScaleMode] = useState<'auto' | 'zero'>('auto');
  const [chartMetric, setChartMetric] = useState<'netWorth' | 'portfolio' | 'cash'>('portfolio');
  const [showScaleMenu, setShowScaleMenu] = useState(false);
  const scaleMenuRef = useRef<HTMLDivElement>(null);

  // Close chart menu listener
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (scaleMenuRef.current && !scaleMenuRef.current.contains(event.target as Node)) {
        setShowScaleMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (!statusMsg) return;
    const timer = setTimeout(() => setStatusMsg(null), 3500);
    return () => clearTimeout(timer);
  }, [statusMsg]);

  // State for editing stock shares AND cost basis
  const [editingStock, setEditingStock] = useState<{id: number, shares: string, cost: string} | null>(null);

  // State for editing physical assets
  const [editingAsset, setEditingAsset] = useState<{id: number, value: string} | null>(null);

  const settings = useLiveQuery(() => db.settings.orderBy('id').first());
  const stocks = useLiveQuery(() => db.stocks.toArray());
  const assets = useLiveQuery(() => db.assets.toArray());
  const snapshots = useLiveQuery(() => db.netWorthSnapshots.toArray());

  // Chart Data Processing
  const chartData = useMemo(() => {
    if (!snapshots) return [];

    // Helper to parse local date
    const parseLocal = (dateStr: string) => {
      if (!dateStr) return new Date();
      const parts = dateStr.split('-');
      if (parts.length === 3) {
        return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
      }
      return new Date(dateStr);
    };

    const sorted = [...snapshots]
      .filter(s => s.date && /^\d{4}-\d{2}-\d{2}$/.test(s.date))
      .sort((a, b) => a.date.localeCompare(b.date));

    const getValue = (s: any) => {
        switch (chartMetric) {
            case 'portfolio': return s.stocks + (s.moneyMarket || 0); // Stocks + Money Market
            case 'cash': return s.cash; // Total Liquid Cash
            case 'netWorth':
            default: return s.total;
        }
    };

    if (chartView === 'daily') {
       return sorted.map((s, index) => {
          const d = parseLocal(s.date);
          return {
            index,
            label: format(d, 'MMM d'),
            fullLabel: format(d, 'MMM d, yyyy'),
            value: getValue(s)
          };
       });
    }

    const monthlyGroups: Record<string, number[]> = {};
    sorted.forEach(s => {
       const m = s.monthKey;
       if (!monthlyGroups[m]) monthlyGroups[m] = [];
       monthlyGroups[m].push(getValue(s));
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
  }, [snapshots, chartView, chartMetric]);

  const getMetricTitle = () => {
    switch(chartMetric) {
      case 'portfolio': return 'Portfolio Value';
      case 'cash': return 'Cash & Equivalents';
      case 'netWorth': default: return 'Total Net Worth';
    }
  };

  const getMetricSubtitle = () => {
    switch(chartMetric) {
      case 'portfolio': return 'Stocks + Money Market';
      case 'cash': return 'Money Market, Checking, Cash & Emergency Fund';
      case 'netWorth': default: return 'All Financial & Physical Assets';
    }
  };

  const chartSummary = useMemo(() => {
    if (!chartData || chartData.length === 0) {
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
  const chartGradientTop = chartSummary.isPositive ? 'rgba(34, 171, 148, 0.32)' : 'rgba(242, 54, 69, 0.28)';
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
    const padding = Math.max(spread * 0.18, maxValue * 0.02, 250);
    return [Math.max(0, minValue - padding), maxValue + padding];
  }, [chartData, scaleMode]);

  const chartViewOptions = [
    { value: 'daily' as const, shortLabel: '1D', label: 'Daily' },
    { value: 'monthly' as const, shortLabel: '1M', label: 'Monthly' },
    { value: 'yearly' as const, shortLabel: '1Y', label: 'Yearly' },
  ];

  const CustomChartTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      const currentPoint = payload[0].payload;
      const previousPoint = currentPoint.index > 0 ? chartData[currentPoint.index - 1] : null;
      const pointChange = previousPoint ? currentPoint.value - previousPoint.value : 0;
      const pointChangePercent = previousPoint && previousPoint.value > 0
        ? (pointChange / previousPoint.value) * 100
        : 0;
      const pointTone = pointChange >= 0 ? TRADING_VIEW_THEME.up : TRADING_VIEW_THEME.down;

      return (
        <div
          className="min-w-[200px] rounded-2xl border px-4 py-3 shadow-2xl backdrop-blur-sm"
          style={{ background: 'rgba(19, 23, 34, 0.96)', borderColor: TRADING_VIEW_THEME.border }}
        >
          <p className="text-[10px] font-semibold uppercase tracking-[0.22em]" style={{ color: TRADING_VIEW_THEME.muted }}>
            {currentPoint.fullLabel || label}
          </p>
          <div className="mt-2 flex items-baseline gap-3">
            <p className="text-base font-semibold tabular-nums" style={{ color: TRADING_VIEW_THEME.text }}>
              {formatCurrency(payload[0].value)}
            </p>
            {previousPoint && (
              <p className="text-xs font-semibold tabular-nums" style={{ color: pointTone }}>
                {pointChange >= 0 ? '+' : ''}{formatCurrency(pointChange)}
                {' '}
                ({pointChange >= 0 ? '+' : ''}{pointChangePercent.toFixed(2)}%)
              </p>
            )}
          </div>
          <div className="mt-3 flex items-center gap-2 text-[10px] font-medium uppercase tracking-[0.16em]" style={{ color: TRADING_VIEW_THEME.muted }}>
            <span>{chartView} view</span>
            <span style={{ color: TRADING_VIEW_THEME.border }}>•</span>
            <span>{getMetricTitle()}</span>
          </div>
        </div>
      );
    }
    return null;
  };

  // Portfolio Metrics
  const portfolioSummary = useMemo(() => {
    if (!stocks) return { totalInvested: 0, marketValue: 0, totalGain: 0, gainPercent: 0 };
    const invested = stocks.reduce((acc, s) => acc + (s.shares * (s.costBasis || 0)), 0);
    const market = stocks.reduce((acc, s) => acc + (s.shares * (s.manualPrice || 0)), 0);
    const gain = market - invested;
    const percent = invested > 0 ? (gain / invested) * 100 : 0;
    return { totalInvested: invested, marketValue: market, totalGain: gain, gainPercent: percent };
  }, [stocks]);

  const totalCash = useMemo(() => {
    if (!settings) return 0;
    return (settings.cashBalance || 0) + (settings.checkingBalance || 0) + (settings.moneyMarketBalance || 0) + (settings.emergencyFundBalance || 0);
  }, [settings]);

  // Brokerage Account Specific Value (Stocks + Money Market) - For Table Display
  const brokerageCash = settings?.moneyMarketBalance || 0;
  const brokerageAccountValue = portfolioSummary.marketValue + brokerageCash;

  // Asset Metrics
  const assetSummary = useMemo(() => {
    if (!assets) return { totalValue: 0, totalAppreciation: 0, count: 0 };
    const total = assets.reduce((acc, a) => acc + a.value, 0);
    const cost = assets.reduce((acc, a) => acc + (a.purchasePrice || a.value), 0);
    return { totalValue: total, totalAppreciation: total - cost, count: assets.length };
  }, [assets]);

  const handleUpdateLiquidAsset = async (field: keyof typeof settings, val: number) => {
     if (!settings) return;
     // 1. Update Settings
     await db.settings.update(settings.id!, { [field]: val });

     // 2. Automatically Update Today's Snapshot if it exists to keep "Current" view in sync
     // We need to recalculate total liquid cash manually because the hook update might be delayed
     const currentCash = (field === 'cashBalance' ? val : (settings.cashBalance || 0)) +
                         (field === 'checkingBalance' ? val : (settings.checkingBalance || 0)) +
                         (field === 'moneyMarketBalance' ? val : (settings.moneyMarketBalance || 0)) +
                         (field === 'emergencyFundBalance' ? val : (settings.emergencyFundBalance || 0));

     const currentMM = field === 'moneyMarketBalance' ? val : (settings.moneyMarketBalance || 0);

     const today = format(new Date(), 'yyyy-MM-dd');
     const existing = await db.netWorthSnapshots.where('date').equals(today).first();

     if (existing) {
        const newTotal = currentCash + existing.stocks + existing.assets;
        await db.netWorthSnapshots.update(existing.id!, {
           cash: currentCash,
           moneyMarket: currentMM,
           total: newTotal
        });
     }
  };

  const handleUpdateSnapshot = async () => {
    const today = format(new Date(), 'yyyy-MM-dd');
    const currentMonth = getCurrentMonthKey();

    const cash = totalCash;
    const stocksVal = portfolioSummary.marketValue;
    const assetsVal = assetSummary.totalValue;
    const total = cash + stocksVal + assetsVal;
    const moneyMarket = settings?.moneyMarketBalance || 0;

    try {
      const existing = await db.netWorthSnapshots.where('date').equals(today).first();

      const snapshotData = {
        date: today,
        monthKey: currentMonth,
        total,
        cash,
        stocks: stocksVal,
        assets: assetsVal,
        moneyMarket, // Save specifically for portfolio view
        createdAt: new Date().toISOString()
      };

      if (existing) {
        await db.netWorthSnapshots.update(existing.id!, snapshotData);
      } else {
        await db.netWorthSnapshots.add(snapshotData);
      }

      setStatusMsg({
        type: 'success',
        text: `Saved today's snapshot. Net worth: ${formatCurrency(total)}. Portfolio: ${formatCurrency(stocksVal + moneyMarket)}.`,
      });
    } catch (e) {
      console.error(e);
      setStatusMsg({ type: 'error', text: 'Error saving the daily net worth snapshot.' });
    }
  };

  const getAssetIcon = (type: string) => {
    switch (type) {
      case 'Real Estate': return <Building2 size={18} />;
      case 'Car': return <Car size={18} />;
      case 'Equipment': return <Briefcase size={18} />;
      default: return <Box size={18} />;
    }
  };

  const mmBalance = settings?.moneyMarketBalance || 0;
  const brokerageAccountTitle = settings?.brokerageAccountTitle || DEFAULT_BROKERAGE_ACCOUNT_TITLE;
  const brokerageAccountSubtitle = settings?.brokerageAccountSubtitle || DEFAULT_BROKERAGE_ACCOUNT_SUBTITLE;

  const handleResetFilters = () => {
    setTempFilters({
      showStocks: true,
      showETFs: true,
      showCash: true,
      largestFive: false
    });
  };

  const handleApplyFilters = () => {
    setActiveFilters({ ...tempFilters });
    setShowFilterModal(false);
  };

  const handleSort = (key: string) => {
     setSortConfig(current => ({
         key,
         direction: current.key === key && current.direction === 'desc' ? 'asc' : 'desc'
     }));
  };

  const updatePrices = async () => {
    if (!settings?.stockApiKey) {
      setStatusMsg({ type: 'error', text: 'Add a Finnhub API key in Settings before refreshing prices.' });
      return;
    }
    setIsRefreshing(true);
    setRefreshProgress({ current: 0, total: stocks?.length || 0 });

    try {
      if (!stocks) return;
      let completed = 0;
      for (const stock of stocks) {
        try {
          if (!TICKER_PATTERN.test(stock.ticker)) {
            throw new Error('Invalid ticker format.');
          }

          const params = new URLSearchParams({
            symbol: stock.ticker,
            token: settings.stockApiKey,
          });
          const res = await fetch(`https://finnhub.io/api/v1/quote?${params.toString()}`);
          const data = await res.json();
          if (data.c) { // Current price
             await db.stocks.update(stock.id!, {
               manualPrice: data.c,
               todaysChange: data.d,
               todaysChangePercent: data.dp,
               updatedAt: new Date().toISOString()
             });
          }
        } catch (e) {
          console.error(`Failed to update ${stock.ticker}`, e);
        }
        completed++;
        setRefreshProgress(prev => ({ ...prev, current: completed }));
        // Rate limiting precaution
        await new Promise(r => setTimeout(r, 200));
      }
      setStatusMsg({ type: 'success', text: `Price refresh completed for ${completed} holding${completed === 1 ? '' : 's'}.` });
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleAddStock = async () => {
     const ticker = newStock.ticker.trim().toUpperCase();
     const shares = parsePositiveAmount(newStock.shares);
     const cost = newStock.cost.trim() === '' ? 0 : parseNonNegativeAmount(newStock.cost);

     if (!ticker) {
       setStatusMsg({ type: 'error', text: 'Enter a ticker symbol before adding a holding.' });
       return;
     }
     if (!TICKER_PATTERN.test(ticker)) {
       setStatusMsg({ type: 'error', text: 'Ticker symbols may only use letters, numbers, dots, and dashes.' });
       return;
     }
     if (shares === null) {
       setStatusMsg({ type: 'error', text: 'Holding quantity must be a valid number greater than zero.' });
       return;
     }
     if (cost === null) {
       setStatusMsg({ type: 'error', text: 'Cost basis must be a valid number that is zero or greater.' });
       return;
     }

     await db.stocks.add({
        ticker,
        shares: shares,
        costBasis: cost,
        manualPrice: cost, // Init with cost
        updatedAt: new Date().toISOString()
     });

     setNewStock({ ticker: '', shares: '', cost: '' });
     setStatusMsg({ type: 'success', text: `Added ${ticker} to your holdings.` });
  };

  const filteredAndSortedStocks = useMemo(() => {
    if (!stocks) return [];
    let result = [...stocks];

    if (stockSearch) {
      const q = stockSearch.toLowerCase();
      result = result.filter(s => s.ticker.toLowerCase().includes(q));
    }

    const enriched = result.map(s => {
       const currentPrice = s.manualPrice || 0;
       const value = s.shares * currentPrice;
       const costBasis = s.costBasis || 0;
       const totalCost = s.shares * costBasis;
       const totalGain = value - totalCost;
       const totalGainPct = totalCost > 0 ? (totalGain / totalCost) * 100 : 0;
       const todayGain = (s.todaysChange || 0) * s.shares;

       return {
         ...s,
         price: currentPrice,
         value,
         cost: costBasis,
         todayGL: todayGain,
         todayGLPct: s.todaysChangePercent || 0,
         totalGL: totalGain,
         totalGLPct: totalGainPct,
         accountPercent: brokerageAccountValue > 0 ? (value / brokerageAccountValue) * 100 : 0
       };
    });

    if (activeFilters.largestFive) {
       enriched.sort((a, b) => b.value - a.value);
       // Take top 5
       return enriched.slice(0, 5).sort((a, b) => {
         const key = sortConfig.key as keyof typeof a;
         let valA = a[key] as any ?? 0;
         let valB = b[key] as any ?? 0;

         if (typeof valA === 'string') valA = valA.toLowerCase();
         if (typeof valB === 'string') valB = valB.toLowerCase();

         if (valA < valB) return sortConfig.direction === 'asc' ? -1 : 1;
         if (valA > valB) return sortConfig.direction === 'asc' ? 1 : -1;
         return 0;
       });
    }

    // Normal sort
    enriched.sort((a, b) => {
       const key = sortConfig.key as keyof typeof a;
       let valA = a[key] as any ?? 0;
       let valB = b[key] as any ?? 0;

       if (typeof valA === 'string') valA = valA.toLowerCase();
       if (typeof valB === 'string') valB = valB.toLowerCase();

       if (valA < valB) return sortConfig.direction === 'asc' ? -1 : 1;
       if (valA > valB) return sortConfig.direction === 'asc' ? 1 : -1;
       return 0;
    });

    return enriched;
  }, [stocks, stockSearch, activeFilters, sortConfig, brokerageAccountValue]);

  const SortIcon = ({ column }: { column: string }) => {
    if (sortConfig.key !== column) return <ArrowUpDown size={12} className="text-slate-300 ml-1 inline" />;
    return sortConfig.direction === 'asc'
      ? <ArrowUp size={12} className="text-blue-600 ml-1 inline" />
      : <ArrowDown size={12} className="text-blue-600 ml-1 inline" />;
  };

  return (
    <div className="space-y-8 pb-32">
      {statusMsg && (
        <div className={`px-4 py-3 rounded-xl border text-sm font-medium ${
          statusMsg.type === 'success'
            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
            : 'bg-rose-50 text-rose-700 border-rose-200'
        }`}>
          {statusMsg.text}
        </div>
      )}

      <div className="p-4 bg-blue-50/50 border border-blue-100 rounded-xl flex items-start gap-3">
        <Info size={18} className="text-blue-500 shrink-0 mt-0.5" />
        <p className="text-xs font-bold text-blue-700 uppercase tracking-tighter leading-relaxed">
          Liquid balances are maintained manually here. Transactions do not auto-update account balances, and portfolio view means stocks plus money market only.
        </p>
      </div>

      {/* 1. Liquid Assets Recap */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <LiquidAssetCard title="Money Market" balance={settings?.moneyMarketBalance || 0} icon={TrendingUp} iconColorClass="text-purple-600" onSave={(val) => handleUpdateLiquidAsset('moneyMarketBalance', val)} />
        <LiquidAssetCard title="Emergency Fund" balance={settings?.emergencyFundBalance || 0} icon={ShieldCheck} iconColorClass="text-slate-600" onSave={(val) => handleUpdateLiquidAsset('emergencyFundBalance', val)} />
        <LiquidAssetCard title="Checking" balance={settings?.checkingBalance || 0} icon={Building2} iconColorClass="text-blue-600" onSave={(val) => handleUpdateLiquidAsset('checkingBalance', val)} />
        <LiquidAssetCard title="Cash" balance={settings?.cashBalance || 0} icon={Wallet} iconColorClass="text-green-600" onSave={(val) => handleUpdateLiquidAsset('cashBalance', val)} />
      </div>

      {/* 2. Wealth Trajectory Chart — TradingView Style */}
      <div
        className="relative overflow-hidden rounded-[28px] border shadow-[0_24px_65px_rgba(15,23,42,0.32)]"
        style={{ background: TRADING_VIEW_THEME.background, borderColor: TRADING_VIEW_THEME.border }}
      >

          {/* Chart Header — TradingView style */}
          <div
            className="pointer-events-none absolute inset-0 opacity-90"
            style={{
              background: `
                radial-gradient(circle at top left, rgba(41,98,255,0.18), transparent 30%),
                radial-gradient(circle at top right, ${chartSummary.isPositive ? 'rgba(34,171,148,0.12)' : 'rgba(242,54,69,0.12)'}, transparent 28%),
                linear-gradient(180deg, rgba(255,255,255,0.02), transparent 42%)
              `,
            }}
          />
          <div className="relative z-10 border-b px-6 pb-5 pt-6" style={{ borderColor: 'rgba(120,123,134,0.14)' }}>
              <div className="flex flex-col gap-6 xl:flex-row xl:items-start xl:justify-between">
                  <div className="flex flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-3">
                        <div className="flex items-center gap-2">
                          <span className="h-2.5 w-2.5 rounded-full" style={{ background: chartTone, boxShadow: `0 0 18px ${chartTone}` }} />
                          <span className="text-[11px] font-semibold uppercase tracking-[0.22em]" style={{ color: TRADING_VIEW_THEME.muted }}>
                            Local Snapshot Feed
                          </span>
                        </div>
                        <div
                          className="rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.18em]"
                          style={{ borderColor: 'rgba(120,123,134,0.22)', color: TRADING_VIEW_THEME.muted, background: 'rgba(30,34,45,0.7)' }}
                        >
                          {chartSummary.points} data points
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-3">
                        <div
                          className="flex h-11 w-11 items-center justify-center rounded-2xl border"
                          style={{ borderColor: 'rgba(41,98,255,0.2)', background: 'rgba(41,98,255,0.12)', color: TRADING_VIEW_THEME.accent }}
                        >
                          {chartMetric === 'portfolio' ? <LineChart size={20} /> :
                           chartMetric === 'cash' ? <Wallet size={20} /> :
                           <TrendingUp size={20} />}
                        </div>
                        <div>
                          <h3 className="text-[26px] font-semibold leading-none tracking-tight" style={{ color: TRADING_VIEW_THEME.text }}>
                            {getMetricTitle()}
                          </h3>
                          <span className="mt-1 block text-sm" style={{ color: TRADING_VIEW_THEME.muted }}>
                            {getMetricSubtitle()}
                          </span>
                        </div>
                      </div>

                      {/* Current value + change — prominent like TradingView price display */}
                      <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
                        <span className="text-[42px] font-semibold leading-none tracking-[-0.03em] tabular-nums" style={{ color: TRADING_VIEW_THEME.text }}>
                          {formatCurrency(chartSummary.currentValue)}
                        </span>
                        {chartSummary.points > 1 && (
                          <div className="pb-1">
                            <div className="text-lg font-semibold leading-none tabular-nums" style={{ color: chartTone }}>
                              {chartSummary.periodChange >= 0 ? '+' : ''}{formatCurrency(chartSummary.periodChange)}
                              {' '}
                              ({chartSummary.periodChange >= 0 ? '+' : ''}{chartSummary.periodChangePercent.toFixed(2)}%)
                            </div>
                            <div className="mt-1 text-[11px] font-medium uppercase tracking-[0.18em]" style={{ color: TRADING_VIEW_THEME.muted }}>
                              Selected range change
                            </div>
                          </div>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium uppercase tracking-[0.18em]" style={{ color: TRADING_VIEW_THEME.muted }}>
                        <Clock size={13} />
                        <span>{chartSummary.latestLabel || 'No snapshots yet'}</span>
                        {chartSummary.points > 1 && (
                          <>
                            <span style={{ color: TRADING_VIEW_THEME.border }}>•</span>
                            <span>{chartSummary.startLabel} to {chartSummary.latestLabel}</span>
                          </>
                        )}
                      </div>
                  </div>

                  {/* View Switcher & Settings */}
                  <div className="flex w-full flex-col gap-4 xl:w-auto xl:min-w-[320px]">
                    {/* Scale & Metric Dropdown */}
                    <div className="relative" ref={scaleMenuRef}>
                      <button
                          onClick={() => setShowScaleMenu(!showScaleMenu)}
                          className="flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors"
                          style={{
                            color: showScaleMenu ? TRADING_VIEW_THEME.text : TRADING_VIEW_THEME.muted,
                            borderColor: showScaleMenu ? 'rgba(41,98,255,0.32)' : 'rgba(120,123,134,0.2)',
                            background: showScaleMenu ? 'rgba(41,98,255,0.12)' : 'rgba(30,34,45,0.72)',
                          }}
                          title="Chart Settings"
                      >
                          <Settings2 size={14} />
                          Chart Settings
                      </button>

                      {showScaleMenu && (
                        <div className="absolute right-0 top-full z-50 mt-2 w-64 rounded-2xl border p-2 shadow-2xl" style={{ background: 'rgba(22,27,38,0.98)', borderColor: TRADING_VIEW_THEME.border }}>
                            <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.2em]" style={{ color: TRADING_VIEW_THEME.muted }}>Display Data</div>
                            <button
                              onClick={() => { setChartMetric('portfolio'); setShowScaleMenu(false); }}
                              className={`w-full flex items-center justify-between px-3 py-2 rounded text-xs font-medium transition-colors`}
                              style={{ color: chartMetric === 'portfolio' ? '#2962ff' : '#d1d4dc', background: chartMetric === 'portfolio' ? '#2962ff1a' : 'transparent' }}
                            >
                              <span className="flex items-center gap-2"><LineChart size={14}/> Portfolio (Stocks & Money Market)</span>
                              {chartMetric === 'portfolio' && <Check size={14}/>}
                            </button>
                            <button
                              onClick={() => { setChartMetric('netWorth'); setShowScaleMenu(false); }}
                              className={`w-full flex items-center justify-between px-3 py-2 rounded text-xs font-medium transition-colors`}
                              style={{ color: chartMetric === 'netWorth' ? '#2962ff' : '#d1d4dc', background: chartMetric === 'netWorth' ? '#2962ff1a' : 'transparent' }}
                            >
                              <span className="flex items-center gap-2"><Layers size={14}/> Total Net Worth</span>
                              {chartMetric === 'netWorth' && <Check size={14}/>}
                            </button>
                            <button
                              onClick={() => { setChartMetric('cash'); setShowScaleMenu(false); }}
                              className={`w-full flex items-center justify-between px-3 py-2 rounded text-xs font-medium transition-colors`}
                              style={{ color: chartMetric === 'cash' ? '#2962ff' : '#d1d4dc', background: chartMetric === 'cash' ? '#2962ff1a' : 'transparent' }}
                            >
                              <span className="flex items-center gap-2"><Wallet size={14}/> Cash Equivalents</span>
                              {chartMetric === 'cash' && <Check size={14}/>}
                            </button>

                            <div className="my-1" style={{ height: 1, background: '#2a2e39' }} />

                            <div className="text-[10px] font-semibold uppercase tracking-wider px-2 py-1" style={{ color: '#787b86' }}>Scale Mode</div>
                            <button
                              onClick={() => { setScaleMode('auto'); setShowScaleMenu(false); }}
                              className={`w-full flex items-center justify-between px-3 py-2 rounded text-xs font-medium transition-colors`}
                              style={{ color: scaleMode === 'auto' ? '#2962ff' : '#d1d4dc', background: scaleMode === 'auto' ? '#2962ff1a' : 'transparent' }}
                            >
                              <span className="flex items-center gap-2"><Maximize2 size={14}/> Auto (Fit Data)</span>
                              {scaleMode === 'auto' && <Check size={14}/>}
                            </button>
                            <button
                              onClick={() => { setScaleMode('zero'); setShowScaleMenu(false); }}
                              className={`w-full flex items-center justify-between px-3 py-2 rounded text-xs font-medium transition-colors`}
                              style={{ color: scaleMode === 'zero' ? '#2962ff' : '#d1d4dc', background: scaleMode === 'zero' ? '#2962ff1a' : 'transparent' }}
                            >
                              <span className="flex items-center gap-2"><Minimize2 size={14}/> Regular (0-Based)</span>
                              {scaleMode === 'zero' && <Check size={14}/>}
                            </button>
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-2">
                      <div className="rounded-2xl border px-4 py-3" style={{ borderColor: 'rgba(120,123,134,0.18)', background: 'rgba(18,22,33,0.64)' }}>
                        <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.18em]" style={{ color: TRADING_VIEW_THEME.muted }}>
                          <ChevronUp size={12} />
                          Range High
                        </div>
                        <div className="mt-2 text-lg font-semibold tabular-nums" style={{ color: TRADING_VIEW_THEME.text }}>{formatCurrency(chartSummary.high)}</div>
                      </div>
                      <div className="rounded-2xl border px-4 py-3" style={{ borderColor: 'rgba(120,123,134,0.18)', background: 'rgba(18,22,33,0.64)' }}>
                        <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.18em]" style={{ color: TRADING_VIEW_THEME.muted }}>
                          <ChevronDown size={12} />
                          Range Low
                        </div>
                        <div className="mt-2 text-lg font-semibold tabular-nums" style={{ color: TRADING_VIEW_THEME.text }}>{formatCurrency(chartSummary.low)}</div>
                      </div>
                      <div className="rounded-2xl border px-4 py-3" style={{ borderColor: 'rgba(120,123,134,0.18)', background: 'rgba(18,22,33,0.64)' }}>
                        <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.18em]" style={{ color: TRADING_VIEW_THEME.muted }}>
                          <Activity size={12} />
                          Latest Move
                        </div>
                        <div className="mt-2 text-lg font-semibold tabular-nums" style={{ color: chartSummary.latestMove >= 0 ? TRADING_VIEW_THEME.up : TRADING_VIEW_THEME.down }}>
                          {chartSummary.latestMove >= 0 ? '+' : ''}{formatCurrency(chartSummary.latestMove)}
                        </div>
                      </div>
                      <div className="rounded-2xl border px-4 py-3" style={{ borderColor: 'rgba(120,123,134,0.18)', background: 'rgba(18,22,33,0.64)' }}>
                        <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.18em]" style={{ color: TRADING_VIEW_THEME.muted }}>
                          <BarChart3 size={12} />
                          Scale
                        </div>
                        <div className="mt-2 text-lg font-semibold tabular-nums" style={{ color: TRADING_VIEW_THEME.text }}>
                          {scaleMode === 'auto' ? 'Auto' : 'Zero'}
                        </div>
                      </div>
                    </div>
                  </div>
              </div>
          </div>

          {/* Chart Area */}
          <div className="relative px-2 pb-2 pt-3">
              <div className="pointer-events-none absolute bottom-6 left-6 z-10">
                <div className="text-[28px] font-black tracking-tight opacity-90" style={{ color: 'rgba(209,212,220,0.18)' }}>
                  SoloWealth
                </div>
                <div className="text-[11px] font-semibold uppercase tracking-[0.18em]" style={{ color: 'rgba(120,123,134,0.42)' }}>
                  Market-style local history
                </div>
              </div>
              <div className="h-[420px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 10, right: 22, left: 8, bottom: 42 }}>
                    <defs>
                      <linearGradient id="tvAreaFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={chartGradientTop}/>
                          <stop offset="72%" stopColor={chartGradientBottom}/>
                          <stop offset="100%" stopColor="rgba(0,0,0,0)"/>
                      </linearGradient>
                      <linearGradient id="tvStrokeGlow" x1="0" y1="0" x2="1" y2="0">
                          <stop offset="0%" stopColor={chartTone}/>
                          <stop offset="100%" stopColor={chartTone}/>
                      </linearGradient>
                      <filter id="tvLineGlow" x="-30%" y="-30%" width="160%" height="160%">
                        <feDropShadow dx="0" dy="0" stdDeviation="4" floodColor={chartTone} floodOpacity="0.28" />
                      </filter>
                    </defs>
                    <CartesianGrid
                      horizontal={true}
                      vertical={true}
                      stroke={TRADING_VIEW_THEME.grid}
                      strokeOpacity={0.72}
                    />
                    <XAxis
                      dataKey="label"
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: TRADING_VIEW_THEME.muted, fontSize: 11, fontWeight: 500 }}
                      minTickGap={28}
                      dy={14}
                      tickMargin={6}
                    />
                    <YAxis
                      orientation="right"
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: TRADING_VIEW_THEME.muted, fontSize: 11, fontWeight: 500 }}
                      domain={chartYAxisDomain as [number, number]}
                      tickFormatter={formatChartAxisValue}
                      width={68}
                      tickMargin={10}
                    />
                    <Tooltip
                      content={<CustomChartTooltip />}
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
                      stroke="url(#tvStrokeGlow)"
                      strokeWidth={2.4}
                      fill="url(#tvAreaFill)"
                      filter="url(#tvLineGlow)"
                      dot={false}
                      activeDot={{ r: 4.5, fill: chartTone, strokeWidth: 2, stroke: TRADING_VIEW_THEME.background }}
                      isAnimationActive={false}
                    />
                </AreaChart>
              </ResponsiveContainer>
              </div>
          </div>
          <div className="relative z-10 border-t px-6 py-4" style={{ borderColor: 'rgba(120,123,134,0.14)', background: 'rgba(16,21,31,0.68)' }}>
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                {chartViewOptions.map(option => (
                  <button
                    key={option.value}
                    onClick={() => setChartView(option.value)}
                    className="rounded-full border px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] transition-all"
                    style={chartView === option.value
                      ? {
                          color: '#ffffff',
                          background: chartTone,
                          borderColor: chartTone,
                          boxShadow: `0 10px 24px ${chartSummary.isPositive ? 'rgba(34,171,148,0.22)' : 'rgba(242,54,69,0.22)'}`,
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

              <div className="flex flex-wrap items-center gap-3 text-xs font-medium" style={{ color: TRADING_VIEW_THEME.muted }}>
                <div className="flex items-center gap-2">
                  <Banknote size={13} />
                  <span>Current: {formatCurrency(chartSummary.currentValue)}</span>
                </div>
                <span style={{ color: TRADING_VIEW_THEME.border }}>|</span>
                <span>{scaleMode === 'auto' ? 'Auto-fit scale' : 'Zero-based scale'}</span>
                <span style={{ color: TRADING_VIEW_THEME.border }}>|</span>
                <span>{chartSummary.points} snapshots loaded</span>
              </div>
            </div>
          </div>
      </div>

      {/* 3. Redesigned Stock Holdings (Fidelity Style) */}
      <div className="bg-white rounded-lg shadow-sm border border-slate-200 overflow-hidden relative">

        {/* Table Header Section */}
        <div className="bg-slate-50 border-b border-slate-200 p-4 flex flex-col md:flex-row justify-between items-center gap-4">
          <div className="flex items-center gap-4">
            <h3 className="text-lg font-black text-slate-900 tracking-tight">Positions</h3>
            <div className="flex items-center gap-1 bg-white border border-slate-200 rounded px-2 py-1 shadow-inner">
              <Search size={14} className="text-slate-400" />
              <input
                placeholder="Find symbol"
                className="text-xs outline-none w-24 bg-transparent"
                value={stockSearch}
                onChange={e => setStockSearch(e.target.value)}
              />
            </div>
          </div>
          <div className="flex items-center gap-4">
             <button
                onClick={updatePrices}
                disabled={isRefreshing}
                className="text-xs font-bold text-blue-700 hover:text-blue-900 flex items-center gap-1 transition-colors"
             >
               <RefreshCw size={14} className={isRefreshing ? 'animate-spin' : ''} />
               Refresh Prices
             </button>
             <button
                onClick={() => {
                  setTempFilters({ ...activeFilters });
                  setShowFilterModal(!showFilterModal);
                }}
                className={`text-xs font-bold flex items-center gap-1 transition-colors ${showFilterModal ? 'text-blue-900 underline' : 'text-blue-700 hover:text-blue-900'}`}
             >
               <SlidersHorizontal size={14} /> Customize
             </button>
          </div>
        </div>

        {/* Fidelity Filter Modal Implementation */}
        {showFilterModal && (
          <div className="absolute right-4 top-14 z-50 w-80 bg-white border border-slate-200 rounded-2xl shadow-2xl p-6 animate-in fade-in zoom-in-95 duration-200">
             <div className="flex justify-between items-start mb-6">
                <h4 className="text-2xl font-black text-slate-900 leading-tight">Filter your positions</h4>
                <button onClick={() => setShowFilterModal(false)} className="text-slate-400 hover:text-slate-600 p-1">
                   <X size={20} />
                </button>
             </div>

             <div className="space-y-6">
                {/* Investment Types Section */}
                <div className="space-y-4">
                   <h5 className="text-base font-black text-slate-900">Investment types</h5>
                   <div className="flex flex-wrap gap-x-6 gap-y-2">
                      <label className="flex items-center gap-2 cursor-pointer group">
                        <input
                          type="checkbox"
                          className="w-5 h-5 rounded border-2 border-slate-900 accent-blue-600 cursor-pointer"
                          checked={tempFilters.showStocks}
                          onChange={e => setTempFilters({...tempFilters, showStocks: e.target.checked})}
                        />
                        <span className="text-sm font-bold text-slate-800">Stocks</span>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer group">
                        <input
                          type="checkbox"
                          className="w-5 h-5 rounded border-2 border-slate-900 accent-blue-600 cursor-pointer"
                          checked={tempFilters.showETFs}
                          onChange={e => setTempFilters({...tempFilters, showETFs: e.target.checked})}
                        />
                        <span className="text-sm font-bold text-slate-800">ETFs</span>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer group">
                        <input
                          type="checkbox"
                          className="w-5 h-5 rounded border-2 border-slate-900 accent-blue-600 cursor-pointer"
                          checked={tempFilters.showCash}
                          onChange={e => setTempFilters({...tempFilters, showCash: e.target.checked})}
                        />
                        <span className="text-sm font-bold text-slate-800">Cash</span>
                      </label>
                   </div>
                </div>

                {/* Investment Attributes Section */}
                <div className="space-y-4">
                   <h5 className="text-base font-black text-slate-900">Investment attributes</h5>
                   <label className="flex items-center gap-2 cursor-pointer group">
                      <input
                        type="checkbox"
                        className="w-5 h-5 rounded border-2 border-slate-900 accent-blue-600 cursor-pointer"
                        checked={tempFilters.largestFive}
                        onChange={e => setTempFilters({...tempFilters, largestFive: e.target.checked})}
                      />
                      <span className="text-sm font-bold text-slate-800">Largest five holdings</span>
                   </label>
                </div>

                {/* Modal Buttons */}
                <div className="flex items-center justify-between pt-4 border-t border-slate-100 mt-2">
                   <button
                      onClick={handleResetFilters}
                      className="text-sm font-black text-slate-900 px-6 py-2.5 border-2 border-slate-900 rounded-full hover:bg-slate-50 transition-colors"
                   >
                      Reset all
                   </button>
                   <button
                      onClick={handleApplyFilters}
                      className="text-sm font-black text-white px-10 py-2.5 bg-[#42800a] rounded-full hover:bg-[#346508] shadow-lg transition-all"
                   >
                      Apply
                   </button>
                </div>
             </div>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse table-fixed min-w-[900px]">
            <thead className="bg-slate-50 border-b border-slate-300">
              <tr className="text-[11px] font-bold text-slate-800">
                <th className="p-3 w-36 border-r border-slate-200 cursor-pointer hover:bg-slate-100" onClick={() => handleSort('ticker')}>
                  <div className="flex items-center">Symbol <SortIcon column="ticker" /></div>
                </th>
                <th className="p-3 w-28 border-r border-slate-200 cursor-pointer hover:bg-slate-100 text-right" onClick={() => handleSort('price')}>
                  <div className="flex items-center justify-end">Last price <SortIcon column="price" /></div>
                </th>
                <th className="p-3 w-40 border-r border-slate-200 text-right">
                  <div className="flex flex-col items-end gap-1">
                    <div className="flex items-center">Today's gain/loss</div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => handleSort('todayGL')}
                        className={`px-1.5 py-0.5 rounded border ${sortConfig.key === 'todayGL' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-600 border-slate-300'} hover:border-blue-500 flex items-center gap-0.5`}
                      >
                        $ <SortIcon column="todayGL" />
                      </button>
                      <button
                        onClick={() => handleSort('todayGLPct')}
                        className={`px-1.5 py-0.5 rounded border ${sortConfig.key === 'todayGLPct' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-600 border-slate-300'} hover:border-blue-500 flex items-center gap-0.5`}
                      >
                        % <SortIcon column="todayGLPct" />
                      </button>
                    </div>
                  </div>
                </th>
                <th className="p-3 w-40 border-r border-slate-200 text-right">
                  <div className="flex flex-col items-end gap-1">
                    <div className="flex items-center">Total gain/loss</div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => handleSort('totalGL')}
                        className={`px-1.5 py-0.5 rounded border ${sortConfig.key === 'totalGL' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-600 border-slate-300'} hover:border-blue-500 flex items-center gap-0.5`}
                      >
                        $ <SortIcon column="totalGL" />
                      </button>
                      <button
                        onClick={() => handleSort('totalGLPct')}
                        className={`px-1.5 py-0.5 rounded border ${sortConfig.key === 'totalGLPct' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-600 border-slate-300'} hover:border-blue-500 flex items-center gap-0.5`}
                      >
                        % <SortIcon column="totalGLPct" />
                      </button>
                    </div>
                  </div>
                </th>
                <th className="p-3 w-28 border-r border-slate-200 cursor-pointer hover:bg-slate-100 text-right" onClick={() => handleSort('value')}>
                  <div className="flex items-center justify-end">Current value <SortIcon column="value" /></div>
                </th>
                <th className="p-3 w-24 border-r border-slate-200 cursor-pointer hover:bg-slate-100 text-right" onClick={() => handleSort('accountPercent')}>
                  <div className="flex items-center justify-end">% of account <SortIcon column="accountPercent" /></div>
                </th>
                <th className="p-3 w-24 border-r border-slate-200 cursor-pointer hover:bg-slate-100 text-right" onClick={() => handleSort('shares')}>
                  <div className="flex items-center justify-end">Quantity <SortIcon column="shares" /></div>
                </th>
                <th className="p-3 w-36 border-r border-slate-200 cursor-pointer hover:bg-slate-100 text-right" onClick={() => handleSort('cost')}>
                  <div className="flex items-center justify-end">Cost basis <SortIcon column="cost" /></div>
                </th>
                <th className="p-3 w-20">Actions</th>
              </tr>
            </thead>
            <tbody className="text-[11px] divide-y divide-slate-200">

              {/* Account Header Row */}
              <tr className="bg-slate-100/50 font-bold border-t border-slate-300">
                <td colSpan={4} className="p-3">
                   <div className="flex items-center gap-2">
                      <span className="text-sm font-black text-slate-800">{brokerageAccountTitle}</span>
                      {brokerageAccountSubtitle && (
                        <span className="text-slate-400 font-normal">{brokerageAccountSubtitle}</span>
                      )}
                   </div>
                </td>
                <td className="p-3 text-right text-sm font-black">{formatCurrency(brokerageAccountValue)}</td>
                <td className="p-3 text-right">100.00%</td>
                <td colSpan={3} className="p-3"></td>
              </tr>

              {/* Cash Row - Based on Money Market balance - Respects "Show Cash" filter */}
              {activeFilters.showCash && (
                <tr className="hover:bg-slate-50 transition-colors">
                  <td className="p-3 border-r border-slate-100">
                    <div className="font-bold text-slate-800">Cash</div>
                    <div className="text-[9px] text-slate-400 uppercase tracking-tighter">Held in Money Market</div>
                  </td>
                  <td className="p-3 border-r border-slate-100 text-right"></td>
                  <td className="p-3 border-r border-slate-100 text-right"></td>
                  <td className="p-3 border-r border-slate-100 text-right"></td>
                  <td className="p-3 border-r border-slate-100 text-right font-bold">{formatCurrency(mmBalance)}</td>
                  <td className="p-3 border-r border-slate-100 text-right">{brokerageAccountValue > 0 ? ((mmBalance / brokerageAccountValue) * 100).toFixed(2) : 0}%</td>
                  <td colSpan={3} className="p-3"></td>
                </tr>
              )}

              {/* Holdings Rows */}
              {filteredAndSortedStocks.map((s, idx) => {
                const currentPrice = s.manualPrice || 0;
                const value = s.shares * currentPrice;
                const costBasis = s.costBasis || 0;
                const totalCost = s.shares * costBasis;
                const totalGain = s.totalGL || 0;
                const totalGainPct = s.totalGLPct || 0;
                const todayGain = s.todayGL || 0;
                const accountPercent = s.accountPercent || 0;
                const isEditing = editingStock?.id === s.id;

                const gainColor = (val: number) => val >= 0 ? 'text-[#008800]' : 'text-[#cc0000]';
                const sign = (val: number) => val >= 0 ? '+' : '';

                return (
                  <tr key={s.id} className={`${idx % 2 === 1 ? 'bg-slate-50/50' : 'bg-white'} hover:bg-blue-50/30 group transition-colors`}>
                    <td className="p-3 border-r border-slate-200">
                      <div className="flex flex-col">
                        <span className="font-black text-[13px] text-slate-900">{s.ticker}</span>
                        <span className="text-[9px] text-slate-500 font-bold uppercase tracking-tighter">Market Participant Co.</span>
                      </div>
                    </td>
                    <td className="p-3 border-r border-slate-200 text-right">
                       <div className="font-bold text-slate-800">${currentPrice.toFixed(2)}</div>
                       <div className={`text-[9px] font-bold ${gainColor(s.todaysChange || 0)}`}>
                         {sign(s.todaysChange || 0)}{s.todaysChange?.toFixed(2)}
                       </div>
                    </td>
                    <td className="p-3 border-r border-slate-200 text-right">
                       <div className={`font-bold ${gainColor(todayGain)} ${sortConfig.key === 'todayGL' ? 'bg-yellow-50 px-1 rounded' : ''}`}>
                         {sign(todayGain)}{formatCurrency(todayGain)}
                       </div>
                       <div className={`text-[9px] font-bold ${gainColor(s.todaysChangePercent || 0)} ${sortConfig.key === 'todayGLPct' ? 'bg-yellow-50 px-1 rounded' : ''}`}>
                         {sign(s.todaysChangePercent || 0)}{s.todaysChangePercent?.toFixed(2)}%
                       </div>
                    </td>
                    <td className="p-3 border-r border-slate-200 text-right">
                       <div className={`font-bold ${gainColor(totalGain)} ${sortConfig.key === 'totalGL' ? 'bg-yellow-50 px-1 rounded' : ''}`}>
                         {sign(totalGain)}{formatCurrency(totalGain)}
                       </div>
                       <div className={`text-[9px] font-bold ${gainColor(totalGainPct)} ${sortConfig.key === 'totalGLPct' ? 'bg-yellow-50 px-1 rounded' : ''}`}>
                         {sign(totalGainPct)}{totalGainPct.toFixed(2)}%
                       </div>
                    </td>
                    <td className="p-3 border-r border-slate-200 text-right font-bold text-slate-900">
                       {formatCurrency(value)}
                    </td>
                    <td className="p-3 border-r border-slate-200 text-right text-slate-700">
                       {accountPercent.toFixed(2)}%
                    </td>
                    <td className="p-3 border-r border-slate-200 text-right">
                       {isEditing ? (
                         <DecimalInput
                            className="w-16 bg-white border border-blue-500 rounded p-1 text-right text-[11px] font-black outline-none"
                            value={editingStock.shares}
                            maxDecimalPlaces={6}
                            onChangeValue={shares => setEditingStock({...editingStock, shares})}
                         />
                       ) : (
                         <span className="font-bold text-slate-800">{s.shares}</span>
                       )}
                    </td>
                    <td className="p-3 border-r border-slate-200 text-right">
                       {isEditing ? (
                         <DecimalInput
                            className="w-20 bg-white border border-blue-500 rounded p-1 text-right text-[11px] font-black outline-none"
                            value={editingStock.cost}
                            maxDecimalPlaces={2}
                            onChangeValue={cost => setEditingStock({...editingStock, cost})}
                         />
                       ) : (
                         <div className="flex flex-col">
                           <span className="font-bold text-slate-800">{formatCurrency(totalCost)}</span>
                           <span className="text-[9px] text-slate-400 font-bold">{formatCurrency(costBasis)} / Share</span>
                         </div>
                       )}
                    </td>
                    <td className="p-3">
                       <div className="flex items-center justify-end">
                          {/* Row Actions */}
                          {isEditing ? (
                            <div className="flex gap-1">
                               <button
                                  onClick={async () => {
                                    const shares = parsePositiveAmount(editingStock.shares);
                                    const costBasis = parseNonNegativeAmount(editingStock.cost.trim() === '' ? '0' : editingStock.cost);

                                    if (shares === null || costBasis === null) {
                                      setStatusMsg({
                                        type: 'error',
                                        text: 'Holding edits require a quantity greater than zero and a cost basis that is zero or greater.',
                                      });
                                      return;
                                    }

                                    await db.stocks.update(s.id!, {
                                      shares,
                                      costBasis,
                                    });
                                    setEditingStock(null);
                                    setStatusMsg({ type: 'success', text: `Updated ${s.ticker}.` });
                                  }}
                                  className="text-emerald-600 p-1 hover:bg-emerald-50 rounded"
                               >
                                  <Check size={14} />
                               </button>
                               <button onClick={() => setEditingStock(null)} className="text-slate-400 p-1 hover:bg-slate-100 rounded">
                                  <X size={14} />
                               </button>
                            </div>
                          ) : (
                            <div className="opacity-0 group-hover:opacity-100 flex items-center gap-1 transition-opacity">
                               <button
                                  onClick={() => setEditingStock({ id: s.id!, shares: s.shares.toString(), cost: (s.costBasis || 0).toString() })}
                                  className="text-blue-600 p-1 hover:bg-blue-50 rounded"
                               >
                                  <Edit2 size={12} />
                               </button>
                               <button onClick={() => db.stocks.delete(s.id!)} className="text-red-400 p-1 hover:bg-red-50 rounded">
                                  <Trash2 size={12} />
                               </button>
                            </div>
                          )}
                       </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Add Entry Bar (Fidelity Style Footer Form) */}
        <div className="p-4 bg-slate-100 border-t border-slate-300">
           <div className="flex flex-wrap items-center gap-4">
              <span className="text-[11px] font-black text-slate-600 uppercase">Trade/Add Holding:</span>
              <div className="flex gap-2">
                 <input
                    placeholder="Symbol"
                    className="w-24 bg-white border border-slate-300 p-1.5 rounded text-[11px] font-bold uppercase outline-none focus:ring-1 focus:ring-blue-500 shadow-inner"
                    value={newStock.ticker}
                    onChange={e => setNewStock({...newStock, ticker: e.target.value})}
                 />
                 <DecimalInput
                    placeholder="Quantity"
                    className="w-20 bg-white border border-slate-300 p-1.5 rounded text-[11px] font-bold outline-none focus:ring-1 focus:ring-blue-500 shadow-inner"
                    value={newStock.shares}
                    maxDecimalPlaces={6}
                    onChangeValue={shares => setNewStock({...newStock, shares})}
                 />
                 <DecimalInput
                    placeholder="Cost basis"
                    className="w-24 bg-white border border-slate-300 p-1.5 rounded text-[11px] font-bold outline-none focus:ring-1 focus:ring-blue-500 shadow-inner"
                    value={newStock.cost}
                    maxDecimalPlaces={2}
                    onChangeValue={cost => setNewStock({...newStock, cost})}
                 />
                 <button
                    onClick={handleAddStock}
                    className="bg-blue-700 text-white px-4 py-1.5 rounded text-[11px] font-black hover:bg-blue-800 shadow-md transition-all active:scale-95"
                 >
                   ADD TO PORTFOLIO
                 </button>
              </div>
           </div>
        </div>
      </div>

      {/* 4. Physical Inventory */}
      <div className="bg-white rounded-lg shadow-sm border border-slate-200 overflow-hidden">
        <div className="p-4 bg-slate-50 border-b border-slate-200">
           <h3 className="text-lg font-black text-slate-900 tracking-tight flex items-center gap-2">
             <Car size={18} className="text-purple-600"/> Physical Inventory
           </h3>
        </div>

        {/* Add Asset Form */}
        <div className="p-4 bg-slate-50/50 border-b border-slate-200">
           <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
              <input placeholder="Asset Name" className="bg-white border border-slate-300 p-2 rounded text-[11px] font-bold outline-none focus:ring-1 focus:ring-purple-500" value={newAsset.name} onChange={e => setNewAsset({...newAsset, name: e.target.value})} />
              <select className="bg-white border border-slate-300 p-2 rounded text-[11px] font-bold outline-none" value={newAsset.type} onChange={e => setNewAsset({...newAsset, type: e.target.value as any})}>
                <option>Car</option><option>Real Estate</option><option>Equipment</option><option>Other</option>
              </select>
              <DecimalInput placeholder="Current Value ($)" maxDecimalPlaces={2} className="bg-white border border-slate-300 p-2 rounded text-[11px] font-bold outline-none" value={newAsset.value} onChangeValue={value => setNewAsset({...newAsset, value})} />
              <button
                onClick={async () => {
                  const value = parsePositiveAmount(newAsset.value);
                  if(!newAsset.name.trim()) {
                    setStatusMsg({ type: 'error', text: 'Enter an asset name before saving.' });
                    return;
                  }
                  if (value === null) {
                    setStatusMsg({ type: 'error', text: 'Asset value must be a valid number greater than zero.' });
                    return;
                  }

                  await db.assets.add({ name: newAsset.name.trim(), type: newAsset.type as any, value, updatedAt: new Date().toISOString() });
                  setNewAsset({name: '', type: 'Other', value: '', purchasePrice: '', notes: ''});
                  setStatusMsg({ type: 'success', text: 'Manual asset added.' });
                }}
                className="bg-purple-700 text-white font-black rounded text-[11px] hover:bg-purple-800"
              >
                ADD ASSET
              </button>
           </div>
        </div>

        <div className="divide-y divide-slate-100">
           {assets?.map(a => (
              <div key={a.id} className="p-4 bg-white hover:bg-slate-50 flex items-center justify-between text-[11px] group">
                 <div className="flex items-center gap-4">
                    <div className="p-2 bg-purple-50 text-purple-600 rounded">{getAssetIcon(a.type)}</div>
                    <div>
                       <div className="font-black text-slate-800">{a.name}</div>
                       <div className="text-[9px] text-slate-400 uppercase">{a.type}</div>
                    </div>
                 </div>
                 <div className="flex items-center gap-8">
                    <div className="text-right">
                       {editingAsset?.id === a.id ? (
                         <div className="flex items-center gap-2">
                            <DecimalInput
                               autoFocus
                               className="w-24 bg-white border border-purple-500 rounded p-1 text-right text-[11px] font-black outline-none"
                               value={editingAsset.value}
                               maxDecimalPlaces={2}
                               onChangeValue={value => setEditingAsset({...editingAsset, value})}
                               onKeyDown={e => e.key === 'Enter' && (async () => {
                                 const value = parsePositiveAmount(editingAsset.value);
                                 if (value === null) {
                                   setStatusMsg({ type: 'error', text: 'Asset value must be a valid number greater than zero.' });
                                   return;
                                 }
                                 await db.assets.update(a.id!, { value, updatedAt: new Date().toISOString() });
                                 setEditingAsset(null);
                                 setStatusMsg({ type: 'success', text: `Updated ${a.name}.` });
                               })()}
                            />
                            <button
                               onClick={async () => {
                                 const value = parsePositiveAmount(editingAsset.value);
                                 if (value === null) {
                                   setStatusMsg({ type: 'error', text: 'Asset value must be a valid number greater than zero.' });
                                   return;
                                 }
                                 await db.assets.update(a.id!, { value, updatedAt: new Date().toISOString() });
                                 setEditingAsset(null);
                                 setStatusMsg({ type: 'success', text: `Updated ${a.name}.` });
                               }}
                               className="text-emerald-600 p-1 hover:bg-emerald-50 rounded"
                            >
                               <Check size={14} />
                            </button>
                            <button onClick={() => setEditingAsset(null)} className="text-slate-400 p-1 hover:bg-slate-100 rounded">
                               <X size={14} />
                            </button>
                         </div>
                       ) : (
                         <div className="font-black text-slate-900">{formatCurrency(a.value)}</div>
                       )}
                    </div>
                    <div className="flex items-center gap-2">
                       {!editingAsset && (
                         <button
                            onClick={() => setEditingAsset({ id: a.id!, value: a.value.toString() })}
                            className="opacity-0 group-hover:opacity-100 text-slate-300 hover:text-blue-600 transition-all"
                         >
                            <Edit2 size={14} />
                         </button>
                       )}
                       <button onClick={() => db.assets.delete(a.id!)} className="text-slate-300 hover:text-red-600 transition-colors"><Trash2 size={14}/></button>
                    </div>
                 </div>
              </div>
           ))}
        </div>
      </div>

       {/* Floating Snapshot Action */}
       <div className="fixed bottom-8 right-8 z-40">
          <button
            onClick={handleUpdateSnapshot}
            className="bg-[#008800] text-white px-6 py-4 rounded-2xl font-black text-sm shadow-2xl hover:bg-green-800 hover:scale-105 active:scale-95 transition-all flex items-center gap-3 backdrop-blur-sm bg-opacity-95 ring-4 ring-white"
          >
             <Save size={18} /> Daily Net Worth Snapshot
          </button>
       </div>

    </div>
  );
};
