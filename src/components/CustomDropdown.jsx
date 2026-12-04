import React, { useState, useRef, useEffect, useMemo } from 'react';
import { ChevronDown, Check, Search, X } from 'lucide-react';
import { useI18n } from '../i18n/index.jsx';

export default function CustomDropdown({
  label,
  options = [],
  value,
  onChange,
  multiple = false,
  placeholder,
  searchable = false,
  disabled = false,
  icon: Icon = null,
  className = '',
  buttonClassName = '',
  menuClassName = '',
  align = 'left',
  renderOption = null,
}) {
  const { t } = useI18n();
  const resolvedPlaceholder = placeholder ?? t('Select an option...');
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const containerRef = useRef(null);

  // Normalize options to [{ value, label, subtitle?, badge? }]
  const normalizedOptions = useMemo(() => {
    return options.map((opt) => {
      if (typeof opt === 'object' && opt !== null) {
        return {
          value: opt.value ?? opt.id ?? opt.name ?? '',
          label: opt.label ?? opt.name ?? String(opt.value ?? ''),
          subtitle: opt.subtitle ?? null,
          badge: opt.badge ?? null,
          color: opt.color ?? null,
          icon: opt.icon ?? null,
        };
      }
      return {
        value: String(opt),
        label: String(opt),
      };
    });
  }, [options]);

  // Click outside listener
  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  // Reset search when closed
  useEffect(() => {
    if (!isOpen) setSearch('');
  }, [isOpen]);

  const filteredOptions = useMemo(() => {
    if (!search.trim()) return normalizedOptions;
    const q = search.toLowerCase();
    return normalizedOptions.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        (opt.subtitle && opt.subtitle.toLowerCase().includes(q))
    );
  }, [normalizedOptions, search]);

  // Label display logic
  const selectedLabel = useMemo(() => {
    if (multiple) {
      const selectedList = Array.isArray(value) ? value : [];
      if (selectedList.length === 0) return resolvedPlaceholder;
      if (selectedList.length === 1) {
        const found = normalizedOptions.find((o) => o.value === selectedList[0]);
        return found ? found.label : selectedList[0];
      }
      if (
        selectedList.length === normalizedOptions.length &&
        normalizedOptions.length > 1
      ) {
        return t('All ({{count}} items)', { count: normalizedOptions.length });
      }
      return t('{{count}} selected', { count: selectedList.length });
    }

    const found = normalizedOptions.find((o) => o.value === value);
    return found ? found.label : resolvedPlaceholder;
  }, [multiple, value, normalizedOptions, resolvedPlaceholder, t]);

  const handleSelect = (optValue) => {
    if (multiple) {
      const currentList = Array.isArray(value) ? [...value] : [];
      const idx = currentList.indexOf(optValue);
      if (idx >= 0) {
        currentList.splice(idx, 1);
      } else {
        currentList.push(optValue);
      }
      onChange(currentList);
    } else {
      onChange(optValue);
      setIsOpen(false);
    }
  };

  const handleSelectAll = (e) => {
    e.stopPropagation();
    onChange(normalizedOptions.map((o) => o.value));
  };

  const handleClearAll = (e) => {
    e.stopPropagation();
    onChange([]);
  };

  const isOptionSelected = (optValue) => {
    if (multiple) {
      return Array.isArray(value) && value.includes(optValue);
    }
    return value === optValue;
  };

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      {label && (
        <label className="block text-caption-mono uppercase text-mute mb-1.5 truncate">
          {label}
        </label>
      )}

      <button
        type="button"
        disabled={disabled}
        onClick={() => setIsOpen((prev) => !prev)}
        className={`w-full h-10 px-3 rounded-sm bg-canvas text-ink border border-hairline hover:border-hairline-strong focus:border-ink focus:outline-none text-body-sm font-medium flex items-center justify-between gap-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${buttonClassName}`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {Icon && <Icon className="w-4 h-4 text-mute shrink-0" />}
          <span className="truncate text-left">{selectedLabel}</span>
        </div>
        <ChevronDown
          className={`w-4 h-4 text-mute shrink-0 transition-transform duration-150 ${
            isOpen ? 'rotate-180 text-ink' : ''
          }`}
        />
      </button>

      {isOpen && (
        <div
          className={`absolute ${
            align === 'right' ? 'right-0' : 'left-0'
          } top-full mt-1.5 z-50 min-w-[220px] max-w-[360px] w-full bg-canvas rounded-md shadow-level-4 border border-hairline p-1.5 overflow-hidden animate-in fade-in-50 zoom-in-95 duration-100 ${menuClassName}`}
        >
          {/* Multi-select Header Toolbar */}
          {multiple && (
            <div className="flex items-center justify-between px-2 py-1.5 border-b border-hairline mb-1 text-caption-mono">
              <span className="text-mute">
                {t('Multi-select ({{count}})', { count: Array.isArray(value) ? value.length : 0 })}
              </span>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleSelectAll}
                  className="text-link hover:underline font-medium"
                >
                  {t('Select all')}
                </button>
                <span className="text-hairline">|</span>
                <button
                  type="button"
                  onClick={handleClearAll}
                  className="text-mute hover:text-ink"
                >
                  {t('Clear')}
                </button>
              </div>
            </div>
          )}

          {/* Quick Search Box if enabled or > 7 options */}
          {(searchable || normalizedOptions.length > 7) && (
            <div className="p-1.5 border-b border-hairline mb-1">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-mute absolute left-2.5 top-2.5" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t('Search...')}
                  className="w-full h-8 pl-8 pr-7 rounded-xs bg-canvas-soft text-ink text-caption font-mono border border-hairline focus:border-ink focus:outline-none"
                  autoFocus
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="absolute right-2 top-2 text-mute hover:text-ink"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Options List */}
          <div className="max-h-60 overflow-y-auto space-y-0.5">
            {filteredOptions.length === 0 ? (
              <div className="py-4 text-center text-caption-mono text-mute">
                {t('No items found')}
              </div>
            ) : (
              filteredOptions.map((opt) => {
                const isSelected = isOptionSelected(opt.value);
                const OptIcon = opt.icon;

                if (renderOption) {
                  return (
                    <div
                      key={opt.value}
                      onClick={() => handleSelect(opt.value)}
                      className="cursor-pointer"
                    >
                      {renderOption(opt, isSelected)}
                    </div>
                  );
                }

                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => handleSelect(opt.value)}
                    className={`w-full px-2.5 py-2 rounded-xs text-left text-body-sm flex items-center justify-between gap-2 transition-colors ${
                      isSelected
                        ? 'bg-link-bg-soft/70 text-link-deep font-medium'
                        : 'text-ink hover:bg-canvas-soft-2/80'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      {multiple ? (
                        <input
                          type="checkbox"
                          checked={isSelected}
                          readOnly
                          className="w-4 h-4 rounded-xs accent-blue-600 pointer-events-none shrink-0"
                        />
                      ) : null}

                      {OptIcon && <OptIcon className="w-4 h-4 text-mute shrink-0" />}

                      {opt.color && (
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: opt.color }}
                        />
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="truncate text-body-sm">{opt.label}</div>
                        {opt.subtitle && (
                          <div className="text-[11px] text-mute truncate font-mono">
                            {opt.subtitle}
                          </div>
                        )}
                      </div>
                    </div>

                    {opt.badge && (
                      <span className="px-1.5 py-0.2 rounded-xs bg-canvas-soft text-[10px] font-mono border border-hairline text-mute shrink-0">
                        {opt.badge}
                      </span>
                    )}

                    {!multiple && isSelected && (
                      <Check className="w-4 h-4 text-link shrink-0 ml-1" />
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
