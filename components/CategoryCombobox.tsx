import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Plus, X } from 'lucide-react';
import { Category } from '../types';
import { filterCategories, hasExactCategoryName } from '../utils/categorySearch';

interface CategoryComboboxAccent {
  ring: string;
  active: string;
  action: string;
}

const DEFAULT_ACCENT: CategoryComboboxAccent = {
  ring: 'focus:ring-blue-500',
  active: 'bg-blue-50 text-blue-700',
  action: 'text-blue-600',
};

interface CategoryComboboxProps {
  categories: Category[] | undefined;
  value: number;
  onChange: (categoryId: number) => void;
  onCreateCategory?: (name: string) => Promise<number>;
  placeholder?: string;
  ariaLabel?: string;
  accent?: CategoryComboboxAccent;
}

export const CategoryCombobox = ({
  categories,
  value,
  onChange,
  onCreateCategory,
  placeholder = 'Select Category',
  ariaLabel = 'Category',
  accent = DEFAULT_ACCENT,
}: CategoryComboboxProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [isCreating, setIsCreating] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const activeOptionRef = useRef<HTMLButtonElement | null>(null);

  const selectedCategory = useMemo(() => {
    return categories?.find(category => category.id === value);
  }, [categories, value]);

  // A category deleted elsewhere must not linger as a dangling id on submit.
  useEffect(() => {
    if (value !== 0 && categories && !selectedCategory) {
      onChange(0);
    }
  }, [value, categories, selectedCategory, onChange]);

  const matches = useMemo(() => filterCategories(categories ?? [], query), [categories, query]);
  const trimmedQuery = query.trim();
  const showCreateRow = !!onCreateCategory
    && trimmedQuery !== ''
    && !hasExactCategoryName(categories ?? [], trimmedQuery);
  const rowCount = matches.length + (showCreateRow ? 1 : 0);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    activeOptionRef.current?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setIsOpen(false);
        setQuery('');
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [isOpen]);

  const openDropdown = () => {
    if (isOpen) return;
    setQuery('');
    setActiveIndex(0);
    setIsOpen(true);
  };

  const closeDropdown = () => {
    setIsOpen(false);
    setQuery('');
  };

  const selectCategory = (categoryId: number) => {
    onChange(categoryId);
    closeDropdown();
  };

  const createFromQuery = async () => {
    if (!onCreateCategory || isCreating) return;
    setIsCreating(true);
    try {
      const newId = await onCreateCategory(trimmedQuery);
      onChange(newId);
      closeDropdown();
    } finally {
      setIsCreating(false);
    }
  };

  const commitActiveRow = () => {
    if (activeIndex < matches.length) {
      const match = matches[activeIndex];
      if (match?.category.id !== undefined) {
        selectCategory(match.category.id);
      }
      return;
    }
    if (showCreateRow) {
      void createFromQuery();
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!isOpen) {
        openDropdown();
        return;
      }
      setActiveIndex(current => {
        const delta = event.key === 'ArrowDown' ? 1 : -1;
        return Math.min(Math.max(current + delta, 0), Math.max(rowCount - 1, 0));
      });
      return;
    }

    if (event.key === 'Enter') {
      if (isOpen) {
        // Must not bubble into the surrounding form's onSubmit.
        event.preventDefault();
        commitActiveRow();
      }
      return;
    }

    if (event.key === 'Escape') {
      if (isOpen) {
        event.stopPropagation();
        closeDropdown();
      }
      return;
    }

    if (event.key === 'Tab' && isOpen) {
      closeDropdown();
    }
  };

  const renderOptionName = (name: string, matchStart: number, matchLength: number) => {
    if (matchLength <= 0) return name;
    return (
      <>
        {name.slice(0, matchStart)}
        <span className="underline decoration-2 decoration-blue-400">
          {name.slice(matchStart, matchStart + matchLength)}
        </span>
        {name.slice(matchStart + matchLength)}
      </>
    );
  };

  return (
    <div className="relative" ref={rootRef}>
      <input
        ref={inputRef}
        role="combobox"
        aria-expanded={isOpen}
        aria-autocomplete="list"
        aria-label={ariaLabel}
        placeholder={selectedCategory?.name ?? placeholder}
        className={`w-full bg-slate-50 border border-slate-200 rounded-xl p-3 pr-9 text-sm font-bold focus:ring-2 ${accent.ring} outline-none transition-all placeholder:text-slate-400 ${!isOpen && selectedCategory ? 'placeholder:text-slate-800' : ''}`}
        value={isOpen ? query : selectedCategory?.name ?? ''}
        onChange={event => {
          setQuery(event.target.value);
          if (!isOpen) setIsOpen(true);
        }}
        onFocus={openDropdown}
        onClick={openDropdown}
        onKeyDown={handleKeyDown}
      />

      {!isOpen && selectedCategory ? (
        <button
          type="button"
          onClick={() => {
            onChange(0);
            inputRef.current?.focus();
          }}
          className="absolute right-3 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-600"
          aria-label="Clear category"
        >
          <X size={14} />
        </button>
      ) : (
        <ChevronDown
          size={16}
          className={`absolute right-3 top-1/2 -translate-y-1/2 text-slate-300 pointer-events-none transition-transform ${isOpen ? 'rotate-180' : ''}`}
        />
      )}

      {isOpen && (
        <div
          role="listbox"
          aria-label={`${ariaLabel} options`}
          className="absolute left-0 right-0 top-full z-30 mt-2 max-h-64 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-xl shadow-slate-200/70"
        >
          {matches.length === 0 && !showCreateRow && (
            <div className="px-3 py-2 text-xs font-bold text-slate-400">
              No categories match "{trimmedQuery}"
            </div>
          )}

          {matches.map((match, index) => (
            <button
              key={match.category.id}
              ref={index === activeIndex ? activeOptionRef : undefined}
              type="button"
              role="option"
              aria-selected={match.category.id === value}
              onClick={() => match.category.id !== undefined && selectCategory(match.category.id)}
              onPointerMove={() => setActiveIndex(index)}
              className={`w-full rounded-lg px-3 py-2 text-left text-sm font-bold transition-colors ${
                index === activeIndex ? accent.active : 'text-slate-700'
              }`}
            >
              {renderOptionName(match.category.name, match.matchStart, match.matchLength)}
            </button>
          ))}

          {showCreateRow && (
            <button
              ref={matches.length === activeIndex ? activeOptionRef : undefined}
              type="button"
              role="option"
              aria-selected={false}
              disabled={isCreating}
              onClick={() => void createFromQuery()}
              onPointerMove={() => setActiveIndex(matches.length)}
              className={`w-full rounded-lg px-3 py-2 text-left text-sm font-bold transition-colors flex items-center gap-2 ${accent.action} ${
                matches.length === activeIndex ? accent.active : ''
              } disabled:opacity-50`}
            >
              <Plus size={14} className="shrink-0" />
              <span className="truncate">Add "{trimmedQuery}" as new category</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
