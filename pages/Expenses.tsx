
import React, { useCallback, useRef, useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/index';
import { formatCurrency, formatDate, getCurrentMonthKey, getTodayDateKey } from '../utils/formatters';
import { processRecurringTransactions } from '../services/recurringService';
import { parsePositiveAmount } from '../utils/validation';
import {
  Trash2, Edit2, Plus, X, List, CalendarRange,
  AlertCircle, CheckCircle2, Calendar, Search,
  Filter, ArrowUpDown, ArrowUp, ArrowDown,
  Building2, Receipt, CreditCard, Repeat,
  ArrowRight, Home, Utensils, Zap, Fuel,
  PlayCircle, MoreHorizontal, ShoppingBag, Calculator,
  Info, TrendingDown
} from 'lucide-react';
import { ConfirmModal } from '../components/ConfirmModal';
import { CalculatorPanel } from '../components/CalculatorPanel';
import { DecimalInput } from '../components/DecimalInput';
import { startOfMonth, endOfMonth, format } from 'date-fns';

const PAYMENT_METHODS = [
  { id: 'Debit', icon: CreditCard, color: 'text-blue-600', bg: 'bg-blue-50' },
  { id: 'Chase', icon: CreditCard, color: 'text-sky-700', bg: 'bg-sky-50' },
  { id: 'Discover', icon: CreditCard, color: 'text-amber-600', bg: 'bg-amber-50' },
  { id: 'Amazon', icon: CreditCard, color: 'text-orange-600', bg: 'bg-orange-50' },
];

const SUPPORTED_PAYMENT_METHODS = new Set(PAYMENT_METHODS.map(method => method.id));
const CALCULATOR_MARGIN = 24;

const normalizeEditablePaymentMethod = (paymentMethod?: string) => {
  if (paymentMethod === 'Visa') return 'Chase';
  if (paymentMethod && SUPPORTED_PAYMENT_METHODS.has(paymentMethod)) return paymentMethod;
  return 'Debit';
};

export const Expenses = () => {
  const [isEditing, setIsEditing] = useState<number | null>(null);
  const [viewMode, setViewMode] = useState<'transactions' | 'recurring'>('transactions');
  const [isAddingCategory, setIsAddingCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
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

  const [sortConfig, setSortConfig] = useState<{ key: string, direction: 'asc' | 'desc' }>({
    key: 'date',
    direction: 'desc'
  });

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
        const [y, m] = quickMonth.split('-').map(Number);
        const date = new Date(y, m - 1, 1);
        setDateRange({
           start: format(startOfMonth(date), 'yyyy-MM-dd'),
           end: format(endOfMonth(date), 'yyyy-MM-dd')
        });
     }
  }, [quickMonth]);

  const categories = useLiveQuery(() => db.categories.where('type').equals('expense').toArray(), []);

  const merchants = useLiveQuery(async () => {
    const allExpenses = await db.expenses.toArray();
    const uniqueMerchants = new Set(allExpenses.map(e => e.merchantName).filter(Boolean));
    return Array.from(uniqueMerchants).sort();
  }, []);

  const expenses = useLiveQuery(async () => {
    let results = await db.expenses.where('date').between(dateRange.start, dateRange.end, true, true).toArray();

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
  }, [dateRange, categoryFilter, merchantFilter, descriptionSearch, sortConfig, categories]);

  const recurringRules = useLiveQuery(async () => {
    return await db.recurringRules.where('type').equals('expense').reverse().toArray();
  }, []);

  const metrics = useMemo(() => {
    if (!expenses) return { total: 0, count: 0, topCategory: 'N/A' };
    const total = expenses.reduce((acc, e) => acc + e.amount, 0);
    const catMap: Record<number, number> = {};
    expenses.forEach(e => catMap[e.categoryId] = (catMap[e.categoryId] || 0) + e.amount);

    let maxVal = 0, topCatId = -1;
    Object.entries(catMap).forEach(([id, val]) => {
      if (val > maxVal) { maxVal = val; topCatId = Number(id); }
    });

    const topCategory = categories?.find(c => c.id === topCatId)?.name || 'N/A';
    return { total, count: expenses.length, topCategory };
  }, [expenses, categories]);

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

  const handleSort = (key: string) => {
     setSortConfig(current => ({
         key,
         direction: current.key === key && current.direction === 'desc' ? 'asc' : 'desc'
     }));
  };

  const startEdit = (exp: any) => {
    setIsEditing(exp.id);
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
    if (parsedAmount === null) {
      setStatusMsg({ type: 'error', text: 'Expense amount must be a valid number greater than zero.' });
      return;
    }

    if (transactionType === 'recurring' && isEditing === null) {
      await db.recurringRules.add({
        type: 'expense',
        name: formData.description || formData.merchantName,
        amount: parsedAmount,
        categoryId: Number(formData.categoryId),
        merchantName: formData.merchantName,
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
    <div className="space-y-8 pb-24">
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
        <div className="p-6 border-b border-slate-50 flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
           <div>
              <h2 className="text-2xl font-black text-slate-800 tracking-tight">Transaction Stream</h2>
              <p className="text-slate-500 text-sm font-medium">Monitoring financial velocity from {dateRange.start} to {dateRange.end}.</p>
           </div>

           <div className="flex bg-slate-100 p-1 rounded-xl w-full md:w-auto">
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

        <div className="grid grid-cols-2 lg:grid-cols-4 divide-x divide-slate-50 bg-slate-50/30">
           <div className="p-6">
              <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Total Outflow</div>
              <div className="text-xl font-black text-slate-800">{formatCurrency(metrics.total)}</div>
           </div>
           <div className="p-6">
              <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Transaction Count</div>
              <div className="text-xl font-black text-slate-800">{metrics.count} <span className="text-xs text-slate-400">items</span></div>
           </div>
           <div className="p-6">
              <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Daily Burn Rate</div>
              <div className="text-xl font-black text-slate-800">{formatCurrency(metrics.total / 30)}</div>
           </div>
           <div className="p-6 bg-blue-50/20">
              <div className="text-[10px] font-black text-blue-400 uppercase tracking-widest mb-1">Heavy Category</div>
              <div className="text-xl font-black text-blue-700 truncate">{metrics.topCategory}</div>
           </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-4">
           {/* Sticky Form with Fixed Footer */}
           <div className={`relative bg-white rounded-2xl shadow-sm border ${isEditing ? 'border-amber-200' : 'border-slate-100'} overflow-hidden sticky top-6 flex flex-col max-h-[calc(100vh-3rem)]`}>
              {/* Fixed Header */}
              <div className={`p-4 border-b flex items-center gap-3 shrink-0 ${isEditing ? 'bg-amber-50 border-amber-100' : 'bg-slate-50 border-slate-100'}`}>
                 <div className={`p-2 rounded-lg ${isEditing ? 'bg-amber-100 text-amber-600' : 'bg-blue-100 text-blue-600'}`}>
                    {isEditing ? <Edit2 size={20} /> : <Plus size={20} />}
                 </div>
                 <h3 className="font-black text-slate-800 uppercase tracking-tight">
                    {isEditing ? 'Update Record' : 'Log Expense'}
                 </h3>
              </div>

              <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
                 {/* Scrollable Inputs */}
                 <div className="p-6 space-y-5 overflow-y-auto flex-1 custom-scrollbar">
                     <div className="grid grid-cols-2 gap-3">
                        <button
                           type="button"
                           onClick={() => setTransactionType('one-time')}
                           className={`p-3 rounded-xl border-2 text-[10px] font-black uppercase tracking-widest transition-all ${transactionType === 'one-time' ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-slate-100 text-slate-400'}`}
                        >
                           One-Time
                        </button>
                        <button
                           type="button"
                           onClick={() => setTransactionType('recurring')}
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

                        <div className="flex gap-2">
                           <select
                             required
                             className="flex-1 bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm font-bold focus:ring-2 focus:ring-blue-500 outline-none appearance-none"
                             value={formData.categoryId}
                             onChange={e => setFormData({...formData, categoryId: Number(e.target.value)})}
                           >
                             <option value={0} disabled>Select Category</option>
                             {categories?.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                           </select>
                           <button type="button" onClick={() => setIsAddingCategory(true)} className="p-3 bg-slate-100 text-slate-600 rounded-xl border border-slate-200 hover:bg-slate-200"><Plus size={20}/></button>
                        </div>

                        <div className="relative">
                           <input
                             placeholder="Merchant Name"
                             className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm font-bold focus:ring-2 focus:ring-blue-500 outline-none transition-all"
                             value={formData.merchantName}
                             onChange={e => setFormData({...formData, merchantName: e.target.value})}
                           />
                           <Building2 size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-300 pointer-events-none" />
                        </div>

                        {/* Payment Method Selector */}
                        <div className="space-y-2">
                           <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Payment Method</label>
                           <div className="grid grid-cols-4 gap-1.5">
                              {PAYMENT_METHODS.map(method => (
                                 <button
                                    key={method.id}
                                    type="button"
                                    title={method.id}
                                    onClick={() => setFormData({...formData, paymentMethod: method.id})}
                                    className={`p-2 rounded-lg border-2 flex flex-col items-center justify-center transition-all ${formData.paymentMethod === method.id ? 'border-blue-600 bg-blue-50 ' + method.color : 'border-slate-50 bg-slate-50 text-slate-400'}`}
                                 >
                                    <method.icon size={16} />
                                    <span className="text-[8px] font-black uppercase mt-1 truncate w-full text-center">{method.id.split(' ')[0]}</span>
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
                           {isEditing ? 'Apply Update' : 'Record Flow'}
                        </button>
                        {isEditing && (
                           <button type="button" onClick={() => { setIsEditing(null); setFormData({...formData, amount: '', merchantName: '', description: ''}); }} className="px-5 bg-slate-100 text-slate-600 rounded-xl font-bold hover:bg-slate-200 transition-all"><X size={20}/></button>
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

              <div className="flex items-center gap-2 bg-slate-50 p-1 border border-slate-200 rounded-xl">
                <div className="relative">
                   <input
                     type="month"
                     value={quickMonth}
                     onChange={e => setQuickMonth(e.target.value)}
                     className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-20"
                   />
                   <div className="p-2 bg-white rounded-lg shadow-sm border border-slate-100 text-slate-900 hover:text-blue-600 transition-all">
                      <Calendar size={14} />
                   </div>
                </div>
                <div className="pr-3 pl-1 text-[11px] font-black text-slate-900 uppercase tracking-tighter">
                   {quickMonth}
                </div>
              </div>

              <select
                className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-black uppercase tracking-tighter focus:ring-2 focus:ring-blue-500 outline-none"
                value={categoryFilter}
                onChange={e => setCategoryFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))}
              >
                <option value="all">Categories</option>
                {categories?.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>

              <button
                onClick={() => handleSort('amount')}
                className="p-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-400 hover:text-blue-600 transition-colors"
                title="Sort by Amount"
              >
                 <ArrowUpDown size={16} />
              </button>
           </div>

           <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden divide-y divide-slate-50">
              {viewMode === 'transactions' ? (
                 expenses?.length === 0 ? (
                    <div className="p-20 text-center text-slate-400 font-bold bg-white">
                       <Receipt size={48} className="mx-auto mb-4 opacity-10" />
                       No records found for this period.
                    </div>
                 ) : (
                    expenses?.map(exp => {
                       const cat = categories?.find(c => c.id === exp.categoryId);
                       const pMethod = PAYMENT_METHODS.find(m => m.id === exp.paymentMethod);
                       return (
                          <div key={exp.id} className="group p-5 flex items-center justify-between hover:bg-slate-50/80 transition-all">
                             <div className="flex items-center gap-5">
                                <div className={`p-3 rounded-xl ${exp.recurringInstanceKey ? 'bg-purple-50 text-purple-600 border border-purple-100' : 'bg-slate-50 text-slate-600 border border-slate-200'} group-hover:scale-110 transition-transform`}>
                                   {getCategoryIcon(cat?.name || '')}
                                </div>
                                <div>
                                   <div className="flex items-center gap-2">
                                      <h4 className="font-black text-slate-800 leading-none">{exp.merchantName}</h4>
                                      {exp.recurringInstanceKey && (
                                         <span className="px-1.5 py-0.5 rounded text-[8px] font-black uppercase tracking-widest bg-purple-600 text-white animate-pulse">Auto</span>
                                      )}
                                      {/* NEW: Payment Badge */}
                                      {exp.paymentMethod && (
                                         <span className={`px-1.5 py-0.5 rounded text-[8px] font-black uppercase tracking-widest border ${pMethod?.bg || 'bg-slate-50'} ${pMethod?.color || 'text-slate-500'}`}>
                                            {exp.paymentMethod}
                                         </span>
                                      )}
                                   </div>
                                   <div className="text-[10px] font-bold text-slate-400 uppercase tracking-tighter mt-1.5 flex items-center gap-2">
                                      <span>{formatDate(exp.date)}</span>
                                      <span className="w-1 h-1 bg-slate-300 rounded-full" />
                                      <span className="text-blue-500">{cat?.name}</span>
                                   </div>
                                </div>
                             </div>

                             <div className="flex items-center gap-6">
                                <div className="text-right">
                                   <div className="text-lg font-black text-slate-800 tracking-tight">{formatCurrency(exp.amount)}</div>
                                   {exp.description && <div className="text-[10px] italic text-slate-400 truncate max-w-[120px]">{exp.description}</div>}
                                </div>
                                <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-all translate-x-2 group-hover:translate-x-0">
                                   <button onClick={() => startEdit(exp)} className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"><Edit2 size={16}/></button>
                                   <button onClick={() => setDeleteTarget({id: exp.id!, type: 'transaction'})} className="p-2 text-rose-500 hover:bg-rose-50 rounded-lg transition-colors"><Trash2 size={16}/></button>
                                </div>
                             </div>
                          </div>
                       );
                    })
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
                          <div key={rule.id} className="group p-5 flex items-center justify-between hover:bg-purple-50/30 transition-all border-l-4 border-l-transparent hover:border-l-purple-500">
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

                             <div className="flex items-center gap-6">
                                <div className="text-right">
                                   <div className="text-lg font-black text-slate-800 tracking-tight">{formatCurrency(rule.amount)}</div>
                                   <div className="text-[10px] text-slate-400 font-bold uppercase">Expected: 1st of month</div>
                                </div>
                                <button
                                   onClick={() => setDeleteTarget({id: rule.id!, type: 'rule'})}
                                   className="inline-flex items-center gap-2 px-3 py-2 text-rose-600 hover:bg-rose-50 rounded-lg transition-all font-bold text-xs uppercase tracking-wide border border-rose-100"
                                >
                                   Delete
                                   <Trash2 size={18} />
                                </button>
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

      {isAddingCategory && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4 backdrop-blur-sm animate-in fade-in">
           <div className="bg-white rounded-2xl shadow-2xl p-6 w-full max-w-sm animate-in zoom-in-95">
              <h4 className="font-black text-slate-800 uppercase mb-4 tracking-tight">New Category</h4>
              <input
                 autoFocus
                 className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 mb-4 focus:ring-2 focus:ring-blue-500 outline-none"
                 placeholder="Category Name"
                 value={newCategoryName}
                 onChange={e => setNewCategoryName(e.target.value)}
              />
              <div className="flex gap-2">
                 <button
                    onClick={async () => {
                       if (!newCategoryName.trim()) return;
                       const id = await db.categories.add({ name: newCategoryName.trim(), type: 'expense', isSystem: false });
                       setFormData({ ...formData, categoryId: Number(id) });
                       setIsAddingCategory(false);
                       setNewCategoryName('');
                    }}
                    className="flex-1 bg-slate-900 text-white py-3 rounded-xl font-bold"
                 >
                    Save Category
                 </button>
                 <button onClick={() => setIsAddingCategory(false)} className="px-4 bg-slate-100 text-slate-600 rounded-xl font-bold">Cancel</button>
              </div>
           </div>
        </div>
      )}
    </div>
  );
};
