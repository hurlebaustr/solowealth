
import React, { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/index';
import { formatCurrency, formatDate } from '../utils/formatters';
import { Target, Plus, TrendingUp, Calendar, Trash2, Edit2, X, PiggyBank, Trophy, Info, ExternalLink } from 'lucide-react';
import { Link } from 'react-router-dom';
import { getInformationalGoalSummary, getTotalLiquidFunds } from '../utils/goals';
import { getBrokerageAccountCashTotal } from '../utils/brokerageAccounts';
import { parsePositiveAmount } from '../utils/validation';
import { DecimalInput } from '../components/DecimalInput';

export const Goals = () => {
  const [isAdding, setIsAdding] = useState(false);
  const [editingGoal, setEditingGoal] = useState<number | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    name: '',
    targetAmount: '',
    deadline: '',
    color: 'bg-blue-500'
  });

  const goals = useLiveQuery(() => db.savingsGoals.toArray());
  const settings = useLiveQuery(() => db.settings.orderBy('id').first());
  const brokerageAccounts = useLiveQuery(() => db.brokerageAccounts.toArray());

  // Calculate total liquid funds from Assets/Settings
  const totalLiquid = getTotalLiquidFunds(settings, getBrokerageAccountCashTotal(brokerageAccounts));

  const colors = [
    { name: 'Blue', class: 'bg-blue-500' },
    { name: 'Green', class: 'bg-emerald-500' },
    { name: 'Purple', class: 'bg-purple-500' },
    { name: 'Rose', class: 'bg-rose-500' },
    { name: 'Orange', class: 'bg-orange-500' },
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedTargetAmount = parsePositiveAmount(formData.targetAmount);

    if (!formData.name.trim()) {
      setFormError('Enter a goal name before saving.');
      return;
    }
    if (parsedTargetAmount === null) {
      setFormError('Target amount must be a valid number greater than zero.');
      return;
    }

    const payload = {
      name: formData.name.trim(),
      targetAmount: parsedTargetAmount,
      deadline: formData.deadline || undefined,
      color: formData.color
    };

    if (editingGoal) {
      await db.savingsGoals.update(editingGoal, payload);
    } else {
      await db.savingsGoals.add(payload);
    }
    closeForm();
  };

  const closeForm = () => {
    setIsAdding(false);
    setEditingGoal(null);
    setFormError(null);
    setFormData({
      name: '',
      targetAmount: '',
      deadline: '',
      color: 'bg-blue-500'
    });
  };

  const startEdit = (goal: any) => {
    setFormError(null);
    setFormData({
      name: goal.name,
      targetAmount: goal.targetAmount.toString(),
      deadline: goal.deadline || '',
      color: goal.color || 'bg-blue-500'
    });
    setEditingGoal(goal.id);
    setIsAdding(true);
  };

  return (
    <>
      <div className="space-y-6">

        {/* Header */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center bg-white p-6 rounded-xl shadow-sm border border-slate-100 gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-800 flex items-center gap-2">
              <Target className="text-blue-600" /> Savings Goals
            </h2>
            <p className="text-slate-500 text-sm mt-1">Informational progress against your shared liquid funds, which are maintained manually in Assets.</p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-4 w-full md:w-auto">
            <div className="bg-slate-50 px-4 py-2 rounded-lg border border-slate-200 flex flex-col justify-center">
               <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                 Total Liquid Savings
                 {/* Fix: Moved title from Info icon to a wrapping span to avoid TS error as lucide icons don't support title prop directly */}
                 <span title="Sum of Cash, Checking, Emergency Fund, and brokerage account cash balances" className="inline-flex"><Info size={10} /></span>
               </div>
               <div className="text-lg font-bold text-slate-900 leading-tight">
                 {formatCurrency(totalLiquid)}
               </div>
            </div>
            <button
              onClick={() => {
                setFormError(null);
                setIsAdding(true);
              }}
              className="bg-blue-600 text-white px-5 py-2.5 rounded-lg hover:bg-blue-700 flex items-center justify-center gap-2 shadow-md font-bold transition-all"
            >
              <Plus size={18} /> New Goal
            </button>
          </div>
        </div>

        {/* Goal Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {goals?.length === 0 && (
             <div className="col-span-full py-16 text-center bg-white rounded-xl border border-dashed border-slate-200">
               <div className="mx-auto bg-blue-50 w-20 h-20 rounded-full flex items-center justify-center mb-4">
                  <Target size={40} className="text-blue-400" />
               </div>
               <h3 className="text-xl font-bold text-slate-800">No Goals Tracked</h3>
               <p className="text-slate-500 max-w-sm mx-auto mt-2 mb-6">Create a goal to see how your current savings stack up against your milestones.</p>
               <button
                  onClick={() => {
                    setFormError(null);
                    setIsAdding(true);
                  }}
                  className="bg-blue-100 text-blue-700 px-6 py-2 rounded-lg font-bold hover:bg-blue-200 transition"
               >
                 Create Your First Goal
               </button>
             </div>
          )}

          {goals?.map(goal => {
            const summary = getInformationalGoalSummary(goal, totalLiquid);

            return (
              <div key={goal.id} className="bg-white rounded-xl shadow-sm border border-slate-100 overflow-hidden flex flex-col group hover:border-blue-200 transition-colors">
                 <div className="p-6 flex-1">
                   <div className="flex justify-between items-start mb-4">
                      <div className={`p-3 rounded-xl ${goal.color ? goal.color.replace('bg-', 'bg-opacity-10 text-') : 'bg-blue-50 text-blue-600'}`}>
                         {summary.isCompleted ? <Trophy size={28} className={goal.color?.replace('bg-', 'text-')} /> : <PiggyBank size={28} className={goal.color?.replace('bg-', 'text-')} />}
                      </div>
                      <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                         <button onClick={() => startEdit(goal)} className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg" title="Edit Goal"><Edit2 size={16}/></button>
                         <button onClick={() => db.savingsGoals.delete(goal.id!)} className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg" title="Delete Goal"><Trash2 size={16}/></button>
                      </div>
                   </div>

                   <h3 className="font-extrabold text-xl text-slate-800 mb-1">{goal.name}</h3>
                   <div className="flex items-baseline gap-2 mb-5">
                      <span className="text-3xl font-black text-slate-900">{formatCurrency(summary.currentAmount)}</span>
                      <span className="text-sm font-bold text-slate-400">/ {formatCurrency(goal.targetAmount)}</span>
                   </div>

                   {/* Progress Bar */}
                   <div className="w-full bg-slate-100 rounded-full h-4 mb-4 overflow-hidden ring-1 ring-slate-200">
                      <div
                        className={`h-full rounded-full transition-all duration-700 ease-out ${summary.isCompleted ? 'bg-green-500' : (goal.color || 'bg-blue-600')}`}
                        style={{ width: `${summary.progress}%` }}
                      />
                   </div>

                   {/* Details */}
                   <div className="space-y-3 pt-2">
                      <div className="flex justify-between items-center">
                         <span className="text-sm font-bold text-slate-500 uppercase tracking-tighter">Progress</span>
                         <span className={`text-sm font-black ${summary.isCompleted ? 'text-green-600' : 'text-slate-700'}`}>
                           {summary.isCompleted ? 'GOAL ACHIEVED!' : `${summary.progress.toFixed(1)}%`}
                         </span>
                      </div>

                      {goal.deadline && (
                        <div className="flex justify-between items-center text-sm">
                          <span className="text-slate-500 flex items-center gap-1.5 font-medium"><Calendar size={14}/> Target Date</span>
                          <span className="text-slate-800 font-bold">{formatDate(goal.deadline)}</span>
                        </div>
                      )}

                      {!summary.isCompleted && summary.monthlyRecommendation > 0 && (
                        <div className="mt-4 bg-slate-50 p-3 rounded-xl border border-slate-100">
                          <div className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Recommended Monthly Savings</div>
                          <div className="text-sm font-black text-slate-800">{formatCurrency(summary.monthlyRecommendation)}</div>
                        </div>
                      )}
                   </div>
                 </div>

                 {/* Footer Info */}
                 <div className="bg-slate-50/50 p-4 border-t border-slate-100 text-center">
                    <div className="space-y-2">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        Informational only. The same liquid pool is compared against every goal and is not reserved.
                      </div>
                      <Link to="/assets" className="text-xs font-bold text-blue-600 hover:text-blue-800 flex items-center justify-center gap-1.5">
                         Update balances in Assets <ExternalLink size={12} />
                      </Link>
                    </div>
                 </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Add/Edit Modal - Simplified */}
      {isAdding && (
        <div className="fixed inset-0 bg-black/60 z-[100] flex items-center justify-center p-4 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="px-6 py-5 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
              <h3 className="font-black text-lg text-slate-800 tracking-tight">{editingGoal ? 'Edit Savings Goal' : 'New Savings Goal'}</h3>
              <button onClick={closeForm} className="p-2 text-slate-400 hover:text-slate-600 transition-colors"><X size={24}/></button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-5">
              {formError && (
                <div className="px-4 py-3 rounded-xl border border-rose-200 bg-rose-50 text-sm font-medium text-rose-700">
                  {formError}
                </div>
              )}
              <div>
                <label className="block text-xs font-black text-slate-500 uppercase tracking-widest mb-2">Goal Name</label>
                <input
                  required
                  autoFocus
                  placeholder="e.g. New Electric Car"
                  className="w-full bg-slate-50 text-slate-900 border border-slate-200 rounded-xl p-3.5 focus:ring-2 focus:ring-blue-500 focus:bg-white outline-none font-medium transition-all"
                  value={formData.name}
                  onChange={e => setFormData({...formData, name: e.target.value})}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <label className="block text-xs font-black text-slate-500 uppercase tracking-widest mb-2">Target Amount ($)</label>
                  <DecimalInput
                    required
                    placeholder="0.00"
                    maxDecimalPlaces={2}
                    className="w-full bg-slate-50 text-slate-900 border border-slate-200 rounded-xl p-3.5 focus:ring-2 focus:ring-blue-500 focus:bg-white outline-none font-bold transition-all"
                    value={formData.targetAmount}
                    onChangeValue={targetAmount => setFormData({...formData, targetAmount})}
                  />
                </div>
                <div>
                  <label className="block text-xs font-black text-slate-500 uppercase tracking-widest mb-2">Target Date (Optional)</label>
                  <input
                    type="date"
                    className="w-full bg-slate-50 text-slate-900 border border-slate-200 rounded-xl p-3.5 focus:ring-2 focus:ring-blue-500 focus:bg-white outline-none font-medium transition-all"
                    value={formData.deadline}
                    onChange={e => setFormData({...formData, deadline: e.target.value})}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-black text-slate-500 uppercase tracking-widest mb-3">Theme Color</label>
                <div className="flex justify-between gap-2 p-3 bg-slate-50 rounded-xl border border-slate-200">
                  {colors.map(c => (
                    <button
                      key={c.name}
                      type="button"
                      onClick={() => setFormData({...formData, color: c.class})}
                      className={`w-10 h-10 rounded-full ${c.class} transition-all ${formData.color === c.class ? 'ring-4 ring-white shadow-md scale-110' : 'opacity-40 hover:opacity-100 hover:scale-105'}`}
                      title={c.name}
                    />
                  ))}
                </div>
              </div>

              <div className="pt-4">
                <button type="submit" className="w-full bg-slate-900 text-white py-4 rounded-xl font-black text-base hover:bg-slate-800 transition-all shadow-lg active:scale-[0.98]">
                  {editingGoal ? 'Update Goal' : 'Launch Savings Goal'}
                </button>
                <p className="mt-4 text-[10px] text-center text-slate-400 font-bold uppercase tracking-wider">
                  Progress is automatically linked to your total liquid assets
                </p>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
