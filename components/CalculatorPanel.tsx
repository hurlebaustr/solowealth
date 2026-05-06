import React, { useMemo, useState } from 'react';
import { Delete, X } from 'lucide-react';

interface CalculatorPanelProps {
  initialValue?: string;
  dragHandleProps?: React.HTMLAttributes<HTMLDivElement>;
  onClose: () => void;
  onUseAmount: (amount: string) => void;
}

const OPERATORS: Record<string, { precedence: number; apply: (a: number, b: number) => number }> = {
  '+': { precedence: 1, apply: (a, b) => a + b },
  '-': { precedence: 1, apply: (a, b) => a - b },
  'x': { precedence: 2, apply: (a, b) => a * b },
  '÷': { precedence: 2, apply: (a, b) => a / b },
};

const formatCalculatorAmount = (value: number) => {
  if (!Number.isFinite(value)) return '';
  return Number.isInteger(value) ? value.toString() : value.toFixed(2).replace(/\.?0+$/, '');
};

const tokenizeExpression = (expression: string) => {
  const tokens: Array<number | string> = [];
  let current = '';

  for (const char of expression.replace(/\s/g, '')) {
    if (/\d|\./.test(char)) {
      current += char;
      continue;
    }

    if (OPERATORS[char]) {
      if (!current) return null;
      tokens.push(Number(current), char);
      current = '';
    }
  }

  if (current) tokens.push(Number(current));
  if (tokens.some(token => typeof token === 'number' && !Number.isFinite(token))) return null;
  return tokens.length ? tokens : null;
};

const evaluateExpression = (expression: string) => {
  const tokens = tokenizeExpression(expression);
  if (!tokens || typeof tokens[tokens.length - 1] !== 'number') return null;

  const values: number[] = [];
  const operators: string[] = [];

  const applyTopOperator = () => {
    const operator = operators.pop();
    const b = values.pop();
    const a = values.pop();
    if (!operator || a === undefined || b === undefined || (operator === '÷' && b === 0)) return false;
    values.push(OPERATORS[operator].apply(a, b));
    return true;
  };

  for (const token of tokens) {
    if (typeof token === 'number') {
      values.push(token);
      continue;
    }

    while (
      operators.length &&
      OPERATORS[operators[operators.length - 1]].precedence >= OPERATORS[token].precedence
    ) {
      if (!applyTopOperator()) return null;
    }
    operators.push(token);
  }

  while (operators.length) {
    if (!applyTopOperator()) return null;
  }

  return values.length === 1 ? values[0] : null;
};

export const CalculatorPanel: React.FC<CalculatorPanelProps> = ({
  initialValue = '',
  dragHandleProps,
  onClose,
  onUseAmount,
}) => {
  const [expression, setExpression] = useState(initialValue && Number(initialValue) > 0 ? initialValue : '');

  const result = useMemo(() => evaluateExpression(expression), [expression]);
  const displayResult = result === null ? '0.00' : formatCalculatorAmount(result);

  const appendDigit = (value: string) => {
    setExpression(current => {
      const parts = current.split(/[+\-x÷]/);
      const activeNumber = parts[parts.length - 1] || '';
      if (value === '.' && activeNumber.includes('.')) return current;
      if (activeNumber === '0' && value !== '.') return current.slice(0, -1) + value;
      return current + value;
    });
  };

  const appendOperator = (operator: string) => {
    setExpression(current => {
      if (!current) return '';
      if (/[+\-x÷]$/.test(current)) return current.slice(0, -1) + operator;
      return `${current} ${operator} `;
    });
  };

  const applyResult = () => {
    if (result === null) return;
    setExpression(formatCalculatorAmount(result));
  };

  const useAmount = () => {
    if (result === null || result <= 0) return;
    onUseAmount(result.toFixed(2));
    onClose();
  };

  const keyClass = 'h-10 rounded-lg border border-slate-200 bg-white text-sm font-black text-slate-800 shadow-sm transition-all hover:border-blue-200 hover:bg-blue-50 active:scale-[0.98]';
  const operatorClass = 'h-10 rounded-lg border border-blue-100 bg-blue-50 text-sm font-black text-blue-600 transition-all hover:bg-blue-100 active:scale-[0.98]';

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
      <div
        {...dragHandleProps}
        className={`flex touch-none items-center justify-between pb-2 ${dragHandleProps?.className || ''}`}
      >
        <div className="text-[10px] font-black uppercase tracking-widest text-slate-700">Calculator</div>
        <button
          type="button"
          onPointerDown={event => event.stopPropagation()}
          onClick={onClose}
          className="rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
          aria-label="Close calculator"
        >
          <X size={14} />
        </button>
      </div>

      <div className="mb-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
        <div className="min-h-5 truncate text-[10px] font-bold text-slate-500">
          {expression || '0'}
        </div>
        <div className="mt-1 text-right text-xl font-black text-slate-900">
          {displayResult}
        </div>
      </div>

      <div className="grid grid-cols-5 gap-2">
        {['7', '8', '9'].map(value => (
          <button key={value} type="button" onClick={() => appendDigit(value)} className={keyClass}>{value}</button>
        ))}
        <button type="button" onClick={() => appendOperator('÷')} className={operatorClass}>÷</button>
        <button type="button" onClick={() => setExpression('')} className={operatorClass}>C</button>

        {['4', '5', '6'].map(value => (
          <button key={value} type="button" onClick={() => appendDigit(value)} className={keyClass}>{value}</button>
        ))}
        <button type="button" onClick={() => appendOperator('x')} className={operatorClass}>x</button>
        <button type="button" onClick={() => setExpression(current => current.trimEnd().slice(0, -1).trimEnd())} className={operatorClass} aria-label="Backspace">
          <Delete size={16} className="mx-auto" />
        </button>

        {['1', '2', '3'].map(value => (
          <button key={value} type="button" onClick={() => appendDigit(value)} className={keyClass}>{value}</button>
        ))}
        <button type="button" onClick={() => appendOperator('-')} className={operatorClass}>-</button>
        <button type="button" onClick={applyResult} className="row-span-2 rounded-lg bg-blue-600 text-sm font-black text-white shadow-sm shadow-blue-200 transition-all hover:bg-blue-700 active:scale-[0.98]">
          =
        </button>

        <button type="button" onClick={() => appendDigit('0')} className={`${keyClass} col-span-2`}>0</button>
        <button type="button" onClick={() => appendDigit('.')} className={keyClass}>.</button>
        <button type="button" onClick={() => appendOperator('+')} className={operatorClass}>+</button>
      </div>

      <button
        type="button"
        onClick={useAmount}
        disabled={result === null || result <= 0}
        className="mt-3 w-full rounded-lg bg-blue-600 py-2.5 text-xs font-black text-white shadow-sm shadow-blue-200 transition-all hover:bg-blue-700 active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none"
      >
        Use amount
      </button>
    </div>
  );
};
