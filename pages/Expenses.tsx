
import React, { useCallback, useRef, useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/index';
import { formatCurrency, formatDate, getCurrentMonthKey, getTodayDateKey } from '../utils/formatters';
import { processRecurringTransactions, updateRecurringExpenseRule } from '../services/recurringService';
import { parsePositiveAmount } from '../utils/validation';
import { createDatedBackupFilename, downloadJsonFile, exportDatabaseBackup } from '../services/backupService';
import {
  applyExpenseCategoryUpdatesForDb,
  calculateCategorySummaries,
  calculateDailyBurnRate,
  EXPENSE_SORT_LABELS,
  getDefaultLedgerSortDirection,
  getExpenseMonthRange,
  getLedgerGroupModeForSort,
  getLedgerSortDirectionLabel,
  groupLedgerExpenses,
  shouldShowLedgerSortDirection,
  suggestExpenseCategory,
  type ExpenseSortKey,
  type LedgerGroupMode,
  type LedgerSortDirection,
} from '../utils/expenseInsights';
import { MISCELLANEOUS_EXPENSE_CATEGORY_NAME } from '../utils/expenseCategories';
import {
  PAYMENT_METHOD_GRID_CLASS,
  PAYMENT_METHODS,
  normalizeEditablePaymentMethod,
} from '../utils/paymentMethods';
import { PaymentCardArt } from '../components/PaymentCardArt';
import {
  Trash2, Edit2, Plus, X, List, CalendarRange,
  AlertCircle, CheckCircle2, Calendar, Search,
  Filter, ArrowUpDown, ArrowUp, ArrowDown,
  Building2, Receipt, Repeat,
  ArrowRight, Home, Utensils, Zap, Fuel,
  PlayCircle, MoreHorizontal, ShoppingBag, Calculator,
  Info, TrendingDown, ChevronDown, ChevronUp
} from 'lucide-react';
import { ConfirmModal } from '../components/ConfirmModal';
import { CalculatorPanel } from '../components/CalculatorPanel';
import { CategoryCombobox } from '../components/CategoryCombobox';
import { DecimalInput } from '../components/DecimalInput';
import { MonthPicker } from '../components/MonthPicker';
import { startOfMonth, endOfMonth, format } from 'date-fns';

const CALCULATOR_MARGIN = 24;

export const Expenses = () => {
  const [isEditing, setIsEditing] = useState<number | null>(null);
  const [editingRuleId, setEditingRuleId] = useState<number | null>(null);
  const [viewMode, setViewMode] = useState<'transactions' | 'recurring'>('transactions');
  const [statusMsg, setStatusMsg] = useState<{type: 'success' | 'error', text: string} | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: number, type: 'transaction' | 'rule' } | null>(null);
  const [isCalculatorOpen, setIsCalculatorOpen] = useState(false);
  const [calculatorPosition, setCalculatorPosition] = useState({ x: CALCULATOR_MARGIN, y: CALCULATOR_MARGIN });
  const calculatorRef = useRef<HTMLDivElement | null>(null);
  const calculatorDragRef = useRef<{ offsetX: number; offsetY: number } | null>(null);
  const hasPlacedCalculatorRef = useRef(false);

  const [transactionType, setTransactionType] = useState<'one-time' | 'recurring'>('one-time');
  const [formData, setFormData] = useState({
    date: getTodayDateKey(),
    categoryId: 0,
    merchantName: '',
    amount: '',
    description: '',
    paymentMethod: 'Debit'
  });

  const [dateRange, setDateRange] = useState({
    start: format(startOfMonth(new Date()), 'yyyy-MM-dd'),
    end: format(endOfMonth(new Date()), 'yyyy-MM-dd')
  });
  const [quickMonth, setQuickMonth] = useState(getCurrentMonthKey());
  const [categoryFilter, setCategoryFilter] = useState<number | 'all'>('all');
  const [merchantFilter, setMerchantFilter] = useState<string | 'all'>('all');
  const [descriptionSearch, setDescriptionSearch] = useState('');
  const [isCleanupOpen, setIsCleanupOpen] = useState(false);
  const [cleanupDrafts, setCleanupDrafts] = useState<Record<number, { selected: boolean; categoryId: number }>>({});
  const [isCategoryMixExpanded, setIsCategoryMixExpanded] = useState(false);

  const [sortConfig, setSortConfig] = useState<{ key: ExpenseSortKey, direction: LedgerSortDirection }>({
    key: 'date',
    direction: 'desc'
  });
  const isEditingForm = isEditing !== null || editingRuleId !== null;

  useEffect(() => {
    if (statusMsg) {
      const timer = setTimeout(() => setStatusMsg(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [statusMsg]);

  const clampCalculatorPosition = useCallback((x: number, y: number) => {
    const rect = calculatorRef.current?.getBoundingClientRect();
    const width = rect?.width || 300;
    const height = rect?.height || 360;
    const maxX = Math.max(CALCULATOR_MARGIN, window.innerWidth - width - CALCULATOR_MARGIN);
    const maxY = Math.max(CALCULATOR_MARGIN, window.innerHeight - height - CALCULATOR_MARGIN);

    return {
      x: Math.min(Math.max(CALCULATOR_MARGIN, x), maxX),
      y: Math.min(Math.max(CALCULATOR_MARGIN, y), maxY),
    };
  }, []);

  useEffect(() => {
    if (!isCalculatorOpen) return;

    window.requestAnimationFrame(() => {
      setCalculatorPosition(current => {
        if (!hasPlacedCalculatorRef.current) {
          hasPlacedCalculatorRef.current = true;
          return clampCalculatorPosition(CALCULATOR_MARGIN, window.innerHeight);
        }

        return clampCalculatorPosition(current.x, current.y);
      });
    });
  }, [clampCalculatorPosition, isCalculatorOpen]);

  useEffect(() => {
    const handleResize = () => {
      setCalculatorPosition(current => clampCalculatorPosition(current.x, current.y));
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [clampCalculatorPosition]);

  const startCalculatorDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;

    const rect = calculatorRef.current?.getBoundingClientRect();
    if (!rect) return;

    calculatorDragRef.current = {
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const moveCalculator = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = calculatorDragRef.current;
    if (!drag) return;

    setCalculatorPosition(clampCalculatorPosition(
      event.clientX - drag.offsetX,
      event.clientY - drag.offsetY
    ));
  };

  const stopCalculatorDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    calculatorDragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  useEffect(() => {
     if (quickMonth) {
        const monthRange = getExpenseMonthRange(quickMonth);
        setDateRange({
           start: monthRange.start,
           end: monthRange.end
        });
     }
  }, [quickMonth]);

  const categories = useLiveQuery(() => db.categories.where('type').equals('expense').toArray(), []);

  const merchants = useLiveQuery(async () => {
    const allExpenses = await db.expenses.toArray();
    const uniqueMerchants = new Set(allExpenses.map(e => e.merchantName).filter(Boolean));
    return Array.from(uniqueMerchants).sort();
  }, []);

  const monthlyExpenses = useLiveQuery(async () => {
    return await db.expenses.where('date').between(dateRange.start, dateRange.end, true, true).toArray();
  }, [dateRange]);

  const expenses = useMemo(() => {
    let results = [...(monthlyExpenses || [])];
    if (categoryFilter !== 'all') results = results.filter(e => e.categoryId === Number(categoryFilter));
    if (merchantFilter !== 'all') results = results.filter(e => e.merchantName === merchantFilter);
    if (descriptionSearch) {
       const lower = descriptionSearch.toLowerCase();
       results = results.filter(e => (e.description?.toLowerCase().includes(lower) || e.merchantName.toLowerCase().includes(lower)));
    }

    results.sort((a: any, b: any) => {
        let valA = a[sortConfig.key];
        let valB = b[sortConfig.key];
        if (sortConfig.key === 'category') {
             valA = categories?.find(c => c.id === a.categoryId)?.name || '';
             valB = categories?.find(c => c.id === b.categoryId)?.name || '';
        }
        if (typeof valA === 'string') valA = valA.toLowerCase();
        if (typeof valB === 'string') valB = valB.toLowerCase();
        if (valA < valB) return sortConfig.direction === 'asc' ? -1 : 1;
        if (valA > valB) return sortConfig.direction === 'asc' ? 1 : -1;
        return 0;
    });
    return results;
  }, [monthlyExpenses, categoryFilter, merchantFilter, descriptionSearch, sortConfig, categories]);

  const recurringRules = useLiveQuery(async () => {
    return await db.recurringRules.where('type').equals('expense').reverse().toArray();
  }, []);

  const metrics = useMemo(() => {
    const allMonthlyExpenses = monthlyExpenses || [];
    if (!allMonthlyExpenses.length) return { total: 0, count: 0, topCategory: 'N/A', dailyBurn: 0 };
    const total = allMonthlyExpenses.reduce((acc, e) => acc + e.amount, 0);
    const catMap: Record<number, number> = {};
    allMonthlyExpenses.forEach(e => catMap[e.categoryId] = (catMap[e.categoryId] || 0) + e.amount);

    let maxVal = 0, topCatId = -1;
    Object.entries(catMap).forEach(([id, val]) => {
      if (val > maxVal) { maxVal = val; topCatId = Number(id); }
    });

    const topCategory = categories?.find(c => c.id === topCatId)?.name || 'N/A';
    return { total, count: allMonthlyExpenses.length, topCategory, dailyBurn: calculateDailyBurnRate(total, quickMonth) };
  }, [monthlyExpenses, categories, quickMonth]);

  const monthRange = useMemo(() => getExpenseMonthRange(quickMonth), [quickMonth]);
  const ledgerGroupMode = getLedgerGroupModeForSort(sortConfig.key);
  const categorySummaries = useMemo(() => {
    return calculateCategorySummaries(monthlyExpenses || [], categories || []);
  }, [monthlyExpenses, categories]);
  const ledgerGroups = useMemo(() => {
    return groupLedgerExpenses(expenses || [], categories || [], ledgerGroupMode, sortConfig.direction);
  }, [expenses, categories, ledgerGroupMode, sortConfig.direction]);
  const miscellaneousCategory = useMemo(() => {
    return categories?.find(
      category => category.type === 'expense'
        && category.name.toLowerCase() === MISCELLANEOUS_EXPENSE_CATEGORY_NAME.toLowerCase()
    );
  }, [categories]);
  const cleanupRows = useMemo(() => {
    if (!miscellaneousCategory) return [];
    return (monthlyExpenses || [])
      .filter(expense => expense.categoryId === miscellaneousCategory.id)
      .map(expense => ({
        expense,
        suggestedCategory: suggestExpenseCategory(expense, categories || []),
      }));
  }, [monthlyExpenses, categories, miscellaneousCategory]);

  const selectedCleanupCount = Object.values(cleanupDrafts).filter(draft => draft.selected).length;
  const sortDirectionLabel = getLedgerSortDirectionLabel(sortConfig.key, sortConfig.direction);
  const showSortDirection = shouldShowLedgerSortDirection(sortConfig.key);

  useEffect(() => {
    if (!isCleanupOpen) return;

    setCleanupDrafts(current => {
      const next: Record<number, { selected: boolean; categoryId: number }> = {};

      cleanupRows.forEach(row => {
        if (!row.expense.id) return;
        const suggestedCategoryId = row.suggestedCategory?.id || row.expense.categoryId;
        next[row.expense.id] = current[row.expense.id] || {
          selected: !!row.suggestedCategory?.id && row.suggestedCategory.id !== row.expense.categoryId,
          categoryId: suggestedCategoryId,
        };
      });

      return next;
    });
  }, [cleanupRows, isCleanupOpen]);

  const sortLabels = EXPENSE_SORT_LABELS;

  const applyCleanupUpdates = async () => {
    try {
      const updates = Object.entries(cleanupDrafts)
        .filter(([, draft]) => draft.selected)
        .map(([expenseId, draft]) => ({
          expenseId: Number(expenseId),
          categoryId: Number(draft.categoryId),
        }))
        .filter(update => update.categoryId && update.categoryId !== miscellaneousCategory?.id);

      if (updates.length === 0) {
        setStatusMsg({ type: 'error', text: 'Select at least one Miscellaneous Buffer transaction and target category.' });
        return;
      }

      const safetyBackup = await exportDatabaseBackup(db);
      downloadJsonFile(createDatedBackupFilename('solowealth_pre_category_cleanup'), safetyBackup);
      await applyExpenseCategoryUpdatesForDb(db, updates);
      setCleanupDrafts({});
      setIsCleanupOpen(false);
      setStatusMsg({ type: 'success', text: `${updates.length} transaction${updates.length === 1 ? '' : 's'} moved out of Miscellaneous Buffer. A safety backup was downloaded first.` });
    } catch (err) {
      console.error(err);
      setStatusMsg({ type: 'error', text: 'Category cleanup failed. Your transactions were left unchanged.' });
    }
  };

  const handleCreateCategory = async (name: string) => {
    return Number(await db.categories.add({ name: name.trim(), type: 'expense', isSystem: false }));
  };

  const getCategoryIcon = (name: string) => {
    const n = name.toLowerCase();
    if (n.includes('rent') || n.includes('mortgage')) return <Home size={18} />;
    if (n.includes('food') || n.includes('eat') || n.includes('grocery')) return <Utensils size={18} />;
    if (n.includes('util') || n.includes('electric') || n.includes('water')) return <Zap size={18} />;
    if (n.includes('gas') || n.includes('fuel') || n.includes('transport')) return <Fuel size={18} />;
    if (n.includes('recur') || n.includes('subscri') || n.includes('stream') || n.includes('membership')) return <PlayCircle size={18} />;
    if (n.includes('shop') || n.includes('mall') || n.includes('cloth')) return <ShoppingBag size={18} />;
    return <Receipt size={18} />;
  };

  const handleSortKeyChange = (key: ExpenseSortKey) => {
     setSortConfig(current => ({
         key,
         direction: current.key === key ? current.direction : getDefaultLedgerSortDirection(key),
     }));
  };

  const handleLedgerGroupModeChange = (mode: LedgerGroupMode) => {
     if (mode === 'category') {
        handleSortKeyChange('category');
        return;
     }

     if (mode === 'date') {
        handleSortKeyChange('date');
        return;
     }

     setSortConfig(current => {
        const key = current.key === 'amount' || current.key === 'merchantName'
           ? current.key
           : 'merchantName';

        return {
           key,
           direction: current.key === key ? current.direction : getDefaultLedgerSortDirection(key),
        };
     });
  };

  const toggleSortDirection = () => {
     setSortConfig(current => ({
         ...current,
         direction: current.direction === 'desc' ? 'asc' : 'desc',
     }));
  };

  const startEdit = (exp: any) => {
    setIsEditing(exp.id);
    setEditingRuleId(null);
    setTransactionType('one-time');
    setFormData({
      date: exp.date,
      categoryId: exp.categoryId,
      merchantName: exp.merchantName,
      amount: exp.amount.toString(),
      description: exp.description || '',
      paymentMethod: normalizeEditablePaymentMethod(exp.paymentMethod)
    });
  };

  const startEditRule = (rule: any) => {
    setIsEditing(null);
    setEditingRuleId(rule.id);
    setTransactionType('recurring');
    setViewMode('recurring');
    setFormData({
      date: rule.startDate,
      categoryId: rule.categoryId || 0,
      merchantName: rule.merchantName || rule.name,
      amount: rule.amount.toString(),
      description: rule.name && rule.name !== rule.merchantName ? rule.name : '',
      paymentMethod: normalizeEditablePaymentMethod(rule.paymentMethod)
    });
  };

  const resetEditingForm = () => {
    setIsEditing(null);
    setEditingRuleId(null);
    setFormData({...formData, amount: '', merchantName: '', description: ''});
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedAmount = parsePositiveAmount(formData.amount);

    if (!formData.date) {
      setStatusMsg({ type: 'error', text: 'Choose a valid expense date before saving.' });
      return;
    }
    if (!formData.categoryId) {
      setStatusMsg({ type: 'error', text: 'Select an expense category before saving.' });
      return;
    }
    if ((transactionType === 'recurring' || editingRuleId !== null) && !formData.merchantName.trim()) {
      setStatusMsg({ type: 'error', text: 'Enter a subscription name before saving.' });
      return;
    }
    if (parsedAmount === null) {
      setStatusMsg({ type: 'error', text: 'Expense amount must be a valid number greater than zero.' });
      return;
    }

    if (editingRuleId !== null) {
      const merchantName = formData.merchantName.trim();
      const ruleName = (formData.description || merchantName).trim();

      await updateRecurringExpenseRule(editingRuleId, {
        name: ruleName,
        amount: parsedAmount,
        categoryId: Number(formData.categoryId),
        merchantName,
        paymentMethod: normalizeEditablePaymentMethod(formData.paymentMethod),
        startDate: formData.date,
      });
      setEditingRuleId(null);
      setStatusMsg({ type: 'success', text: 'Subscription updated.' });
      setViewMode('recurring');
    } else if (transactionType === 'recurring' && isEditing === null) {
      await db.recurringRules.add({
        type: 'expense',
        name: (formData.description || formData.merchantName).trim(),
        amount: parsedAmount,
        categoryId: Number(formData.categoryId),
        merchantName: formData.merchantName.trim(),
        paymentMethod: normalizeEditablePaymentMethod(formData.paymentMethod),
        dayOfMonth: 1,
        startDate: formData.date,
        enabled: true
      });
      await processRecurringTransactions(getCurrentMonthKey());
      setStatusMsg({ type: 'success', text: 'Recurring rule created. Future charges will post once at the start of each month.' });
      setViewMode('recurring');
    } else {
      const payload = {
        date: formData.date,
        categoryId: Number(formData.categoryId),
        merchantName: formData.merchantName,
        amount: parsedAmount,
        description: formData.description,
        paymentMethod: normalizeEditablePaymentMethod(formData.paymentMethod)
      };
      if (isEditing !== null) {
        await db.expenses.update(isEditing, payload);
        setIsEditing(null);
        setStatusMsg({ type: 'success', text: "Expense updated." });
      } else {
        await db.expenses.add(payload);
        setStatusMsg({ type: 'success', text: "Expense recorded." });
      }
    }
    setFormData({ ...formData, amount: '', description: '', merchantName: '' });
  };

  return (
    <div className="space-y-5 pb-24">
       <ConfirmModal
         isOpen={!!deleteTarget}
         title={deleteTarget?.type === 'rule' ? "Remove Recurring Rule?" : "Delete Transaction?"}
         message={deleteTarget?.type === 'rule'
           ? 'This removes the recurring rule and stops future month-start charges. Existing expense history will stay in place.'
           : 'This action is permanent and will affect your monthly reports. Proceed with deletion?'}
         onConfirm={async () => {
            if (deleteTarget?.type === 'rule') {
              await db.transaction('rw', db.recurringRules, db.recurringInstanceLogs, async () => {
                await db.recurringRules.delete(deleteTarget.id);
                await db.recurringInstanceLogs.where('ruleId').equals(deleteTarget.id).delete();
              });
              setStatusMsg({ type: 'success', text: 'Recurring rule deleted. No future monthly charges will be created.' });
            } else {
              await db.expenses.delete(deleteTarget!.id);
              setStatusMsg({ type: 'success', text: 'Expense deleted.' });
            }
            setDeleteTarget(null);
         }}
         onCancel={() => setDeleteTarget(null)}
       />

      {statusMsg && (
        <div className={`px-4 py-3 rounded-xl border text-sm font-medium ${
          statusMsg.type === 'success'
            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
            : 'bg-rose-50 text-rose-700 border-rose-200'
        }`}>
          {statusMsg.text}
        </div>
      )}

      <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-50 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
           <div>
              <h2 className="text-xl font-black text-slate-800 tracking-tight">Transaction Stream</h2>
              <p className="text-slate-500 text-sm font-medium">Monitoring {monthRange.label} from {formatDate(dateRange.start)} to {formatDate(dateRange.end)}.</p>
           </div>

           <div className="flex flex-col sm:flex-row gap-3 w-full md:w-auto">
              <MonthPicker
                value={quickMonth}
                onChange={setQuickMonth}
                ariaLabel="Select expense month and year"
              />

              <div className="flex bg-slate-100 p-1 rounded-xl w-full sm:w-auto">
                 <button
                   onClick={() => setViewMode('transactions')}
                   className={`flex-1 md:flex-none px-6 py-2 rounded-lg text-xs font-black uppercase tracking-widest transition-all ${viewMode === 'transactions' ? 'bg-white text-blue-600 shadow-sm shadow-blue-100/50' : 'text-slate-500 hover:text-slate-700'}`}
                 >
                   Ledger
                 </button>
                 <button
                   onClick={() => setViewMode('recurring')}
                   className={`flex-1 md:flex-none px-6 py-2 rounded-lg text-xs font-black uppercase tracking-widest transition-all ${viewMode === 'recurring' ? 'bg-white text-purple-600 shadow-sm shadow-purple-100/50' : 'text-slate-500 hover:text-slate-700'}`}
                 >
                   Recurring
                 </button>
              </div>
           </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 divide-x divide-slate-50 bg-slate-50/30">
           <div className="px-6 py-3">
              <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-0.5">Total Outflow</div>
              <div className="text-lg font-black text-slate-800">{formatCurrency(metrics.total)}</div>
           </div>
           <div className="px-6 py-3">
              <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-0.5">Transaction Count</div>
              <div className="text-lg font-black text-slate-800">{metrics.count} <span className="text-xs text-slate-400">items</span></div>
           </div>
           <div className="px-6 py-3">
              <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-0.5">Daily Burn Rate</div>
              <div className="text-lg font-black text-slate-800">{formatCurrency(metrics.dailyBurn)}</div>
           </div>
           <div className="px-6 py-3 bg-blue-50/20">
              <div className="text-[10px] font-black text-blue-400 uppercase tracking-widest mb-0.5">Heavy Category</div>
              <div className="text-lg font-black text-blue-700 truncate">{metrics.topCategory}</div>
           </div>
        </div>

        <div className="px-6 py-3 bg-white border-t border-slate-100">
           <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0 flex-1">
                 <div className="min-w-0 flex items-baseline gap-2">
                    <div className="text-[10px] font-black uppercase tracking-widest text-slate-400 shrink-0">Category Mix</div>
                    <div className="text-sm font-bold text-slate-700 truncate">{monthRange.label} spending by category</div>
                 </div>
                 {!isCategoryMixExpanded && categorySummaries.length > 0 && (
                    <span className="text-xs font-bold text-slate-400 shrink-0">
                       {categorySummaries.length} categor{categorySummaries.length === 1 ? 'y' : 'ies'}
                    </span>
                 )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                 {cleanupRows.length > 0 && (
                    <button
                      onClick={() => setIsCleanupOpen(true)}
                      className="px-3 py-2 rounded-lg border border-blue-100 bg-blue-50 text-blue-700 text-xs font-black uppercase tracking-wide hover:bg-blue-100"
                    >
                      Review Buffer
                    </button>
                 )}
                 <button
                   type="button"
                   onClick={() => setIsCategoryMixExpanded(prev => !prev)}
                   className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:border-slate-300 hover:bg-slate-50"
                   aria-expanded={isCategoryMixExpanded}
                   aria-label={isCategoryMixExpanded ? 'Collapse category mix' : 'Expand category mix'}
                 >
                    {isCategoryMixExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                 </button>
              </div>
           </div>
           {isCategoryMixExpanded && (
              <div className="mt-4">
                 {categorySummaries.length === 0 ? (
                    <div className="text-sm font-bold text-slate-400 bg-slate-50 rounded-xl p-4">No category activity for this month.</div>
                 ) : (
                    <div className="space-y-3">
                       {categorySummaries.map(summary => (
                          <button
                            key={summary.categoryId}
                            type="button"
                            onClick={() => summary.isOther ? setIsCleanupOpen(true) : setCategoryFilter(summary.categoryId)}
                            className={`w-full text-left rounded-xl border p-3 transition-all ${summary.isOther ? 'border-blue-100 bg-blue-50/70 hover:bg-blue-50' : 'border-slate-100 bg-slate-50/70 hover:bg-slate-50'}`}
                          >
                             <div className="flex items-center justify-between gap-3 mb-2">
                                <div className="flex items-center gap-2 min-w-0">
                                   <span className={`font-black text-sm truncate ${summary.isOther ? 'text-blue-800' : 'text-slate-800'}`}>{summary.name}</span>
                                   <span className="text-[10px] font-bold text-slate-400">{summary.count} item{summary.count === 1 ? '' : 's'}</span>
                                </div>
                                <div className="text-right shrink-0">
                                   <div className="text-sm font-black text-slate-900">{formatCurrency(summary.total)}</div>
                                   <div className="text-[10px] font-bold text-slate-400">{summary.percent.toFixed(1)}%</div>
                                </div>
                             </div>
                             <div className="h-2 rounded-full bg-white border border-slate-100 overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${summary.isOther ? 'bg-blue-500' : 'bg-slate-700'}`}
                                  style={{ width: `${Math.min(100, summary.percent)}%` }}
                                />
                             </div>
                          </button>
                       ))}
                    </div>
                 )}
              </div>
           )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-4">
           {/* Sticky Form with Fixed Footer */}
           <div className={`relative bg-white rounded-2xl shadow-sm border ${isEditingForm ? 'border-amber-200' : 'border-slate-100'} overflow-hidden sticky top-6 flex flex-col max-h-[calc(100vh-3rem)]`}>
              {/* Fixed Header */}
              <div className={`p-4 border-b flex items-center gap-3 shrink-0 ${isEditingForm ? 'bg-amber-50 border-amber-100' : 'bg-slate-50 border-slate-100'}`}>
                 <div className={`p-2 rounded-lg ${isEditingForm ? 'bg-amber-100 text-amber-600' : 'bg-blue-100 text-blue-600'}`}>
                    {isEditingForm ? <Edit2 size={20} /> : <Plus size={20} />}
                 </div>
                 <h3 className="font-black text-slate-800 uppercase tracking-tight">
                    {editingRuleId !== null ? 'Update Subscription' : isEditing ? 'Update Record' : 'Log Expense'}
                 </h3>
              </div>

              <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
                 {/* Scrollable Inputs */}
                 <div className="p-6 space-y-5 overflow-y-auto flex-1 custom-scrollbar">
                     <div className="grid grid-cols-2 gap-3">
                        <button
                           type="button"
                           onClick={() => setTransactionType('one-time')}
                           disabled={editingRuleId !== null}
                           className={`p-3 rounded-xl border-2 text-[10px] font-black uppercase tracking-widest transition-all ${transactionType === 'one-time' ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-slate-100 text-slate-400'}`}
                        >
                           One-Time
                        </button>
                        <button
                           type="button"
                           onClick={() => setTransactionType('recurring')}
                           disabled={isEditing !== null}
                           className={`p-3 rounded-xl border-2 text-[10px] font-black uppercase tracking-widest transition-all ${transactionType === 'recurring' ? 'border-purple-600 bg-purple-50 text-purple-700' : 'border-slate-100 text-slate-400'}`}
                        >
                          Month Start
                        </button>
                     </div>

                     <div className="space-y-4">
                        <div className="relative">
                           <input
                             type="date"
                             required
                             className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm font-bold focus:ring-2 focus:ring-blue-500 outline-none transition-all"
                             value={formData.date}
                             onChange={e => setFormData({...formData, date: e.target.value})}
                           />
                        </div>

                        <CategoryCombobox
                           categories={categories}
                           value={formData.categoryId}
                           onChange={categoryId => setFormData({...formData, categoryId})}
                           onCreateCategory={handleCreateCategory}
                           ariaLabel="Expense category"
                        />

                        <div className="relative">
                           <input
                             placeholder="Merchant Name"
                             list="expense-merchants"
                             className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm font-bold focus:ring-2 focus:ring-blue-500 outline-none transition-all"
                             value={formData.merchantName}
                             onChange={e => setFormData({...formData, merchantName: e.target.value})}
                           />
                           <datalist id="expense-merchants">
                              {merchants?.map(merchant => <option key={merchant} value={merchant} />)}
                           </datalist>
                           <Building2 size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-300 pointer-events-none" />
                        </div>

                        {/* Payment Method Selector */}
                        <div className="space-y-2">
                           <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Payment Method</label>
                           <div className={PAYMENT_METHOD_GRID_CLASS}>
                              {PAYMENT_METHODS.map(method => (
                                 <button
                                    key={method.id}
                                    type="button"
                                    title={method.id}
                                    onClick={() => setFormData({...formData, paymentMethod: method.id})}
                                    className={`min-w-0 px-1.5 py-2 rounded-lg border-2 flex flex-col items-center justify-center transition-all ${formData.paymentMethod === method.id ? 'border-blue-600 bg-blue-50 ' + method.color : 'border-slate-50 bg-slate-50 text-slate-400'}`}
                                 >
                                    <PaymentCardArt
                                      method={method.id}
                                      className={`w-9 h-auto transition-all ${formData.paymentMethod === method.id ? '' : 'opacity-60'}`}
                                    />
                                    <span className="text-[7px] sm:text-[8px] font-black uppercase mt-1 truncate w-full text-center">{method.id.split(' ')[0]}</span>
                                 </button>
                              ))}
                           </div>
                        </div>

                        <div className="relative">
                           <DecimalInput
                             placeholder="0.00"
                             maxDecimalPlaces={2}
                             required
                             className="w-full bg-slate-50 border border-slate-200 rounded-xl py-3 pl-3 pr-20 text-lg font-black focus:ring-2 focus:ring-blue-500 outline-none transition-all"
                             value={formData.amount}
                             onChangeValue={amount => setFormData({...formData, amount})}
                           />
                           <button
                             type="button"
                             onClick={() => setIsCalculatorOpen(current => !current)}
                             className={`absolute right-9 top-1/2 -translate-y-1/2 rounded-lg p-1.5 transition-all ${
                               isCalculatorOpen
                                 ? 'bg-blue-100 text-blue-600'
                                 : 'text-slate-400 hover:bg-slate-100 hover:text-blue-600'
                             }`}
                             title="Open calculator"
                             aria-label="Open calculator"
                           >
                             <Calculator size={16} />
                           </button>
                           <span className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-300 font-black">$</span>
                        </div>

                        <textarea
                           placeholder="Add a brief description..."
                           rows={2}
                           className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs font-medium focus:ring-2 focus:ring-blue-500 outline-none transition-all resize-none"
                           value={formData.description}
                           onChange={e => setFormData({...formData, description: e.target.value})}
                        />
                     </div>
                 </div>

                 {/* Fixed Footer with Buttons */}
                 <div className="p-4 bg-slate-50 border-t border-slate-100 shrink-0">
                     <div className="flex gap-3">
                        <button type="submit" className={`flex-1 py-3.5 rounded-xl font-black text-sm uppercase tracking-widest shadow-lg transition-all active:scale-[0.98] text-white ${transactionType === 'recurring' ? 'bg-purple-600 hover:bg-purple-700' : 'bg-slate-900 hover:bg-slate-800'}`}>
                           {isEditingForm ? 'Apply Update' : 'Record Flow'}
                        </button>
                        {isEditingForm && (
                           <button type="button" onClick={resetEditingForm} className="px-5 bg-slate-100 text-slate-600 rounded-xl font-bold hover:bg-slate-200 transition-all"><X size={20}/></button>
                        )}
                     </div>
                 </div>
              </form>

              {isCalculatorOpen && typeof document !== 'undefined' && createPortal(
                 <div
                   ref={calculatorRef}
                   className="fixed z-[9999] w-[calc(100vw-3rem)] max-w-[300px]"
                   style={{
                     left: calculatorPosition.x,
                     top: calculatorPosition.y,
                     zIndex: 9999,
                   }}
                 >
                    <CalculatorPanel
                      initialValue={formData.amount}
                      dragHandleProps={{
                        className: 'cursor-move',
                        onPointerDown: startCalculatorDrag,
                        onPointerMove: moveCalculator,
                        onPointerUp: stopCalculatorDrag,
                        onPointerCancel: stopCalculatorDrag,
                      }}
                      onClose={() => setIsCalculatorOpen(false)}
                      onUseAmount={amount => setFormData({...formData, amount})}
                    />
                 </div>,
                 document.body
              )}
           </div>
        </div>

        <div className="lg:col-span-8 space-y-6">
           <div className="bg-white p-4 rounded-2xl shadow-sm border border-slate-100 flex flex-wrap items-center gap-4">
              <div className="relative flex-1 min-w-[200px]">
                 <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                 <input
                   placeholder="Search ledger..."
                   className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm font-bold focus:outline-none focus:ring-2 focus:ring-blue-500"
                   value={descriptionSearch}
                   onChange={e => setDescriptionSearch(e.target.value)}
                 />
              </div>

              <div className="flex items-center gap-1 bg-slate-50 p-1 border border-slate-200 rounded-xl">
                {(['category', 'date', 'list'] as LedgerGroupMode[]).map(mode => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => handleLedgerGroupModeChange(mode)}
                    className={`px-3 py-2 rounded-lg text-[10px] font-black uppercase tracking-wide transition-all ${ledgerGroupMode === mode ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                  >
                    {mode === 'list' ? 'List' : mode}
                  </button>
                ))}
              </div>

              <select
                className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-black uppercase tracking-tighter focus:ring-2 focus:ring-blue-500 outline-none"
                value={categoryFilter}
                onChange={e => setCategoryFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))}
              >
                <option value="all">All Categories</option>
                {categories?.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>

              <div className="flex items-center gap-2">
                 <label className="sr-only" htmlFor="expense-sort-key">Sort transactions</label>
                 <select
                   id="expense-sort-key"
                   className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-black uppercase tracking-tighter focus:ring-2 focus:ring-blue-500 outline-none"
                   value={sortConfig.key}
                   onChange={e => handleSortKeyChange(e.target.value as ExpenseSortKey)}
                 >
                   <option value="date">Sort: Date</option>
                   <option value="amount">Sort: Price</option>
                   <option value="category">Sort: Category</option>
                   <option value="merchantName">Sort: Merchant</option>
                 </select>
                 {showSortDirection && (
                   <button
                     type="button"
                     onClick={toggleSortDirection}
                     className="inline-flex items-center gap-2 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-black uppercase text-slate-600 hover:text-blue-600 transition-colors"
                     title={`Sort ${sortLabels[sortConfig.key]}: ${sortDirectionLabel}`}
                     aria-label={`Change ${sortLabels[sortConfig.key]} sort order`}
                   >
                      {sortLabels[sortConfig.key]}: {sortDirectionLabel}
                   </button>
                 )}
              </div>
           </div>

           <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden divide-y divide-slate-50">
              {viewMode === 'transactions' ? (
                 expenses.length === 0 ? (
                    <div className="p-20 text-center text-slate-400 font-bold bg-white">
                       <Receipt size={48} className="mx-auto mb-4 opacity-10" />
                       No records found for this period.
                       <div className="mt-2 text-xs font-medium text-slate-300">Log your first expense with the form on the left.</div>
                    </div>
                 ) : (
                    ledgerGroups.map(group => (
                       <div key={group.key}>
                          {ledgerGroupMode !== 'list' && (
                             <div className="px-5 py-3 bg-slate-50/80 flex items-center justify-between gap-3">
                                <div>
                                   <div className="text-xs font-black uppercase tracking-wide text-slate-700">{group.title}</div>
                                   <div className="text-[10px] font-bold text-slate-400">{group.items.length} transaction{group.items.length === 1 ? '' : 's'}</div>
                                </div>
                                <div className="text-sm font-black text-slate-800">{formatCurrency(group.total)}</div>
                             </div>
                          )}
                          <div className="divide-y divide-slate-50">
                             {group.items.map(exp => {
                                const cat = categories?.find(c => c.id === exp.categoryId);
                                const pMethod = PAYMENT_METHODS.find(m => m.id === exp.paymentMethod);
                                return (
                                   <div key={exp.id} className="group p-5 flex items-center justify-between hover:bg-slate-50/80 transition-all">
                                      <div className="flex items-center gap-5 min-w-0">
                                         <div className={`p-3 rounded-xl shrink-0 ${exp.recurringInstanceKey ? 'bg-purple-50 text-purple-600 border border-purple-100' : 'bg-slate-50 text-slate-600 border border-slate-200'} group-hover:scale-110 transition-transform`}>
                                            {getCategoryIcon(cat?.name || '')}
                                         </div>
                                         <div className="min-w-0">
                                            <div className="flex items-center gap-2 flex-wrap">
                                               <h4 className="font-black text-slate-800 leading-none truncate">{exp.merchantName}</h4>
                                               {exp.recurringInstanceKey && (
                                                  <span className="px-1.5 py-0.5 rounded text-[8px] font-black uppercase tracking-widest bg-purple-600 text-white">Auto</span>
                                               )}
                                               {exp.paymentMethod && (
                                                  <span className={`px-1.5 py-0.5 rounded text-[8px] font-black uppercase tracking-widest border ${pMethod?.bg || 'bg-slate-50'} ${pMethod?.color || 'text-slate-500'}`}>
                                                     {exp.paymentMethod}
                                                  </span>
                                               )}
                                            </div>
                                            <div className="text-[10px] font-bold text-slate-400 uppercase tracking-tighter mt-1.5 flex items-center gap-2 flex-wrap">
                                               <span>{formatDate(exp.date)}</span>
                                               <span className="w-1 h-1 bg-slate-300 rounded-full" />
                                               <span className="text-blue-500">{cat?.name}</span>
                                            </div>
                                         </div>
                                      </div>

                                      <div className="flex items-center gap-6 shrink-0">
                                         <div className="text-right">
                                            <div className="text-lg font-black text-slate-800 tracking-tight">{formatCurrency(exp.amount)}</div>
                                            {exp.description && <div className="text-[10px] italic text-slate-400 truncate max-w-[120px]">{exp.description}</div>}
                                         </div>
                                         <div className="flex gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-all translate-x-2 group-hover:translate-x-0">
                                            <button onClick={() => startEdit(exp)} className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors" aria-label={`Edit ${exp.merchantName}`}><Edit2 size={16}/></button>
                                            <button onClick={() => setDeleteTarget({id: exp.id!, type: 'transaction'})} className="p-2 text-rose-500 hover:bg-rose-50 rounded-lg transition-colors" aria-label={`Delete ${exp.merchantName}`}><Trash2 size={16}/></button>
                                         </div>
                                      </div>
                                   </div>
                                );
                             })}
                          </div>
                       </div>
                    ))
                 )
              ) : (
                 recurringRules?.length === 0 ? (
                    <div className="p-20 text-center text-slate-400 font-bold bg-white">
                       <Repeat size={48} className="mx-auto mb-4 opacity-10" />
                       No active recurring rules configured.
                    </div>
                 ) : (
                    recurringRules?.map(rule => {
                       const cat = categories?.find(c => c.id === rule.categoryId);
                       const pMethod = PAYMENT_METHODS.find(m => m.id === rule.paymentMethod);
                       return (
                          <div key={rule.id} className="group p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4 hover:bg-purple-50/30 transition-all border-l-4 border-l-transparent hover:border-l-purple-500">
                             <div className="flex items-center gap-5">
                                <div className="p-3 bg-purple-100 text-purple-700 rounded-xl border border-purple-200">
                                   <Repeat size={18} />
                                </div>
                                <div>
                                   <div className="flex items-center gap-2">
                                      <h4 className="font-black text-slate-800 leading-none">{rule.merchantName}</h4>
                                      <span className={`px-1.5 py-0.5 rounded text-[8px] font-black uppercase tracking-widest ${rule.enabled ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-500'}`}>
                                         {rule.enabled ? 'Enabled' : 'Paused'}
                                      </span>
                                      {/* NEW: Payment Badge for Rule */}
                                      {rule.paymentMethod && (
                                         <span className={`px-1.5 py-0.5 rounded text-[8px] font-black uppercase tracking-widest border ${pMethod?.bg || 'bg-slate-50'} ${pMethod?.color || 'text-slate-500'}`}>
                                            {rule.paymentMethod}
                                         </span>
                                      )}
                                   </div>
                                   <div className="text-[10px] font-bold text-slate-400 uppercase tracking-tighter mt-1.5 flex items-center gap-2">
                                      <span>Monthly (Month Start)</span>
                                      <span className="w-1 h-1 bg-slate-300 rounded-full" />
                                      <span className="text-purple-600 font-black">{cat?.name}</span>
                                   </div>
                                </div>
                             </div>

                             <div className="flex w-full md:w-auto items-center justify-between md:justify-end gap-4 md:gap-6">
                                <div className="text-right">
                                   <div className="text-lg font-black text-slate-800 tracking-tight">{formatCurrency(rule.amount)}</div>
                                   <div className="text-[10px] text-slate-400 font-bold uppercase">Expected: 1st of month</div>
                                </div>
                                <div className="flex shrink-0 items-center gap-2">
                                   <button
                                      onClick={() => startEditRule(rule)}
                                      className="inline-flex items-center gap-2 px-3 py-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-all font-bold text-xs uppercase tracking-wide border border-blue-100"
                                   >
                                      Edit
                                      <Edit2 size={18} />
                                   </button>
                                   <button
                                      onClick={() => setDeleteTarget({id: rule.id!, type: 'rule'})}
                                      className="inline-flex items-center gap-2 px-3 py-2 text-rose-600 hover:bg-rose-50 rounded-lg transition-all font-bold text-xs uppercase tracking-wide border border-rose-100"
                                   >
                                      Delete
                                      <Trash2 size={18} />
                                   </button>
                                </div>
                             </div>
                          </div>
                       );
                    })
                 )
              )}
           </div>

           <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100 flex items-start gap-3">
              <Info size={16} className="text-slate-400 mt-0.5" />
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-tighter leading-relaxed">
                 Transaction history is stored locally. Recurring expense rules post once at the start of each month, and deleting a rule stops future charges. Manual edits take priority over generated records. Payment methods help you reconcile statements.
              </p>
           </div>
        </div>
      </div>

      {isCleanupOpen && (
        <div className="fixed inset-0 bg-slate-950/50 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
           <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[85vh] flex flex-col overflow-hidden">
              <div className="p-5 border-b border-slate-100 flex items-start justify-between gap-4">
                 <div>
                    <h4 className="font-black text-slate-900 text-lg">Miscellaneous Buffer Cleanup</h4>
                    <p className="text-sm text-slate-500 font-medium">Review suggested category changes for {monthRange.label}. Only category assignments will change.</p>
                 </div>
                 <button onClick={() => setIsCleanupOpen(false)} className="p-2 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Close cleanup panel">
                    <X size={18} />
                 </button>
              </div>

              <div className="overflow-y-auto">
                 {cleanupRows.length === 0 ? (
                    <div className="p-12 text-center text-slate-400 font-bold">
                       No Miscellaneous Buffer transactions in this month.
                    </div>
                 ) : (
                    <div className="divide-y divide-slate-100">
                       {cleanupRows.map(row => {
                          const expense = row.expense;
                          if (!expense.id) return null;
                          const draft = cleanupDrafts[expense.id] || {
                            selected: false,
                            categoryId: row.suggestedCategory?.id || expense.categoryId,
                          };

                          return (
                             <div key={expense.id} className="grid grid-cols-1 md:grid-cols-[auto_1fr_auto] gap-4 p-4 items-center hover:bg-slate-50/80">
                                <label className="flex items-center gap-3">
                                   <input
                                     type="checkbox"
                                     checked={draft.selected}
                                     onChange={e => setCleanupDrafts(current => ({
                                       ...current,
                                       [expense.id!]: { ...draft, selected: e.target.checked },
                                     }))}
                                     className="h-4 w-4 accent-blue-600"
                                   />
                                   <span className="text-[10px] font-black uppercase text-slate-400">Move</span>
                                </label>

                                <div className="min-w-0">
                                   <div className="flex items-center gap-2 flex-wrap">
                                      <div className="font-black text-slate-800">{expense.merchantName}</div>
                                      <span className="text-[10px] font-bold text-slate-400">{formatDate(expense.date)}</span>
                                      <span className="text-[10px] font-bold text-slate-400">{formatCurrency(expense.amount)}</span>
                                   </div>
                                   {expense.description && (
                                      <div className="text-xs text-slate-500 mt-1 truncate">{expense.description}</div>
                                   )}
                                   <div className="text-[10px] font-bold text-blue-500 mt-1">
                                      Suggested: {row.suggestedCategory?.name || 'No confident suggestion'}
                                   </div>
                                </div>

                                <select
                                  value={draft.categoryId}
                                  onChange={e => setCleanupDrafts(current => ({
                                    ...current,
                                    [expense.id!]: { ...draft, categoryId: Number(e.target.value), selected: true },
                                  }))}
                                  className="w-full md:w-56 bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs font-black focus:ring-2 focus:ring-blue-500 outline-none"
                                >
                                  <option value={miscellaneousCategory?.id || 0} disabled>Choose category</option>
                                  {(categories || [])
                                    .filter(category => category.type === 'expense' && category.id !== miscellaneousCategory?.id)
                                    .map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
                                </select>
                             </div>
                          );
                       })}
                    </div>
                 )}
              </div>

              <div className="p-4 bg-slate-50 border-t border-slate-100 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                 <div className="text-xs font-bold text-slate-500">
                    {selectedCleanupCount} selected. A safety backup downloads before anything changes.
                 </div>
                 <div className="flex gap-2">
                    <button onClick={() => setIsCleanupOpen(false)} className="px-4 py-3 rounded-xl bg-white border border-slate-200 text-slate-600 font-bold text-sm hover:bg-slate-100">
                       Cancel
                    </button>
                    <button onClick={applyCleanupUpdates} className="px-4 py-3 rounded-xl bg-slate-900 text-white font-black text-sm uppercase tracking-wide hover:bg-slate-800">
                       Apply Selected
                    </button>
                 </div>
              </div>
           </div>
        </div>
      )}

    </div>
  );
};
