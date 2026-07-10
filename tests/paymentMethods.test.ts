import { describe, expect, it } from 'vitest';
import {
  PAYMENT_METHOD_GRID_CLASS,
  PAYMENT_METHODS,
  normalizeEditablePaymentMethod,
} from '../utils/paymentMethods';

describe('paymentMethods', () => {
  it('includes Citi as a supported payment method', () => {
    expect(PAYMENT_METHODS.map(method => method.id)).toEqual([
      'Debit',
      'Chase',
      'Discover',
      'Amazon',
      'Citi',
    ]);
    expect(normalizeEditablePaymentMethod('Citi')).toBe('Citi');
  });

  it('uses a five-column grid so payment methods stay in one row', () => {
    expect(PAYMENT_METHOD_GRID_CLASS).toContain('grid-cols-5');
  });
});
