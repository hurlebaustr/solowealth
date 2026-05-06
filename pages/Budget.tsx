
import React, { useEffect, useState, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/index';
import { formatCurrency, getCurrentMonthKey } from '../utils/formatters';
import { resolveBudgetLimit } from '../utils/budgets';
import { parseNonNegativeAmount } from '../utils/validation';
import { DecimalInput } from '../components/DecimalInput';
import {
  Save,
  Calendar,
  ChevronRight,
  Home,
  Utensils,
  Zap,
  Fuel,
  PlayCircle,
  MoreHorizontal,
  TrendingDown,
  AlertCircle,
  CheckCircle2,
  Edit3,
  X,
  Info
} from 'lucide-react';

export const Budget = () => {
  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonthKey());
  const [editingLimit, setEditingLimit] = useState<{catId: number, val: string} | null>(null);
  const [editScope, setEditScope] = useState<'selected' | 'default'>('selected');
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (!statusMsg) return;
    const timer = setTimeout(() => setStatusMsg(null), 3000);
    return () => clearTimeout(timer);
  }, [statusMsg]);

  const budgetData = useLiveQuery(async () => {
    const categories = await db.categories.where('type').equals('expense').toArray();
    const limits = await db.budgetLimits.toArray();

    // Calculate spent for selected month
    const startDate = `${selectedMonth}-01`;
    const endDate = `${selectedMonth}-31`;
    const expenses = await db.expenses.where('date').between(startDate, endDate, true, true).toArray();

    const spendMap: Record<number, number> = {};
    expenses.forEach(e => {
      spendMap[e.categoryId] = (spendMap[e.categoryId] || 0) + e.amount;
    });

    return categories.map(cat => {
      const resolved = resolveBudgetLimit(limits, cat.id!, selectedMonth);
      const spent = spendMap[cat.id!] || 0;
      const limit = resolved.activeLimit;
      const remaining = limit - spent;
      const percentage = limit > 0 ? (spent / limit) * 100 : 0;
      const isOver = limit > 0 && spent > limit;

      return {
        ...cat,
        defaultTemplateLimit: resolved.defaultLimit?.monthlyLimit ?? 0,
        limit,
        monthOverrideLimit: resolved.monthOverride?.monthlyLimit,
        remaining,
        percentage,
        spent,
        isOver,
        source: resolved.source,
      };
    });
  }, [selectedMonth]);

  // Summary Metrics
  const summary = useMemo(() => {
    if (!budgetData) return { totalBudget: 0, totalSpent: 0, totalRemaining: 0 };
    const totalBudget = budgetData.reduce((acc, curr) => acc + curr.limit, 0);
    const totalSpent = budgetData.reduce((acc, curr) => acc + curr.spent, 0);
    const totalRemaining = totalBudget - totalSpent;
    return { totalBudget, totalSpent, totalRemaining };
  }, [budgetData]);

  const saveLimit = async (categoryId: number) => {
    if (!editingLimit) return;
    const rawValue = editingLimit.val.trim() === '' ? '0' : editingLimit.val;
    const val = parseNonNegativeAmount(rawValue);
    if (val === null) {
      setStatusMsg({ type: 'error', text: 'Budget limits must be valid numbers that are zero or greater.' });
      return;
    }

    const targetMonthKey = editScope === 'selected' ? selectedMonth : undefined;
    const matchingLimits = await db.budgetLimits
      .filter(limit => limit.categoryId === categoryId && (limit.monthKey || undefined) === targetMonthKey)
      .sortBy('id');
    const existing = matchingLimits.at(-1);

    if (existing) {
      await db.budgetLimits.update(existing.id!, { monthlyLimit: val });
    } else {
      await db.budgetLimits.add({ categoryId, monthlyLimit: val, monthKey: targetMonthKey });
    }
    setEditingLimit(null);
    setStatusMsg({
      type: 'success',
      text: editScope === 'selected'
        ? `Saved a ${selectedMonth} override for this category.`
        : 'Saved the default budget template.',
    });
  };

  const clearMonthOverride = async (categoryId: number) => {
    const matchingLimits = await db.budgetLimits
      .filter(limit => limit.categoryId === categoryId && limit.monthKey === selectedMonth)
      .sortBy('id');
    const override = matchingLimits.at(-1);
    if (!override) return;

    await db.budgetLimits.delete(override.id!);
    setStatusMsg({ type: 'success', text: `Removed the ${selectedMonth} override for this category.` });
  };

  const getCategoryIcon = (name: string) => {
    const n = name.toLowerCase();
    if (n.includes('rent') || n.includes('mortgage')) return <Home size={20} />;
    if (n.includes('food') || n.includes('eat') || n.includes('grocery')) return <Utensils size={20} />;
    if (n.includes('util') || n.includes('electric') || n.includes('water')) return <Zap size={20} />;
    if (n.includes('gas') || n.includes('fuel') || n.includes('transport')) return <Fuel size={20} />;
    if (n.includes('subscri') || n.includes('stream') || n.includes('membership')) return <PlayCircle size={20} />;
    return <MoreHorizontal size={20} />;
  };

  const getStatusColor = (percentage: number, isOver: boolean) => {
    if (isOver) return 'bg-rose-500';
    if (percentage > 85) return 'bg-amber-500';
    return 'bg-emerald-500';
  };

  return (
    <div className="space-y-8 pb-20">
      {statusMsg && (
        <div className={`px-4 py-3 rounded-xl border text-sm font-medium ${
          statusMsg.type === 'success'
            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
            : 'bg-rose-50 text-rose-700 border-rose-200'
        }`}>
          {statusMsg.text}
        </div>
      )}

      {/* Page Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center bg-white p-6 rounded-2xl shadow-sm border border-slate-100 gap-4">
        <div>
          <h2 className="text-2xl font-black text-slate-800 tracking-tight">Financial Guardrails</h2>
          <p className="text-slate-500 text-sm font-medium">Use a reusable default template and optional month-specific overrides for {selectedMonth}.</p>
        </div>

        {/* Refined Month Picker Interaction */}
        <div className="flex items-center gap-2 bg-slate-50 p-1 rounded-xl border border-slate-200">
           <div className="relative">
              <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-20"
              />
              <div className="p-2 bg-white rounded-lg shadow-sm border border-slate-100 text-slate-900 hover:text-blue-600 transition-all">
                <Calendar size={16} />
              </div>
           </div>
           <div className="pr-3 pl-1 text-[13px] font-black text-slate-800 uppercase tracking-tight">
             {selectedMonth}
           </div>
        </div>
      </div>

      <div className="bg-white p-4 rounded-2xl shadow-sm border border-slate-100 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <div className="text-xs font-black text-slate-400 uppercase tracking-[0.2em] mb-1">Editing Mode</div>
          <div className="text-sm font-semibold text-slate-700">
            {editScope === 'selected'
              ? `Changes apply only to ${selectedMonth}.`
              : 'Changes update the reusable default template.'}
          </div>
        </div>
        <div className="flex bg-slate-100 p-1 rounded-xl">
          <button
            onClick={() => setEditScope('selected')}
            className={`px-4 py-2 rounded-lg text-xs font-black uppercase tracking-widest transition-all ${
              editScope === 'selected' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            Edit {selectedMonth}
          </button>
          <button
            onClick={() => setEditScope('default')}
            className={`px-4 py-2 rounded-lg text-xs font-black uppercase tracking-widest transition-all ${
              editScope === 'default' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            Edit Template
          </button>
        </div>
      </div>

      {/* Macro Summary Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100 flex items-center gap-4 hover:shadow-md transition-shadow">
           <div className="p-3 bg-blue-50 rounded-xl text-blue-600"><TrendingDown size={24} /></div>
           <div>
              <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Total Budgeted</div>
              <div className="text-2xl font-black text-slate-800 tracking-tight">{formatCurrency(summary.totalBudget)}</div>
           </div>
        </div>
        <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100 flex items-center gap-4 hover:shadow-md transition-shadow">
           <div className="p-3 bg-slate-900 rounded-xl text-white"><AlertCircle size={24} /></div>
           <div>
              <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Spent to Date</div>
              <div className="text-2xl font-black text-slate-800 tracking-tight">{formatCurrency(summary.totalSpent)}</div>
           </div>
        </div>
        <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100 flex items-center gap-4 hover:shadow-md transition-shadow">
           <div className="p-3 bg-emerald-50 rounded-xl text-emerald-600"><CheckCircle2 size={24} /></div>
           <div>
              <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Remaining Liquid</div>
              <div className={`text-2xl font-black tracking-tight ${summary.totalRemaining < 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                {formatCurrency(summary.totalRemaining)}
              </div>
           </div>
        </div>
      </div>

      {/* Budget Tracker List */}
      <div className="space-y-4">
        <h3 className="text-xs font-black text-slate-400 uppercase tracking-[0.2em] px-1">Categorical Breakdown</h3>
        <div className="grid grid-cols-1 gap-4">
          {budgetData?.map(item => (
            <div key={item.id} className="group bg-white p-5 rounded-2xl shadow-sm border border-slate-100 hover:border-blue-200 transition-all flex flex-col md:flex-row items-stretch md:items-center gap-6 relative">
              {/* Category Icon & Name */}
              <div className="flex items-center gap-4 md:w-1/4">
                <div className={`p-3 rounded-xl ${item.isOver ? 'bg-rose-50 text-rose-600' : 'bg-slate-50 text-slate-600 group-hover:bg-blue-50 group-hover:text-blue-600'} transition-colors`}>
                  {getCategoryIcon(item.name)}
                </div>
                <div>
                  <h4 className="font-black text-slate-800 group-hover:text-blue-700 transition-colors leading-tight">{item.name}</h4>
                  <div className="text-[10px] font-bold text-slate-400 uppercase tracking-tighter mt-0.5">Category Tracker</div>
                </div>
              </div>

              {/* Limit Editor */}
              <div className="md:w-1/4 flex flex-col">
                <div className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">
                  {editScope === 'selected' ? 'Month Limit' : 'Default Template'}
                </div>
                {editingLimit?.catId === item.id ? (
                  <div className="flex items-center gap-2">
                    <DecimalInput
                      autoFocus
                      className="bg-slate-50 text-slate-900 w-24 border border-blue-200 rounded-lg px-2 py-1.5 text-sm font-black focus:ring-2 focus:ring-blue-500 outline-none"
                      value={editingLimit.val}
                      placeholder="0.00"
                      maxDecimalPlaces={2}
                      onChangeValue={(val) => setEditingLimit({catId: item.id!, val})}
                      onKeyDown={(e) => e.key === 'Enter' && saveLimit(item.id!)}
                    />
                    <button onClick={() => saveLimit(item.id!)} className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors"><Save size={18} /></button>
                    <button onClick={() => setEditingLimit(null)} className="p-1.5 text-slate-400 hover:bg-slate-100 rounded-lg transition-colors"><X size={18} /></button>
                  </div>
                ) : (
                  <div
                    onClick={() => {
                      const editableLimit = editScope === 'selected'
                        ? (item.monthOverrideLimit ?? item.limit)
                        : item.defaultTemplateLimit;
                      setEditingLimit({catId: item.id!, val: editableLimit === 0 ? '' : editableLimit.toString()});
                    }}
                    className="flex items-center gap-2 cursor-pointer group/limit"
                  >
                    <span className="text-lg font-black text-slate-800 tracking-tight">
                      {editScope === 'selected'
                        ? (item.monthOverrideLimit ?? item.limit) > 0
                          ? formatCurrency(item.monthOverrideLimit ?? item.limit)
                          : <span className="text-slate-300 font-bold">No Limit</span>
                        : item.defaultTemplateLimit > 0
                          ? formatCurrency(item.defaultTemplateLimit)
                          : <span className="text-slate-300 font-bold">No Limit</span>}
                    </span>
                    <Edit3 size={14} className="text-slate-300 group-hover/limit:text-blue-600 opacity-0 group-hover/limit:opacity-100 transition-all" />
                  </div>
                )}
                <div className="mt-1 text-[10px] font-black uppercase tracking-wide text-slate-400">
                  {item.source === 'override' ? 'Using month override' : item.source === 'default' ? 'Using default template' : 'No active limit'}
                </div>
                {editScope === 'selected' && item.monthOverrideLimit !== undefined && (
                  <button
                    onClick={() => clearMonthOverride(item.id!)}
                    className="mt-2 text-[10px] font-black uppercase tracking-wide text-blue-600 hover:text-blue-800"
                  >
                    Use Default Instead
                  </button>
                )}
              </div>

              {/* Status Visualizer */}
              <div className="flex-1 flex flex-col">
                <div className="flex justify-between items-end mb-2">
                   <div className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Month Progress</div>
                   <div className="text-right">
                      <div className="text-sm font-black text-slate-800 leading-none">{formatCurrency(item.spent)}</div>
                      <div className={`text-[10px] font-black uppercase tracking-tighter ${item.isOver ? 'text-rose-600' : 'text-slate-400'}`}>
                        {item.isOver ? `${formatCurrency(Math.abs(item.remaining))} OVER` : `${formatCurrency(item.remaining)} REMAINING`}
                      </div>
                   </div>
                </div>

                <div className="relative h-3 w-full bg-slate-100 rounded-full overflow-hidden border border-slate-50">
                  <div
                    className={`h-full rounded-full transition-all duration-1000 ease-out ${getStatusColor(item.percentage, item.isOver)}`}
                    style={{ width: `${Math.min(100, item.percentage)}%` }}
                  />
                  {item.percentage > 100 && (
                     <div className="absolute right-0 top-0 h-full w-2 bg-rose-900 animate-pulse" />
                  )}
                </div>

                <div className="flex justify-between items-center mt-1.5">
                   <div className={`text-[10px] font-black tracking-widest uppercase ${item.isOver ? 'text-rose-600' : 'text-slate-400'}`}>
                      {item.isOver ? 'Cap Exceeded' : `${Math.round(item.percentage)}% Capacity`}
                   </div>
                   {item.isOver && <AlertCircle size={12} className="text-rose-600 animate-bounce" />}
                </div>
              </div>

              {/* Action Link */}
              <div className="hidden md:flex items-center justify-center pl-4 border-l border-slate-50">
                 <ChevronRight size={20} className="text-slate-300 group-hover:text-blue-500 transition-colors" />
              </div>
            </div>
          ))}

          {budgetData?.length === 0 && (
            <div className="p-20 text-center bg-white rounded-3xl border border-dashed border-slate-200">
               <div className="text-slate-400 font-bold">No expense categories found. Start by adding transactions in the Expenses tab.</div>
            </div>
          )}
        </div>
      </div>

      {/* Policy Note */}
      <div className="p-4 bg-blue-50/50 border border-blue-100 rounded-xl flex items-center gap-3">
         <Info size={20} className="text-blue-500 shrink-0" />
         <p className="text-xs font-bold text-blue-700 uppercase tracking-tighter">
            Budgets are local to this device. Each category can use the default template or a month-specific override for {selectedMonth}.
         </p>
      </div>
    </div>
  );
};
