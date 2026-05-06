
import { format } from 'date-fns';

export const formatCurrency = (amount: number): string => {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  }).format(amount);
};

export const formatDate = (dateString: string): string => {
  if (!dateString) return '';
  try {
    const [year, month, day] = dateString.split('-').map(Number);
    if (!year || !month || !day) return dateString;
    const date = new Date(year, month - 1, day);
    if (isNaN(date.getTime())) return dateString;
    return format(date, 'MMM dd, yyyy');
  } catch (e) {
    return dateString;
  }
};

export const formatMonth = (dateString: string): string => {
  // expects YYYY-MM
  if (!dateString) return '';
  try {
     const [year, month] = dateString.split('-').map(Number);
     if (!year || !month) return dateString;
     const date = new Date(year, month - 1, 1);
     if (isNaN(date.getTime())) return dateString;
     return format(date, 'MMMM yyyy');
  } catch (e) {
    return dateString;
  }
};

export const getCurrentMonthKey = (): string => {
  return format(new Date(), 'yyyy-MM');
};

export const getTodayDateKey = (): string => {
  return format(new Date(), 'yyyy-MM-dd');
};
