import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { getExpenseMonthRange, shiftMonthKey } from '../utils/expenseInsights';

const MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

const parseMonthKey = (monthKey: string) => {
  const [year, month] = monthKey.split('-').map(Number);
  return {
    year: Number.isFinite(year) ? year : new Date().getFullYear(),
    month: Number.isFinite(month) ? month : new Date().getMonth() + 1,
  };
};

const buildMonthKey = (year: number, month: number) => `${year}-${String(month).padStart(2, '0')}`;

interface MonthPickerProps {
  value: string;
  onChange: (monthKey: string) => void;
  ariaLabel: string;
  accentClassName?: string;
}

export const MonthPicker = ({
  value,
  onChange,
  ariaLabel,
  accentClassName = 'hover:text-blue-600',
}: MonthPickerProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement | null>(null);
  const monthRange = useMemo(() => getExpenseMonthRange(value), [value]);
  const selectedMonthParts = useMemo(() => parseMonthKey(value), [value]);
  const yearOptions = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const minYear = Math.min(currentYear - 40, selectedMonthParts.year - 10);
    const maxYear = Math.max(currentYear + 20, selectedMonthParts.year + 10);

    return Array.from({ length: maxYear - minYear + 1 }, (_, index) => maxYear - index);
  }, [selectedMonthParts.year]);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (!pickerRef.current?.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const changeMonth = (offset: number) => {
    onChange(shiftMonthKey(value, offset));
  };

  const selectMonth = (year: number, month: number) => {
    onChange(buildMonthKey(year, month));
    setIsOpen(false);
  };

  return (
    <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 p-1 rounded-xl w-full sm:w-auto">
      <button
        type="button"
        onClick={() => changeMonth(-1)}
        className={`p-2 rounded-lg text-slate-500 hover:bg-white ${accentClassName}`}
        title="Previous month"
        aria-label="Previous month"
      >
        <ChevronLeft size={16} />
      </button>

      <div className="relative min-w-[150px] text-center" ref={pickerRef}>
        <button
          type="button"
          onClick={() => setIsOpen(current => !current)}
          className="block w-full px-3 py-2 rounded-lg text-xs font-black uppercase text-slate-800 hover:bg-white focus:outline-none focus:ring-2 focus:ring-blue-200"
          aria-label={ariaLabel}
          aria-haspopup="dialog"
          aria-expanded={isOpen}
        >
          {monthRange.label}
        </button>

        {isOpen && (
          <div className="absolute right-1/2 top-full z-30 mt-3 w-[280px] translate-x-1/2 rounded-xl border border-slate-200 bg-white p-3 text-left shadow-xl shadow-slate-200/70">
            <div className="grid grid-cols-[1fr_auto] items-center gap-3 border-b border-slate-100 pb-3">
              <div>
                <div className="text-[10px] font-black uppercase tracking-widest text-slate-400">Choose month</div>
                <div className="text-sm font-black text-slate-800">{monthRange.label}</div>
              </div>
              <select
                value={selectedMonthParts.year}
                onChange={event => onChange(buildMonthKey(Number(event.target.value), selectedMonthParts.month))}
                className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-2 text-sm font-bold text-slate-700 outline-none focus:border-blue-300 focus:ring-2 focus:ring-blue-100"
                aria-label={`${ariaLabel} year`}
              >
                {yearOptions.map(year => (
                  <option key={year} value={year}>{year}</option>
                ))}
              </select>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2">
              {MONTHS.map((label, index) => {
                const month = index + 1;
                const isSelected = month === selectedMonthParts.month;

                return (
                  <button
                    key={label}
                    type="button"
                    onClick={() => selectMonth(selectedMonthParts.year, month)}
                    className={`h-10 rounded-lg text-xs font-black uppercase transition-colors ${
                      isSelected
                        ? 'bg-blue-600 text-white shadow-sm shadow-blue-200'
                        : 'bg-slate-50 text-slate-600 hover:bg-blue-50 hover:text-blue-700'
                    }`}
                    aria-pressed={isSelected}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={() => changeMonth(1)}
        className={`p-2 rounded-lg text-slate-500 hover:bg-white ${accentClassName}`}
        title="Next month"
        aria-label="Next month"
      >
        <ChevronRight size={16} />
      </button>
    </div>
  );
};
