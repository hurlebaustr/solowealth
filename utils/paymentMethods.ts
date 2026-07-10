export const PAYMENT_METHODS = [
  { id: 'Debit', color: 'text-blue-600', bg: 'bg-blue-50' },
  { id: 'Chase', color: 'text-sky-700', bg: 'bg-sky-50' },
  { id: 'Discover', color: 'text-amber-600', bg: 'bg-amber-50' },
  { id: 'Amazon', color: 'text-orange-600', bg: 'bg-orange-50' },
  { id: 'Citi', color: 'text-indigo-600', bg: 'bg-indigo-50' },
];

export const PAYMENT_METHOD_GRID_CLASS = 'grid grid-cols-5 gap-1.5';

const SUPPORTED_PAYMENT_METHODS = new Set(PAYMENT_METHODS.map(method => method.id));

export const normalizeEditablePaymentMethod = (paymentMethod?: string) => {
  if (paymentMethod === 'Visa') return 'Chase';
  if (paymentMethod && SUPPORTED_PAYMENT_METHODS.has(paymentMethod)) return paymentMethod;
  return 'Debit';
};
