import { describe, expect, it } from 'vitest';
import { Category } from '../types';
import { filterCategories, hasExactCategoryName } from '../utils/categorySearch';

const category = (id: number, name: string): Category => ({ id, name, type: 'expense', isSystem: true });

const categories: Category[] = [
  category(1, 'Groceries'),
  category(2, 'Gas'),
  category(3, 'Rent/Mortgage'),
  category(4, 'Café'),
  category(5, 'Dining Out'),
];

describe('filterCategories', () => {
  it('returns all categories alphabetically with no highlight for an empty query', () => {
    const matches = filterCategories(categories, '');

    expect(matches.map(m => m.category.name)).toEqual(['Café', 'Dining Out', 'Gas', 'Groceries', 'Rent/Mortgage']);
    expect(matches.every(m => m.matchLength === 0)).toBe(true);
  });

  it('treats a whitespace-only query the same as an empty query', () => {
    expect(filterCategories(categories, '   ')).toEqual(filterCategories(categories, ''));
  });

  it('matches case-insensitive substrings with highlight positions', () => {
    const matches = filterCategories(categories, 'gro');

    expect(matches).toHaveLength(1);
    expect(matches[0].category.name).toBe('Groceries');
    expect(matches[0].matchStart).toBe(0);
    expect(matches[0].matchLength).toBe(3);
  });

  it('finds mid-string matches with the correct start index', () => {
    const matches = filterCategories(categories, 'mort');

    expect(matches).toHaveLength(1);
    expect(matches[0].category.name).toBe('Rent/Mortgage');
    expect(matches[0].matchStart).toBe(5);
  });

  it('matches accented names from unaccented queries', () => {
    const matches = filterCategories(categories, 'cafe');

    expect(matches).toHaveLength(1);
    expect(matches[0].category.name).toBe('Café');
  });

  it('ranks prefix matches before mid-string matches, ties alphabetical', () => {
    const matches = filterCategories(categories, 'g');

    expect(matches.map(m => m.category.name)).toEqual(['Gas', 'Groceries', 'Dining Out', 'Rent/Mortgage']);
  });

  it('returns an empty array when nothing matches', () => {
    expect(filterCategories(categories, 'zzz')).toEqual([]);
  });
});

describe('hasExactCategoryName', () => {
  it('is true for exact names regardless of case, whitespace, and accents', () => {
    expect(hasExactCategoryName(categories, 'groceries')).toBe(true);
    expect(hasExactCategoryName(categories, '  Gas  ')).toBe(true);
    expect(hasExactCategoryName(categories, 'cafe')).toBe(true);
  });

  it('is false for partial names and empty queries', () => {
    expect(hasExactCategoryName(categories, 'Grocer')).toBe(false);
    expect(hasExactCategoryName(categories, '')).toBe(false);
    expect(hasExactCategoryName(categories, '   ')).toBe(false);
  });
});
