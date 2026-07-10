
import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/index';
import { formatCurrency, getCurrentMonthKey } from '../utils/formatters';
import { format } from 'date-fns';
import { parseNonNegativeAmount, parsePositiveAmount } from '../utils/validation';
import { ensureBrokerageAccounts, getBrokerageAccountCashTotal } from '../utils/brokerageAccounts';
import { DecimalInput } from '../components/DecimalInput';
import {
  RefreshCw, Plus, Trash2, TrendingUp,
  DollarSign, Car, Edit2, Save, X,
  ArrowUpDown, ArrowUp, ArrowDown,
  Building2, Wallet, ShieldCheck, Search,
  PieChart as PieChartIcon,
  Calendar,
  Briefcase,
  Box,
  Hash,
  ChevronDown,
  ChevronUp,
  Check,
  MoreVertical,
  Percent,
  RotateCcw,
  Maximize2,
  Minimize2,
  Settings2,
  LineChart,
  Layers,
  Coins,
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

type LiquidAssetField = 'emergencyFundBalance' | 'checkingBalance' | 'cashBalance';

const LIQUID_ASSET_ROWS: Array<{
  field: LiquidAssetField;
  title: string;
  icon: typeof ShieldCheck;
  iconColorClass: string;
}> = [
  { field: 'emergencyFundBalance', title: 'Emergency Fund', icon: ShieldCheck, iconColorClass: 'text-slate-600' },
  { field: 'checkingBalance', title: 'Checking', icon: Building2, iconColorClass: 'text-blue-600' },
  { field: 'cashBalance', title: 'Cash', icon: Wallet, iconColorClass: 'text-green-600' },
];

export const Assets = () => {
  const [newStock, setNewStock] = useState({ ticker: '', shares: '', cost: '' });
  const [newAsset, setNewAsset] = useState({ name: '', type: 'Other', value: '', purchasePrice: '', notes: '' });
  const [stockSearch, setStockSearch] = useState('');
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Filter defaults for positions display
  const [activeFilters] = useState({
    showStocks: true,
    showETFs: true,
    showCash: true,
    largestFive: false
  });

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
  const [isSnapshotExpanded, setIsSnapshotExpanded] = useState(true);
  const [isPositionsSectionExpanded, setIsPositionsSectionExpanded] = useState(true);
  const [isPhysicalInventoryExpanded, setIsPhysicalInventoryExpanded] = useState(true);
  const [isLiquidAssetsExpanded, setIsLiquidAssetsExpanded] = useState(true);
  const [editingLiquidAsset, setEditingLiquidAsset] = useState<{ field: LiquidAssetField; value: string } | null>(null);
  const [expandedAccounts, setExpandedAccounts] = useState<Record<number, boolean>>({});
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [editingAccount, setEditingAccount] = useState<{ id?: number; title: string; subtitle?: string } | null>(null);
  const [accountForm, setAccountForm] = useState({ title: '', subtitle: '' });
  const [editingAccountCash, setEditingAccountCash] = useState<{ accountId: number; value: string } | null>(null);
  const [newStockAccountId, setNewStockAccountId] = useState<number | ''>('');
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
  const brokerageAccounts = useLiveQuery(() => db.brokerageAccounts.orderBy('sortOrder').toArray());

  useEffect(() => {
    void ensureBrokerageAccounts();
  }, []);

  useEffect(() => {
    if (!brokerageAccounts?.length || newStockAccountId !== '') return;
    setNewStockAccountId(brokerageAccounts[0].id!);
  }, [brokerageAccounts, newStockAccountId]);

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
            case 'portfolio': return s.stocks + (s.moneyMarket || 0); // Stocks + account cash total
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
            timestamp: d.getTime(),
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
            timestamp: d.getTime(),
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
          timestamp: new Date(Number(year), 0, 1).getTime(),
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
      case 'portfolio': return 'Stocks + Account Cash';
      case 'cash': return 'Checking, Cash, Emergency Fund & Account Cash';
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
    if (!settings) return getBrokerageAccountCashTotal(brokerageAccounts);
    return (settings.cashBalance || 0) + (settings.checkingBalance || 0) + (settings.emergencyFundBalance || 0) +
      getBrokerageAccountCashTotal(brokerageAccounts);
  }, [settings, brokerageAccounts]);

  const liquidAssetsTotal = useMemo(() => {
    if (!settings) return 0;
    return (settings.cashBalance || 0) + (settings.checkingBalance || 0) + (settings.emergencyFundBalance || 0);
  }, [settings]);

  const getLiquidAssetBalance = (field: LiquidAssetField) => settings?.[field] || 0;

  const handleSaveLiquidAssetEdit = async () => {
    if (!editingLiquidAsset) return;

    const parsed = parseNonNegativeAmount(
      editingLiquidAsset.value.trim() === '' ? '0' : editingLiquidAsset.value
    );
    if (parsed === null) {
      setStatusMsg({ type: 'error', text: 'Enter a valid balance that is zero or greater.' });
      return;
    }

    await handleUpdateLiquidAsset(editingLiquidAsset.field, parsed);
    setEditingLiquidAsset(null);
    setStatusMsg({ type: 'success', text: 'Liquid balance updated.' });
  };

  const brokerageAccountCashTotal = useMemo(
    () => getBrokerageAccountCashTotal(brokerageAccounts),
    [brokerageAccounts]
  );

  // Positions aggregate across all brokerage accounts
  const totalPositionsValue = useMemo(() => {
    if (!stocks || !brokerageAccounts) return 0;
    const stockValue = stocks.reduce((acc, s) => acc + (s.shares * (s.manualPrice || 0)), 0);
    const accountCash = brokerageAccounts.reduce((acc, account) => acc + (account.cashBalance || 0), 0);
    return stockValue + accountCash;
  }, [stocks, brokerageAccounts]);

  // Asset Metrics
  const assetSummary = useMemo(() => {
    if (!assets) return { totalValue: 0, totalAppreciation: 0, count: 0 };
    const total = assets.reduce((acc, a) => acc + a.value, 0);
    const cost = assets.reduce((acc, a) => acc + (a.purchasePrice || a.value), 0);
    return { totalValue: total, totalAppreciation: total - cost, count: assets.length };
  }, [assets]);

  const syncTodaySnapshotCash = async (nextTotalCash: number, nextAccountCash: number) => {
    const today = format(new Date(), 'yyyy-MM-dd');
    const existing = await db.netWorthSnapshots.where('date').equals(today).first();

    if (existing) {
      const newTotal = nextTotalCash + existing.stocks + existing.assets;
      await db.netWorthSnapshots.update(existing.id!, {
        cash: nextTotalCash,
        moneyMarket: nextAccountCash,
        total: newTotal,
      });
    }
  };

  const handleUpdateLiquidAsset = async (field: 'cashBalance' | 'checkingBalance' | 'emergencyFundBalance', val: number) => {
     if (!settings) return;
     await db.settings.update(settings.id!, { [field]: val });

     const nextTotalCash =
       (field === 'cashBalance' ? val : (settings.cashBalance || 0)) +
       (field === 'checkingBalance' ? val : (settings.checkingBalance || 0)) +
       (field === 'emergencyFundBalance' ? val : (settings.emergencyFundBalance || 0)) +
       brokerageAccountCashTotal;

     await syncTodaySnapshotCash(nextTotalCash, brokerageAccountCashTotal);
  };

  const handleUpdateSnapshot = async () => {
    const today = format(new Date(), 'yyyy-MM-dd');
    const currentMonth = getCurrentMonthKey();

    const cash = totalCash;
    const stocksVal = portfolioSummary.marketValue;
    const assetsVal = assetSummary.totalValue;
    const total = cash + stocksVal + assetsVal;
    const moneyMarket = brokerageAccountCashTotal;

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


  const sortEnrichedStocks = <T extends Record<string, any>>(items: T[]) => {
    const sorted = [...items];

    if (activeFilters.largestFive) {
      sorted.sort((a, b) => b.value - a.value);
      return sorted.slice(0, 5).sort((a, b) => {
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

    sorted.sort((a, b) => {
      const key = sortConfig.key as keyof typeof a;
      let valA = a[key] as any ?? 0;
      let valB = b[key] as any ?? 0;

      if (typeof valA === 'string') valA = valA.toLowerCase();
      if (typeof valB === 'string') valB = valB.toLowerCase();

      if (valA < valB) return sortConfig.direction === 'asc' ? -1 : 1;
      if (valA > valB) return sortConfig.direction === 'asc' ? 1 : -1;
      return 0;
    });

    return sorted;
  };

  const positionAccountGroups = useMemo(() => {
    if (!stocks || !brokerageAccounts?.length) return [];

    const fallbackAccountId = brokerageAccounts[0].id!;
    let filteredStocks = [...stocks];

    if (stockSearch) {
      const q = stockSearch.toLowerCase();
      filteredStocks = filteredStocks.filter(s => s.ticker.toLowerCase().includes(q));
    }

    return brokerageAccounts.map(account => {
      const accountId = account.id!;
      const accountStocks = filteredStocks.filter(
        stock => (stock.accountId ?? fallbackAccountId) === accountId
      );

      const enriched = accountStocks.map(s => {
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
          accountPercent: 0,
        };
      });

      const marketValue = enriched.reduce((sum, stock) => sum + stock.value, 0);
      const cash = account.cashBalance || 0;
      const total = marketValue + cash;
      const stocksWithPercent = enriched.map(stock => ({
        ...stock,
        accountPercent: total > 0 ? (stock.value / total) * 100 : 0,
      }));

      return {
        account,
        stocks: sortEnrichedStocks(stocksWithPercent),
        marketValue,
        cash,
        total,
      };
    });
  }, [stocks, brokerageAccounts, stockSearch, activeFilters, sortConfig]);

  const totalPositionLineItems = useMemo(() => {
    const stockCount = positionAccountGroups.reduce((sum, group) => sum + group.stocks.length, 0);
    const cashRows = activeFilters.showCash ? positionAccountGroups.length : 0;
    return stockCount + cashRows;
  }, [positionAccountGroups, activeFilters.showCash]);

  const isAccountExpanded = (accountId: number) => expandedAccounts[accountId] ?? true;

  const toggleAccountExpanded = (accountId: number) => {
    setExpandedAccounts(current => ({
      ...current,
      [accountId]: !(current[accountId] ?? true),
    }));
  };

  const openAccountModal = (account?: { id?: number; title: string; subtitle?: string }) => {
    if (account) {
      setEditingAccount(account);
      setAccountForm({
        title: account.title,
        subtitle: account.subtitle || '',
      });
    } else {
      setEditingAccount(null);
      setAccountForm({ title: '', subtitle: '' });
    }
    setShowAccountModal(true);
  };

  const handleSaveAccount = async () => {
    const title = accountForm.title.trim();
    if (!title) {
      setStatusMsg({ type: 'error', text: 'Enter an account name before saving.' });
      return;
    }

    const subtitle = accountForm.subtitle.trim();
    const payload = {
      title,
      subtitle: subtitle || undefined,
    };

    if (editingAccount?.id) {
      await db.brokerageAccounts.update(editingAccount.id, payload);
      setStatusMsg({ type: 'success', text: `Updated ${title}.` });
    } else {
      const sortOrder = await db.brokerageAccounts.count();
      const accountId = await db.brokerageAccounts.add({
        ...payload,
        cashBalance: 0,
        sortOrder,
        createdAt: new Date().toISOString(),
      });
      setNewStockAccountId(accountId);
      setStatusMsg({ type: 'success', text: `Added ${title}.` });
    }

    setShowAccountModal(false);
    setEditingAccount(null);
    setAccountForm({ title: '', subtitle: '' });
  };

  const handleSaveAccountCash = async (accountId: number) => {
    if (!editingAccountCash || editingAccountCash.accountId !== accountId) return;

    const cashBalance = parseNonNegativeAmount(
      editingAccountCash.value.trim() === '' ? '0' : editingAccountCash.value
    );
    if (cashBalance === null) {
      setStatusMsg({ type: 'error', text: 'Cash balance must be zero or greater.' });
      return;
    }

    await db.brokerageAccounts.update(accountId, { cashBalance });
    setEditingAccountCash(null);

    const nextAccountCash = (brokerageAccounts || []).reduce((sum, account) => {
      if (account.id === accountId) return sum + cashBalance;
      return sum + (account.cashBalance || 0);
    }, 0);

    const nextTotalCash =
      (settings?.cashBalance || 0) +
      (settings?.checkingBalance || 0) +
      (settings?.emergencyFundBalance || 0) +
      nextAccountCash;

    await syncTodaySnapshotCash(nextTotalCash, nextAccountCash);
    setStatusMsg({ type: 'success', text: 'Account cash updated.' });
  };

  const handleDeleteAccount = async (accountId: number) => {
    const accountCount = await db.brokerageAccounts.count();
    if (accountCount <= 1) {
      setStatusMsg({ type: 'error', text: 'At least one brokerage account is required.' });
      return;
    }

    const holdingsCount = await db.stocks.where('accountId').equals(accountId).count();
    if (holdingsCount > 0) {
      setStatusMsg({ type: 'error', text: 'Move or remove holdings from this account before deleting it.' });
      return;
    }

    const account = await db.brokerageAccounts.get(accountId);
    await db.brokerageAccounts.delete(accountId);
    if (newStockAccountId === accountId) {
      const remaining = await db.brokerageAccounts.orderBy('sortOrder').first();
      setNewStockAccountId(remaining?.id ?? '');
    }
    setExpandedAccounts(current => {
      const next = { ...current };
      delete next[accountId];
      return next;
    });
    setStatusMsg({ type: 'success', text: `Deleted ${account?.title || 'account'}.` });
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
       setStatusMsg({ type: 'error', text: 'Avg. Cost must be a valid number that is zero or greater.' });
       return;
     }
     if (!newStockAccountId) {
       setStatusMsg({ type: 'error', text: 'Select a brokerage account before adding a holding.' });
       return;
     }

     await db.stocks.add({
        ticker,
        shares: shares,
        costBasis: cost,
        manualPrice: cost, // Init with cost
        accountId: newStockAccountId,
        updatedAt: new Date().toISOString()
     });

     setNewStock({ ticker: '', shares: '', cost: '' });
     setStatusMsg({ type: 'success', text: `Added ${ticker} to your holdings.` });
  };

  const SortIcon = ({ column }: { column: string }) => {
    if (sortConfig.key !== column) return <ArrowUpDown size={12} className="text-slate-300 ml-1 inline" />;
    return sortConfig.direction === 'asc'
      ? <ArrowUp size={12} className="text-blue-600 ml-1 inline" />
      : <ArrowDown size={12} className="text-blue-600 ml-1 inline" />;
  };

  return (
    <div className="space-y-8 pb-8">
      {statusMsg && (
        <div className={`px-4 py-3 rounded-xl border text-sm font-medium ${
          statusMsg.type === 'success'
            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
            : 'bg-rose-50 text-rose-700 border-rose-200'
        }`}>
          {statusMsg.text}
        </div>
      )}

      {/* 1. Liquid Assets */}
      <div className="bg-white rounded-lg shadow-sm border border-slate-200">
        <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            <h3 className="text-lg font-black text-slate-900 tracking-tight flex items-center gap-2">
              <Coins size={18} className="text-blue-600" />
              Liquid Assets
            </h3>
            {!isLiquidAssetsExpanded && (
              <>
                <span className="font-black text-slate-800 tabular-nums">{formatCurrency(liquidAssetsTotal)}</span>
                <span className="text-slate-400">•</span>
                <span className="font-semibold text-slate-500">3 accounts</span>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={() => setIsLiquidAssetsExpanded(prev => !prev)}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:border-slate-300 hover:bg-slate-50"
            aria-expanded={isLiquidAssetsExpanded}
            aria-label={isLiquidAssetsExpanded ? 'Collapse liquid assets' : 'Expand liquid assets'}
          >
            {isLiquidAssetsExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>

        {isLiquidAssetsExpanded && (
          <div className="divide-y divide-slate-100">
            {LIQUID_ASSET_ROWS.map(row => {
              const Icon = row.icon;
              const balance = getLiquidAssetBalance(row.field);
              const isEditing = editingLiquidAsset?.field === row.field;

              return (
                <div key={row.field} className="group/liquid-row flex items-center justify-between gap-4 p-4 text-[11px] transition-colors hover:bg-slate-50">
                  <div className="flex items-center gap-4">
                    <div className="rounded bg-slate-50 p-2 group-hover/liquid-row:bg-white">
                      <Icon size={18} className={row.iconColorClass} />
                    </div>
                    <div>
                      <div className="text-sm font-black uppercase tracking-tight text-slate-500">{row.title}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {isEditing ? (
                      <>
                        <DecimalInput
                          autoFocus
                          className="w-32 bg-white border border-blue-500 rounded p-1.5 text-right text-sm font-black outline-none"
                          value={editingLiquidAsset.value}
                          maxDecimalPlaces={2}
                          onChangeValue={value => setEditingLiquidAsset({ field: row.field, value })}
                          onKeyDown={e => e.key === 'Enter' && handleSaveLiquidAssetEdit()}
                        />
                        <button
                          onClick={handleSaveLiquidAssetEdit}
                          className="text-emerald-600 p-1 hover:bg-emerald-50 rounded"
                        >
                          <Check size={14} />
                        </button>
                        <button
                          onClick={() => setEditingLiquidAsset(null)}
                          className="text-slate-400 p-1 hover:bg-slate-100 rounded"
                        >
                          <X size={14} />
                        </button>
                      </>
                    ) : (
                      <div className="inline-flex items-center gap-1">
                        <span className="text-lg font-black tabular-nums text-slate-800">{formatCurrency(balance)}</span>
                        <button
                          type="button"
                          onClick={() => setEditingLiquidAsset({
                            field: row.field,
                            value: balance === 0 ? '' : String(balance),
                          })}
                          className="rounded p-1 text-blue-600 opacity-0 transition-opacity hover:bg-blue-50 group-hover/liquid-row:opacity-100 focus:opacity-100"
                          aria-label={`Edit ${row.title}`}
                        >
                          <Edit2 size={12} />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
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
                radial-gradient(circle at top left, rgba(41,98,255,0.16), transparent 28%),
                radial-gradient(circle at top right, ${chartSummary.isPositive ? 'rgba(34,171,148,0.13)' : 'rgba(242,54,69,0.13)'}, transparent 30%),
                linear-gradient(180deg, rgba(11,26,43,0.92), rgba(8,21,35,0.98) 52%, rgba(7,19,32,1))
              `,
            }}
          />
          <div
            className="relative z-10 border-b px-5 py-4"
            style={{ borderColor: 'rgba(120,123,134,0.16)' }}
          >
              <div className="flex flex-col gap-4 min-[1180px]:flex-row min-[1180px]:items-center min-[1180px]:justify-between min-[1180px]:gap-5">
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-5 gap-y-3 min-[1180px]:flex-nowrap">
                  <div className="flex min-w-[210px] shrink-0 items-center gap-3">
                    <div
                      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border"
                      style={{ borderColor: 'rgba(41,98,255,0.46)', background: 'rgba(41,98,255,0.15)', color: TRADING_VIEW_THEME.accent }}
                    >
                      {chartMetric === 'portfolio' ? <LineChart size={23} /> :
                       chartMetric === 'cash' ? <Wallet size={23} /> :
                       <TrendingUp size={23} />}
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-lg font-semibold leading-tight" style={{ color: TRADING_VIEW_THEME.text }}>
                        {getMetricTitle()}
                      </h3>
                      <span className="mt-0.5 block truncate text-sm" style={{ color: TRADING_VIEW_THEME.text, opacity: 0.78 }}>
                        {getMetricSubtitle()}
                      </span>
                    </div>
                  </div>

                  <div className="hidden h-9 w-px min-[1180px]:block" style={{ background: 'rgba(120,123,134,0.24)' }} />

                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-5 gap-y-3 min-[1180px]:flex-nowrap">
                    <span className="shrink-0 text-[30px] font-semibold leading-none tabular-nums md:text-[34px]" style={{ color: '#f5f7ff' }}>
                      {formatCurrency(chartSummary.currentValue)}
                    </span>
                    {chartSummary.points > 1 && (
                      <span className="shrink-0 text-lg font-semibold tabular-nums" style={{ color: chartTone }}>
                        {chartSummary.periodChange >= 0 ? '+' : ''}{formatCurrency(chartSummary.periodChange)}
                        {' '}
                        ({chartSummary.periodChange >= 0 ? '+' : ''}{chartSummary.periodChangePercent.toFixed(2)}%)
                      </span>
                    )}
                    <div className="flex min-w-0 items-center gap-2 text-xs font-medium uppercase tracking-[0.16em]" style={{ color: TRADING_VIEW_THEME.text, opacity: 0.82 }}>
                      <Calendar size={15} className="shrink-0" />
                      <span className="truncate">
                        {chartSummary.latestLabel
                          ? `${chartSummary.latestLabel}${chartSummary.points > 1 ? ` - ${chartSummary.startLabel} to ${chartSummary.latestLabel}` : ''}`
                          : 'No snapshots yet'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-3 min-[1180px]:ml-auto">
                  <div className="relative" ref={scaleMenuRef}>
                    <button
                      onClick={() => setShowScaleMenu(!showScaleMenu)}
                      className="flex h-11 items-center gap-2.5 rounded-2xl border px-4 text-sm font-semibold transition-colors"
                      style={{
                        color: showScaleMenu ? TRADING_VIEW_THEME.text : '#f5f7ff',
                        borderColor: showScaleMenu ? 'rgba(41,98,255,0.42)' : 'rgba(120,123,134,0.26)',
                        background: showScaleMenu ? 'rgba(41,98,255,0.13)' : 'rgba(15,23,42,0.42)',
                      }}
                      title="Chart Settings"
                    >
                      <Settings2 size={17} />
                      Chart Settings
                    </button>

                    {showScaleMenu && (
                      <div className="absolute right-0 top-full z-50 mt-3 w-64 rounded-2xl border p-2 shadow-2xl" style={{ background: 'rgba(10,22,36,0.98)', borderColor: TRADING_VIEW_THEME.border }}>
                          <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.2em]" style={{ color: TRADING_VIEW_THEME.muted }}>Display Data</div>
                          <button
                            onClick={() => { setChartMetric('portfolio'); setShowScaleMenu(false); }}
                            className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-medium transition-colors"
                            style={{ color: chartMetric === 'portfolio' ? '#2962ff' : '#d1d4dc', background: chartMetric === 'portfolio' ? '#2962ff1a' : 'transparent' }}
                          >
                            <span className="flex items-center gap-2"><LineChart size={14}/> Portfolio</span>
                            {chartMetric === 'portfolio' && <Check size={14}/>}
                          </button>
                          <button
                            onClick={() => { setChartMetric('netWorth'); setShowScaleMenu(false); }}
                            className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-medium transition-colors"
                            style={{ color: chartMetric === 'netWorth' ? '#2962ff' : '#d1d4dc', background: chartMetric === 'netWorth' ? '#2962ff1a' : 'transparent' }}
                          >
                            <span className="flex items-center gap-2"><Layers size={14}/> Total Net Worth</span>
                            {chartMetric === 'netWorth' && <Check size={14}/>}
                          </button>
                          <button
                            onClick={() => { setChartMetric('cash'); setShowScaleMenu(false); }}
                            className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-medium transition-colors"
                            style={{ color: chartMetric === 'cash' ? '#2962ff' : '#d1d4dc', background: chartMetric === 'cash' ? '#2962ff1a' : 'transparent' }}
                          >
                            <span className="flex items-center gap-2"><Wallet size={14}/> Cash Equivalents</span>
                            {chartMetric === 'cash' && <Check size={14}/>}
                          </button>

                          <div className="my-1" style={{ height: 1, background: '#2a2e39' }} />

                          <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.2em]" style={{ color: TRADING_VIEW_THEME.muted }}>Scale Mode</div>
                          <button
                            onClick={() => { setScaleMode('auto'); setShowScaleMenu(false); }}
                            className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-medium transition-colors"
                            style={{ color: scaleMode === 'auto' ? '#2962ff' : '#d1d4dc', background: scaleMode === 'auto' ? '#2962ff1a' : 'transparent' }}
                          >
                            <span className="flex items-center gap-2"><Maximize2 size={14}/> Auto Scale</span>
                            {scaleMode === 'auto' && <Check size={14}/>}
                          </button>
                          <button
                            onClick={() => { setScaleMode('zero'); setShowScaleMenu(false); }}
                            className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-medium transition-colors"
                            style={{ color: scaleMode === 'zero' ? '#2962ff' : '#d1d4dc', background: scaleMode === 'zero' ? '#2962ff1a' : 'transparent' }}
                          >
                            <span className="flex items-center gap-2"><Minimize2 size={14}/> Zero-Based</span>
                            {scaleMode === 'zero' && <Check size={14}/>}
                          </button>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setIsSnapshotExpanded(prev => {
                        if (prev) setShowScaleMenu(false);
                        return !prev;
                      });
                    }}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border transition-colors hover:border-[rgba(41,98,255,0.42)] hover:bg-[rgba(41,98,255,0.08)]"
                    style={{
                      color: TRADING_VIEW_THEME.text,
                      borderColor: 'rgba(120,123,134,0.26)',
                      background: 'rgba(15,23,42,0.42)',
                    }}
                    aria-expanded={isSnapshotExpanded}
                    aria-label={isSnapshotExpanded ? 'Collapse local snapshot' : 'Expand local snapshot'}
                  >
                    {isSnapshotExpanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                  </button>
                </div>
              </div>

          </div>

          {isSnapshotExpanded && (
          <>
          {/* Chart Area */}
          <div className="relative px-5 pb-3 pt-5">
              <div className="h-[560px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 20, right: 18, left: 0, bottom: 38 }}>
                    <defs>
                      <linearGradient id="tvAreaFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={chartGradientTop}/>
                          <stop offset="78%" stopColor={chartGradientBottom}/>
                          <stop offset="100%" stopColor="rgba(0,0,0,0)"/>
                      </linearGradient>
                      <linearGradient id="tvStrokeGlow" x1="0" y1="0" x2="1" y2="0">
                          <stop offset="0%" stopColor={chartTone}/>
                          <stop offset="100%" stopColor={chartTone}/>
                      </linearGradient>
                      <filter id="tvLineGlow" x="-30%" y="-30%" width="160%" height="160%">
                        <feDropShadow dx="0" dy="0" stdDeviation="3.5" floodColor={chartTone} floodOpacity="0.32" />
                      </filter>
                    </defs>
                    <CartesianGrid
                      horizontal={true}
                      vertical={true}
                      stroke={TRADING_VIEW_THEME.grid}
                      strokeDasharray="4 4"
                      strokeOpacity={0.64}
                    />
                    <XAxis
                      dataKey="timestamp"
                      type="number"
                      scale="time"
                      domain={['dataMin', 'dataMax']}
                      tickFormatter={(ts: number) => format(new Date(ts), chartView === 'daily' ? 'MMM d' : chartView === 'monthly' ? 'MMM yy' : 'yyyy')}
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: '#d1d4dc', fontSize: 13, fontWeight: 500 }}
                      minTickGap={22}
                      dy={18}
                      tickMargin={8}
                    />
                    <YAxis
                      hide={true}
                      domain={chartYAxisDomain as [number, number]}
                      tickFormatter={formatChartAxisValue}
                    />
                    <Tooltip
                      content={<CustomChartTooltip />}
                      cursor={{ stroke: 'rgba(120,123,134,0.8)', strokeWidth: 1, strokeDasharray: '4 4' }}
                    />
                    <ReferenceLine
                      y={chartSummary.currentValue}
                      stroke={chartTone}
                      strokeOpacity={0.7}
                      strokeDasharray="5 5"
                    />
                    <Area
                      type="monotone"
                      dataKey="value"
                      stroke="url(#tvStrokeGlow)"
                      strokeWidth={3}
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
          <div className="relative z-10 px-6 pb-5 pt-2">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div className="flex flex-wrap items-center gap-3">
                {chartViewOptions.map(option => (
                  <button
                    key={option.value}
                    onClick={() => setChartView(option.value)}
                    className="rounded-full border px-5 py-2.5 text-sm font-semibold uppercase transition-all"
                    style={chartView === option.value
                      ? {
                          color: '#ffffff',
                          background: chartTone,
                          borderColor: chartTone,
                          boxShadow: `0 10px 24px ${chartSummary.isPositive ? 'rgba(34,171,148,0.22)' : 'rgba(242,54,69,0.22)'}`,
                        }
                      : {
                          color: TRADING_VIEW_THEME.muted,
                          background: 'rgba(15,23,42,0.35)',
                          borderColor: 'rgba(120,123,134,0.22)',
                        }}
                  >
                    {option.shortLabel}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 text-sm font-medium" style={{ color: TRADING_VIEW_THEME.text, opacity: 0.84 }}>
                <Settings2 size={16} />
                <span>{chartSummary.points} snapshots loaded</span>
              </div>
            </div>
          </div>
          </>
          )}
      </div>

      {/* 3. Redesigned Stock Holdings (Fidelity Style) */}
      <div className="bg-white rounded-lg shadow-sm border border-slate-200 relative">

        {/* Table Header Section */}
        <div className="bg-slate-50 border-b border-slate-200 p-4 flex flex-col md:flex-row justify-between items-center gap-4">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-4">
            <h3 className="text-lg font-black text-slate-900 tracking-tight">Positions</h3>
            {isPositionsSectionExpanded ? (
              <div className="flex items-center gap-1 bg-white border border-slate-200 rounded px-2 py-1 shadow-inner">
                <Search size={14} className="text-slate-400" />
                <input
                  placeholder="Find symbol"
                  className="text-xs outline-none w-24 bg-transparent"
                  value={stockSearch}
                  onChange={e => setStockSearch(e.target.value)}
                />
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <span className="font-black text-slate-800 tabular-nums">{formatCurrency(totalPositionsValue)}</span>
                <span className="text-slate-400">•</span>
                <span className="font-semibold text-slate-500">
                  {brokerageAccounts?.length || 0} account{(brokerageAccounts?.length || 0) === 1 ? '' : 's'}
                </span>
                <span className="text-slate-400">•</span>
                <span className="font-semibold text-slate-500">
                  {totalPositionLineItems} line items
                </span>
              </div>
            )}
          </div>
          <div className="flex items-center gap-4">
             <button
               type="button"
               onClick={() => openAccountModal()}
               className="text-xs font-bold text-emerald-700 hover:text-emerald-900 flex items-center gap-1 transition-colors"
             >
               <Plus size={14} />
               Add Account
             </button>
             <button
               type="button"
               onClick={handleUpdateSnapshot}
               className="text-xs font-bold text-purple-700 hover:text-purple-900 flex items-center gap-1 transition-colors"
             >
               <Save size={14} />
               Save Snapshot
             </button>
             {isPositionsSectionExpanded && (
               <>
                 <button
                    onClick={updatePrices}
                    disabled={isRefreshing}
                    className="text-xs font-bold text-blue-700 hover:text-blue-900 flex items-center gap-1 transition-colors"
                 >
                   <RefreshCw size={14} className={isRefreshing ? 'animate-spin' : ''} />
                   Refresh Prices
                 </button>
               </>
             )}
             <button
               type="button"
               onClick={() => setIsPositionsSectionExpanded(prev => !prev)}
               className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:border-slate-300 hover:bg-slate-50"
               aria-expanded={isPositionsSectionExpanded}
               aria-label={isPositionsSectionExpanded ? 'Collapse positions' : 'Expand positions'}
             >
               {isPositionsSectionExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
             </button>
          </div>
        </div>

        {showAccountModal && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <button
              type="button"
              className="absolute inset-0 bg-slate-900/40"
              aria-label="Close add account dialog"
              onClick={() => {
                setShowAccountModal(false);
                setEditingAccount(null);
                setAccountForm({ title: '', subtitle: '' });
              }}
            />
            <div className="relative z-10 w-full max-w-md max-h-[calc(100vh-2rem)] overflow-y-auto bg-white border border-slate-200 rounded-2xl shadow-2xl p-6 animate-in fade-in zoom-in-95 duration-200">
              <div className="flex justify-between items-start mb-6">
                <h4 className="text-2xl font-black text-slate-900 leading-tight">
                  {editingAccount?.id ? 'Edit account' : 'Add account'}
                </h4>
                <button
                  onClick={() => {
                    setShowAccountModal(false);
                    setEditingAccount(null);
                    setAccountForm({ title: '', subtitle: '' });
                  }}
                  className="text-slate-400 hover:text-slate-600 p-1"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500">Account name</label>
                  <input
                    placeholder="Individual - TOD"
                    value={accountForm.title}
                    onChange={e => setAccountForm({ ...accountForm, title: e.target.value })}
                    className="w-full bg-slate-50 text-slate-900 border border-slate-200 p-2.5 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500">Subtitle</label>
                  <input
                    placeholder="Roth IRA, Z12345678"
                    value={accountForm.subtitle}
                    onChange={e => setAccountForm({ ...accountForm, subtitle: e.target.value })}
                    className="w-full bg-slate-50 text-slate-900 border border-slate-200 p-2.5 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                  />
                </div>
              </div>

              <div className="mt-6 flex items-center justify-end gap-3">
                <button
                  onClick={() => {
                    setShowAccountModal(false);
                    setEditingAccount(null);
                    setAccountForm({ title: '', subtitle: '' });
                  }}
                  className="text-sm font-bold text-slate-600 px-4 py-2 rounded-lg hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSaveAccount}
                  className="text-sm font-black text-white px-6 py-2.5 bg-blue-700 rounded-lg hover:bg-blue-800 shadow-md transition-all"
                >
                  {editingAccount?.id ? 'Save account' : 'Add account'}
                </button>
              </div>
            </div>
          </div>
        )}

        {isPositionsSectionExpanded && (
        <>
        <div className="overflow-x-auto border-t border-slate-200">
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
              {positionAccountGroups.map(group => {
                const accountId = group.account.id!;
                const accountExpanded = isAccountExpanded(accountId);
                const portfolioShare = totalPositionsValue > 0 ? (group.total / totalPositionsValue) * 100 : 0;

                return (
                  <React.Fragment key={accountId}>
                    <tr className="bg-slate-100/50 font-bold border-t border-slate-300 group/account">
                      <td colSpan={4} className="p-3">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => toggleAccountExpanded(accountId)}
                            className="flex min-w-0 flex-1 items-center gap-2 text-left transition-colors hover:text-blue-800"
                            aria-expanded={accountExpanded}
                            aria-label={accountExpanded ? `Collapse ${group.account.title} positions` : `Expand ${group.account.title} positions`}
                          >
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded border border-slate-300 bg-white text-slate-500">
                              {accountExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                            </span>
                            <span className="text-sm font-black text-slate-800">{group.account.title}</span>
                            {group.account.subtitle && (
                              <span className="truncate text-slate-400 font-normal">{group.account.subtitle}</span>
                            )}
                          </button>
                          <div className="flex shrink-0 items-center gap-1 opacity-0 transition-opacity group-hover/account:opacity-100">
                            <button
                              type="button"
                              onClick={() => openAccountModal(group.account)}
                              className="rounded p-1 text-blue-600 hover:bg-blue-50"
                              title="Edit account"
                            >
                              <Edit2 size={12} />
                            </button>
                            {(brokerageAccounts?.length || 0) > 1 && (
                              <button
                                type="button"
                                onClick={() => handleDeleteAccount(accountId)}
                                className="rounded p-1 text-red-400 hover:bg-red-50"
                                title="Delete account"
                              >
                                <Trash2 size={12} />
                              </button>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="p-3 text-right text-sm font-black">{formatCurrency(group.total)}</td>
                      <td className="p-3 text-right">{portfolioShare.toFixed(2)}%</td>
                      <td colSpan={3} className="p-3"></td>
                    </tr>

                    {accountExpanded && (
                      <>
                        {activeFilters.showCash && (
                          <tr className="hover:bg-slate-50 transition-colors group/cash">
                            <td className="p-3 border-r border-slate-100">
                              <div className="font-bold text-slate-800">Cash</div>
                              <div className="text-[9px] text-slate-400 uppercase tracking-tighter">Held in account</div>
                            </td>
                            <td className="p-3 border-r border-slate-100 text-right"></td>
                            <td className="p-3 border-r border-slate-100 text-right"></td>
                            <td className="p-3 border-r border-slate-100 text-right"></td>
                            <td className="p-3 border-r border-slate-100 text-right font-bold">
                              {editingAccountCash?.accountId === accountId ? (
                                <DecimalInput
                                  className="w-28 bg-white border border-blue-500 rounded p-1 text-right text-[11px] font-black outline-none ml-auto"
                                  value={editingAccountCash.value}
                                  maxDecimalPlaces={2}
                                  onChangeValue={value => setEditingAccountCash({ accountId, value })}
                                />
                              ) : (
                                formatCurrency(group.cash)
                              )}
                            </td>
                            <td className="p-3 border-r border-slate-100 text-right">{group.total > 0 ? ((group.cash / group.total) * 100).toFixed(2) : 0}%</td>
                            <td colSpan={2} className="p-3"></td>
                            <td className="p-3">
                              <div className="flex items-center justify-end">
                                {editingAccountCash?.accountId === accountId ? (
                                  <div className="flex gap-1">
                                    <button
                                      onClick={() => handleSaveAccountCash(accountId)}
                                      className="text-emerald-600 p-1 hover:bg-emerald-50 rounded"
                                    >
                                      <Check size={14} />
                                    </button>
                                    <button
                                      onClick={() => setEditingAccountCash(null)}
                                      className="text-slate-400 p-1 hover:bg-slate-100 rounded"
                                    >
                                      <X size={14} />
                                    </button>
                                  </div>
                                ) : (
                                  <div className="opacity-0 group-hover/cash:opacity-100 flex items-center gap-1 transition-opacity">
                                    <button
                                      onClick={() => setEditingAccountCash({
                                        accountId,
                                        value: group.cash === 0 ? '' : String(group.cash),
                                      })}
                                      className="text-blue-600 p-1 hover:bg-blue-50 rounded"
                                    >
                                      <Edit2 size={12} />
                                    </button>
                                  </div>
                                )}
                              </div>
                            </td>
                          </tr>
                        )}

                        {group.stocks.map((s, idx) => {
                          const currentPrice = s.manualPrice || 0;
                          const value = s.value;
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
                      </>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Add Entry Bar (Fidelity Style Footer Form) */}
        <div className="p-4 bg-slate-100 border-t border-slate-300">
           <div className="flex flex-wrap items-center gap-4">
              <span className="text-[11px] font-black text-slate-600 uppercase">Trade/Add Holding:</span>
              <div className="flex flex-wrap gap-2">
                 <select
                   className="min-w-[160px] bg-white border border-slate-300 p-1.5 rounded text-[11px] font-bold outline-none focus:ring-1 focus:ring-blue-500 shadow-inner"
                   value={newStockAccountId}
                   onChange={e => setNewStockAccountId(Number(e.target.value))}
                 >
                   {brokerageAccounts?.map(account => (
                     <option key={account.id} value={account.id}>{account.title}</option>
                   ))}
                 </select>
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
                    placeholder="Avg. Cost"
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
        </>
        )}
      </div>

      {/* 4. Physical Inventory */}
      <div className="bg-white rounded-lg shadow-sm border border-slate-200">
        <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-4">
           <div className="flex min-w-0 flex-wrap items-center gap-3">
             <h3 className="text-lg font-black text-slate-900 tracking-tight flex items-center gap-2">
               <Car size={18} className="text-purple-600"/> Physical Inventory
             </h3>
             {!isPhysicalInventoryExpanded && (
               <>
                 <span className="font-black text-slate-800 tabular-nums">{formatCurrency(assetSummary.totalValue)}</span>
                 <span className="text-slate-400">•</span>
                 <span className="font-semibold text-slate-500">
                   {assetSummary.count} item{assetSummary.count === 1 ? '' : 's'}
                 </span>
               </>
             )}
           </div>
           <button
             type="button"
             onClick={() => setIsPhysicalInventoryExpanded(prev => !prev)}
             className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:border-slate-300 hover:bg-slate-50"
             aria-expanded={isPhysicalInventoryExpanded}
             aria-label={isPhysicalInventoryExpanded ? 'Collapse physical inventory' : 'Expand physical inventory'}
           >
             {isPhysicalInventoryExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
           </button>
        </div>

        {isPhysicalInventoryExpanded && (
        <>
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
        </>
        )}
      </div>

    </div>
  );
};
