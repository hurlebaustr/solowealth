import { describe, expect, it } from 'vitest';
import { parseNonNegativeAmount, parsePositiveAmount } from '../utils/validation';

describe('amount validation', () => {
  it('preserves decimal cent values', () => {
    expect(parsePositiveAmount('46.14')).toBe(46.14);
    expect(parsePositiveAmount('0.01')).toBe(0.01);
    expect(parseNonNegativeAmount('12.')).toBe(12);
  });

  it('rejects malformed numeric text instead of normalizing it', () => {
    expect(parsePositiveAmount('.')).toBeNull();
    expect(parsePositiveAmount('1e3')).toBeNull();
    expect(parsePositiveAmount('12.34.56')).toBeNull();
  });
});
