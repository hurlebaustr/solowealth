import { Category } from '../types';

export interface CategoryMatch {
  category: Category;
  matchStart: number;
  matchLength: number;
}

// Accent-insensitive comparisons so typing "cafe" matches "Café".
const foldForSearch = (value: string) => {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
};

export const filterCategories = (categories: Category[], query: string): CategoryMatch[] => {
  const trimmedQuery = query.trim();

  if (!trimmedQuery) {
    return [...categories]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(category => ({ category, matchStart: 0, matchLength: 0 }));
  }

  const foldedQuery = foldForSearch(trimmedQuery);

  return categories
    .flatMap(category => {
      const matchStart = foldForSearch(category.name).indexOf(foldedQuery);
      if (matchStart === -1) return [];
      return [{ category, matchStart, matchLength: trimmedQuery.length }];
    })
    .sort((a, b) => {
      if (a.matchStart !== b.matchStart) return a.matchStart - b.matchStart;
      return a.category.name.localeCompare(b.category.name);
    });
};

export const hasExactCategoryName = (categories: Category[], query: string): boolean => {
  const foldedQuery = foldForSearch(query.trim());
  if (!foldedQuery) return false;
  return categories.some(category => foldForSearch(category.name) === foldedQuery);
};
