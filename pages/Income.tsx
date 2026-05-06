
import React, { useState, useEffect, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/index';
import { formatCurrency, formatDate, getCurrentMonthKey, getTodayDateKey } from '../utils/formatters';
import { parsePositiveAmount } from '../utils/validation';
import {
  Trash2, Edit2, Plus, X, Search, Calendar,
  ArrowUpDown, TrendingUp, Building2, Briefcase,
  Wallet, DollarSign, Clock, Info, CheckCircle2,
  LineChart, Banknote, Landmark
} from 'lucide-react';
import { ConfirmModal } from '../components/ConfirmModal';
import { DecimalInput } from '../components/DecimalInput';
import { startOfMonth, endOfMonth, format } from 'date-fns';

export const Income = () => {
  const [isEditing, setIsEditing] = useState<number | null>(null);
  const [statusMsg, setStatusMsg] = useState<{type: 'success' | 'error', text: string} | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<number | null>(null);

  const [formData, setFormData] = useState({
    date: getTodayDateKey(),
    sourceName: '',
    amount: '',
    description: ''
  });

  const [dateRange, setDateRange] = useState({
    start: format(startOfMonth(new Date()), 'yyyy-MM-dd'),
    end: format(endOfMonth(new Date()), 'yyyy-MM-dd')
  });
  const [quickMonth, setQuickMonth] = useState(getCurrentMonthKey());
  const [sourceSearch, setSourceSearch] = useState('');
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

  const incomes = useLiveQuery(async () => {
    let results = await db.income.where('date').between(dateRange.start, dateRange.end, true, true).toArray();

    if (sourceSearch) {
       const lower = sourceSearch.toLowerCase();
       results = results.filter(i => (i.sourceName.toLowerCase().includes(lower) || (i.description && i.description.toLowerCase().includes(lower))));
    }

    results.sort((a: any, b: any) => {
        let valA = a[sortConfig.key];
        let valB = b[sortConfig.key];
        if (typeof valA === 'string') valA = valA.toLowerCase();
        if (typeof valB === 'string') valB = valB.toLowerCase();
        if (valA < valB) return sortConfig.direction === 'asc' ? -1 : 1;
        if (valA > valB) return sortConfig.direction === 'asc' ? 1 : -1;
        return 0;
    });
    return results;
  }, [dateRange, sourceSearch, sortConfig]);

  const sources = useLiveQuery(() => db.income.orderBy('sourceName').uniqueKeys(), []);

  // Summary Metrics Calculation
  const metrics = useMemo(() => {
    if (!incomes) return { total: 0, count: 0, topSource: 'N/A' };
    const total = incomes.reduce((acc, i) => acc + i.amount, 0);
    const srcMap: Record<string, number> = {};
    incomes.forEach(i => srcMap[i.sourceName] = (srcMap[i.sourceName] || 0) + i.amount);

    let maxVal = 0, topSrc = 'N/A';
    Object.entries(srcMap).forEach(([src, val]) => {
      if (val > maxVal) { maxVal = val; topSrc = src; }
    });

    return { total, count: incomes.length, topSource: topSrc };
  }, [incomes]);

  const getSourceIcon = (name: string) => {
    const n = name.toLowerCase();
    if (n.includes('salary') || n.includes('paycheck') || n.includes('job')) return <Landmark size={18} />;
    if (n.includes('freelance') || n.includes('gig') || n.includes('side')) return <Briefcase size={18} />;
    if (n.includes('invest') || n.includes('stock') || n.includes('div')) return <LineChart size={18} />;
    if (n.includes('gift') || n.includes('bonus')) return <Banknote size={18} />;
    return <TrendingUp size={18} />;
  };

  const handleSort = (key: string) => {
     setSortConfig(current => ({
         key,
         direction: current.key === key && current.direction === 'desc' ? 'asc' : 'desc'
     }));
  };

  const startEdit = (inc: any) => {
    setIsEditing(inc.id);
    setFormData({
      date: inc.date,
      sourceName: inc.sourceName,
      amount: inc.amount.toString(),
      description: inc.description || ''
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedAmount = parsePositiveAmount(formData.amount);

    if (!formData.date) {
      setStatusMsg({ type: 'error', text: 'Choose a valid income date before saving.' });
      return;
    }
    if (!formData.sourceName.trim()) {
      setStatusMsg({ type: 'error', text: 'Enter an income source before saving.' });
      return;
    }
    if (parsedAmount === null) {
      setStatusMsg({ type: 'error', text: 'Income amount must be a valid number greater than zero.' });
      return;
    }

    const payload = {
      date: formData.date,
      sourceName: formData.sourceName.trim(),
      amount: parsedAmount,
      description: formData.description
    };

    if (isEditing !== null) {
      await db.income.update(isEditing, payload);
      setIsEditing(null);
      setStatusMsg({ type: 'success', text: "Income updated." });
    } else {
      await db.income.add(payload);
      setStatusMsg({ type: 'success', text: "Income recorded." });
    }
    setFormData({ ...formData, amount: '', description: '', sourceName: '' });
  };

  return (
    <div className="space-y-8 pb-24">
       <ConfirmModal
         isOpen={deleteTarget !== null}
         title="Delete Income Record?"
         message="This will remove the entry from your ledger permanently. Proceed?"
         onConfirm={async () => {
            if (deleteTarget !== null) await db.income.delete(deleteTarget);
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

      {/* 1. Header & Performance Metrics */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
        <div className="p-6 border-b border-slate-50 flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
           <div>
              <h2 className="text-2xl font-black text-slate-800 tracking-tight">Income Stream</h2>
              <p className="text-slate-500 text-sm font-medium">Tracking all financial inflows for {quickMonth}.</p>
           </div>

           <div className="bg-emerald-50 px-4 py-2 rounded-xl border border-emerald-100 flex items-center gap-2">
              <div className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse" />
              <span className="text-xs font-black text-emerald-700 uppercase tracking-widest">Active Revenue Monitoring</span>
           </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 divide-x divide-slate-50 bg-slate-50/30">
           <div className="p-6">
              <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Total Inflow</div>
              <div className="text-xl font-black text-slate-800">{formatCurrency(metrics.total)}</div>
           </div>
           <div className="p-6">
              <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Total Entries</div>
              <div className="text-xl font-black text-slate-800">{metrics.count} <span className="text-xs text-slate-400 font-bold uppercase ml-1">Deposits</span></div>
           </div>
           <div className="p-6">
              <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Average Deposit</div>
              <div className="text-xl font-black text-slate-800">{formatCurrency(metrics.count > 0 ? metrics.total / metrics.count : 0)}</div>
           </div>
           <div className="p-6 bg-emerald-50/20">
              <div className="text-[10px] font-black text-emerald-400 uppercase tracking-widest mb-1">Primary Source</div>
              <div className="text-xl font-black text-emerald-700 truncate">{metrics.topSource}</div>
           </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* 2. Enhanced Income Entry Portal */}
        <div className="lg:col-span-4">
           <div className={`bg-white rounded-2xl shadow-sm border ${isEditing ? 'border-amber-200' : 'border-slate-100'} overflow-hidden sticky top-8`}>
              <div className={`p-4 border-b flex items-center gap-3 ${isEditing ? 'bg-amber-50 border-amber-100' : 'bg-slate-50 border-slate-100'}`}>
                 <div className={`p-2 rounded-lg ${isEditing ? 'bg-amber-100 text-amber-600' : 'bg-emerald-100 text-emerald-600'}`}>
                    {isEditing ? <Edit2 size={20} /> : <Plus size={20} />}
                 </div>
                 <h3 className="font-black text-slate-800 uppercase tracking-tight">
                    {isEditing ? 'Update Entry' : 'Log Revenue'}
                 </h3>
              </div>

              <form onSubmit={handleSubmit} className="p-6 space-y-5">
                 <div className="space-y-4">
                    <div className="relative">
                       <input
                         type="date"
                         required
                         className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm font-bold focus:ring-2 focus:ring-emerald-500 outline-none transition-all"
                         value={formData.date}
                         onChange={e => setFormData({...formData, date: e.target.value})}
                       />
                       <Clock size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-300 pointer-events-none" />
                    </div>

                    <div className="relative">
                       <input
                         placeholder="Revenue Source (e.g. Salary)"
                         list="source-list"
                         required
                         className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm font-bold focus:ring-2 focus:ring-emerald-500 outline-none transition-all"
                         value={formData.sourceName}
                         onChange={e => setFormData({...formData, sourceName: e.target.value})}
                       />
                       <Landmark size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-300 pointer-events-none" />
                       <datalist id="source-list">{sources?.map((s: any) => <option key={s} value={s} />)}</datalist>
                    </div>

                    <div className="relative">
                       <DecimalInput
                         placeholder="0.00"
                         maxDecimalPlaces={2}
                         required
                         className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-lg font-black focus:ring-2 focus:ring-emerald-500 outline-none transition-all"
                         value={formData.amount}
                         onChangeValue={amount => setFormData({...formData, amount})}
                       />
                       <span className="absolute right-3 top-1/2 -translate-y-1/2 text-emerald-300 font-black">$</span>
                    </div>

                    <textarea
                       placeholder="Add notes or payment details..."
                       rows={2}
                       className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs font-medium focus:ring-2 focus:ring-emerald-500 outline-none transition-all resize-none"
                       value={formData.description}
                       onChange={e => setFormData({...formData, description: e.target.value})}
                    />
                 </div>

                 <div className="flex gap-3 pt-2">
                    <button type="submit" className="flex-1 py-3.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-black text-sm uppercase tracking-widest shadow-lg transition-all active:scale-[0.98]">
                       {isEditing ? 'Save Changes' : 'Record Deposit'}
                    </button>
                    {isEditing && (
                       <button type="button" onClick={() => { setIsEditing(null); setFormData({...formData, amount: '', sourceName: '', description: ''}); }} className="px-5 bg-slate-100 text-slate-600 rounded-xl font-bold hover:bg-slate-200 transition-all"><X size={20}/></button>
                    )}
                 </div>
              </form>
           </div>
        </div>

        {/* 3. Revenue Ledger Stream */}
        <div className="lg:col-span-8 space-y-6">
           {/* Ledger Filters */}
           <div className="bg-white p-4 rounded-2xl shadow-sm border border-slate-100 flex flex-wrap items-center gap-4">
              <div className="relative flex-1 min-w-[200px]">
                 <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                 <input
                   placeholder="Search entries..."
                   className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                   value={sourceSearch}
                   onChange={e => setSourceSearch(e.target.value)}
                 />
              </div>

              {/* Month Picker Trigger Improvement */}
              <div className="flex items-center gap-2 bg-slate-50 p-1 border border-slate-200 rounded-xl">
                <div className="relative">
                   <input
                     type="month"
                     value={quickMonth}
                     onChange={e => setQuickMonth(e.target.value)}
                     className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-20"
                   />
                   <div className="p-2 bg-white rounded-lg shadow-sm border border-slate-100 text-slate-900 hover:text-emerald-600 transition-all">
                      <Calendar size={14} />
                   </div>
                </div>
                <div className="pr-3 pl-1 text-[11px] font-black text-slate-900 uppercase tracking-tighter">
                   {quickMonth}
                </div>
              </div>

              <button
                onClick={() => handleSort('amount')}
                className="p-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-400 hover:text-emerald-600 transition-colors"
                title="Sort by Amount"
              >
                 <ArrowUpDown size={16} />
              </button>
           </div>

           {/* Inflow List */}
           <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden divide-y divide-slate-50">
              {incomes?.length === 0 ? (
                 <div className="p-20 text-center text-slate-400 font-bold bg-white">
                    <TrendingUp size={48} className="mx-auto mb-4 opacity-10 text-emerald-600" />
                    No revenue recorded for this period.
                 </div>
              ) : (
                 incomes?.map(inc => (
                    <div key={inc.id} className="group p-5 flex items-center justify-between hover:bg-emerald-50/10 transition-all">
                       <div className="flex items-center gap-5">
                          <div className="p-3 bg-emerald-50 text-emerald-600 border border-emerald-100 rounded-xl group-hover:scale-110 transition-transform">
                             {getSourceIcon(inc.sourceName)}
                          </div>
                          <div>
                             <h4 className="font-black text-slate-800 leading-none">{inc.sourceName}</h4>
                             <div className="text-[10px] font-bold text-slate-400 uppercase tracking-tighter mt-1.5 flex items-center gap-2">
                                <span>{formatDate(inc.date)}</span>
                                <span className="w-1 h-1 bg-slate-300 rounded-full" />
                                <span className="text-emerald-500">Deposit Confirmed</span>
                             </div>
                          </div>
                       </div>

                       <div className="flex items-center gap-6">
                          <div className="text-right">
                             <div className="text-lg font-black text-emerald-600 tracking-tight">{formatCurrency(inc.amount)}</div>
                             {inc.description && <div className="text-[10px] italic text-slate-400 truncate max-w-[120px]">{inc.description}</div>}
                          </div>
                          <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-all translate-x-2 group-hover:translate-x-0">
                             <button onClick={() => startEdit(inc)} className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"><Edit2 size={16}/></button>
                             <button onClick={() => setDeleteTarget(inc.id!)} className="p-2 text-rose-500 hover:bg-rose-50 rounded-lg transition-colors"><Trash2 size={16}/></button>
                          </div>
                       </div>
                    </div>
                 ))
              )}
           </div>

           {/* Privacy & Sync Note */}
           <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100 flex items-start gap-3">
              <Info size={16} className="text-slate-400 mt-0.5" />
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-tighter leading-relaxed">
                 All income data is stored strictly on this device. Account balances and goal progress are maintained separately in Assets and do not auto-reconcile from ledger entries.
              </p>
           </div>
        </div>
      </div>
    </div>
  );
};
