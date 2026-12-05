'use client';

import React, { useState, useRef, useEffect, useMemo } from 'react';
import { ChevronDown, Search, X, Check, Lock, Loader2 } from 'lucide-react';

export interface SearchableSelectOption {
  value: string;
  label: string;
  sublabel?: string;
}

export interface SearchableSelectProps {
  options: SearchableSelectOption[];
  value: string;
  onChange: (value: string, option?: SearchableSelectOption) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: string;
  disabled?: boolean;
  lockedHint?: string;
  loading?: boolean;
  clearable?: boolean;
  className?: string;
  id?: string;
}

function normalizeSearchText(str: string): string {
  return (str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function SearchableSelect({
  options,
  value,
  onChange,
  placeholder = 'Seleccionar...',
  searchPlaceholder = 'Buscar...',
  emptyMessage = 'Sin coincidencias',
  disabled = false,
  lockedHint,
  loading = false,
  clearable = true,
  className = '',
  id,
}: SearchableSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) || null,
    [options, value],
  );

  const filteredOptions = useMemo(() => {
    const q = normalizeSearchText(query);
    if (!q) return options;
    return options.filter((opt) => {
      const labelMatch = normalizeSearchText(opt.label).includes(q);
      const subMatch = opt.sublabel ? normalizeSearchText(opt.sublabel).includes(q) : false;
      const valMatch = normalizeSearchText(opt.value).includes(q);
      return labelMatch || subMatch || valMatch;
    });
  }, [options, query]);

  // Close when disabled becomes true
  useEffect(() => {
    if (disabled && isOpen) {
      setIsOpen(false);
      setQuery('');
    }
  }, [disabled, isOpen]);

  // Click outside to close
  useEffect(() => {
    if (!isOpen) return;
    const handleMouseDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', handleMouseDown);
    return () => document.removeEventListener('mousedown', handleMouseDown);
  }, [isOpen]);

  // Auto-focus search input when opened
  useEffect(() => {
    if (isOpen) {
      setHighlightedIndex(0);
      requestAnimationFrame(() => {
        searchInputRef.current?.focus();
      });
    }
  }, [isOpen]);

  // Reset highlighted index when filter changes
  useEffect(() => {
    setHighlightedIndex(0);
  }, [query]);

  // Keep highlighted option visible in scroll container
  useEffect(() => {
    if (!isOpen || !listRef.current) return;
    const item = listRef.current.children[highlightedIndex] as HTMLElement | undefined;
    if (item && typeof item.scrollIntoView === 'function') {
      item.scrollIntoView({ block: 'nearest' });
    }
  }, [highlightedIndex, isOpen]);

  const handleSelect = (opt: SearchableSelectOption) => {
    onChange(opt.value, opt);
    setIsOpen(false);
    setQuery('');
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (disabled) return;
    onChange('', undefined);
    setQuery('');
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;
    if (!isOpen) {
      if (e.key === 'Enter' || e.key === 'ArrowDown' || e.key === ' ') {
        e.preventDefault();
        setIsOpen(true);
      }
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      setIsOpen(false);
      setQuery('');
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        filteredOptions.length > 0 ? (prev + 1) % filteredOptions.length : 0,
      );
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        filteredOptions.length > 0
          ? (prev - 1 + filteredOptions.length) % filteredOptions.length
          : 0,
      );
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = filteredOptions[highlightedIndex];
      if (target) {
        handleSelect(target);
      }
    }
  };

  return (
    <div ref={containerRef} className={`relative w-full ${className}`}>
      <button
        id={id}
        type="button"
        disabled={disabled}
        onClick={() => !disabled && setIsOpen((prev) => !prev)}
        onKeyDown={handleKeyDown}
        title={disabled && lockedHint ? lockedHint : selectedOption?.label || placeholder}
        className={`w-full h-9 px-3 rounded-md border text-xs flex items-center justify-between gap-1.5 transition-colors text-left ${
          disabled
            ? 'border-border/60 bg-muted/60 text-muted-foreground/70 cursor-not-allowed opacity-70'
            : isOpen
            ? 'border-amber-500 ring-1 ring-amber-500/30 bg-background text-foreground'
            : 'border-input bg-background text-foreground hover:border-amber-500/50'
        }`}
      >
        <span className="flex items-center gap-1.5 min-w-0 truncate">
          {disabled && <Lock className="w-3 h-3 text-muted-foreground/70 shrink-0" />}
          {loading && !disabled && <Loader2 className="w-3 h-3 animate-spin text-amber-500 shrink-0" />}
          <span
            className={`truncate ${
              selectedOption ? 'font-medium text-foreground' : 'text-muted-foreground'
            }`}
          >
            {selectedOption
              ? selectedOption.label
              : disabled && lockedHint
              ? lockedHint
              : placeholder}
          </span>
        </span>

        <span className="flex items-center gap-1 shrink-0">
          {clearable && !disabled && value && (
            <span
              role="button"
              tabIndex={-1}
              onClick={handleClear}
              aria-label="Limpiar selección"
              className="p-0.5 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
            >
              <X className="w-3 h-3" />
            </span>
          )}
          <ChevronDown
            className={`w-3.5 h-3.5 text-muted-foreground transition-transform ${
              isOpen ? 'rotate-180 text-amber-500' : ''
            }`}
          />
        </span>
      </button>

      {isOpen && !disabled && (
        <div className="absolute left-0 right-0 mt-1 z-50 rounded-lg border border-border bg-popover text-popover-foreground shadow-xl overflow-hidden">
          {/* Search Input */}
          <div className="p-2 border-b border-border/80 bg-muted/30">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={searchPlaceholder}
                className="w-full h-8 pl-8 pr-7 rounded-md border border-input bg-background text-foreground text-xs placeholder:text-muted-foreground focus:outline-none focus:border-amber-500"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
            <div className="mt-1 flex items-center justify-between text-[10px] text-muted-foreground px-0.5">
              <span>
                {loading
                  ? 'Cargando opciones...'
                  : `${filteredOptions.length} de ${options.length} ${
                      options.length === 1 ? 'opción' : 'opciones'
                    }`}
              </span>
              {query && <span>Filtro activo</span>}
            </div>
          </div>

          {/* Options List */}
          <div ref={listRef} className="max-h-56 overflow-y-auto py-1">
            {loading ? (
              <div className="px-3 py-4 text-center text-xs text-muted-foreground flex items-center justify-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-500" />
                <span>Cargando...</span>
              </div>
            ) : filteredOptions.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-muted-foreground">
                {emptyMessage}
              </div>
            ) : (
              filteredOptions.map((opt, idx) => {
                const isSelected = opt.value === value;
                const isHighlighted = idx === highlightedIndex;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    onClick={() => handleSelect(opt)}
                    className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors ${
                      isHighlighted
                        ? 'bg-amber-500/15 text-foreground'
                        : isSelected
                        ? 'bg-muted/60 text-foreground'
                        : 'text-foreground hover:bg-muted/40'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className={`truncate ${isSelected ? 'font-bold text-amber-600 dark:text-amber-400' : 'font-medium'}`}>
                        {opt.label}
                      </div>
                      {opt.sublabel && (
                        <div className="text-[10px] text-muted-foreground font-mono truncate">
                          {opt.sublabel}
                        </div>
                      )}
                    </div>
                    {isSelected && (
                      <Check className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
