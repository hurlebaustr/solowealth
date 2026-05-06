import React from 'react';

interface DecimalInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'inputMode' | 'value' | 'onChange'> {
  value: string;
  onChangeValue: (value: string) => void;
  maxDecimalPlaces?: number;
}

const sanitizeDecimalInput = (rawValue: string, maxDecimalPlaces?: number) => {
  let nextValue = '';
  let hasDecimal = false;

  for (const char of rawValue.replace(/,/g, '')) {
    if (/\d/.test(char)) {
      nextValue += char;
      continue;
    }

    if (char === '.' && !hasDecimal) {
      nextValue += char;
      hasDecimal = true;
    }
  }

  if (maxDecimalPlaces !== undefined && nextValue.includes('.')) {
    const [whole, decimal = ''] = nextValue.split('.');
    return `${whole}.${decimal.slice(0, maxDecimalPlaces)}`;
  }

  return nextValue;
};

export const DecimalInput: React.FC<DecimalInputProps> = ({
  value,
  onChangeValue,
  maxDecimalPlaces,
  autoComplete = 'off',
  ...props
}) => (
  <input
    {...props}
    type="text"
    inputMode="decimal"
    autoComplete={autoComplete}
    value={value}
    onChange={event => onChangeValue(sanitizeDecimalInput(event.target.value, maxDecimalPlaces))}
  />
);
