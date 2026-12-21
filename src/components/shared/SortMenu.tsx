import React, { useEffect, useId, useRef, useState } from 'react';
import { ArrowUpDown, Check, ChevronDown } from 'lucide-react';

export interface SortMenuOption<T extends string> {
  key: T;
  label: string;
}

interface SortMenuProps<T extends string> {
  value: T;
  options: readonly SortMenuOption<T>[];
  onChange: (next: T) => void;
  ariaLabel?: string;
}

export function SortMenu<T extends string>({
  value,
  options,
  onChange,
  ariaLabel = '정렬 기준',
}: SortMenuProps<T>) {
  const [open, setOpen] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState<number>(() =>
    Math.max(
      0,
      options.findIndex((o) => o.key === value)
    )
  );
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const listboxId = useId();

  const selectedOption = options.find((o) => o.key === value) ?? options[0];

  useEffect(() => {
    if (!open) return;

    const currentIdx = Math.max(
      0,
      options.findIndex((o) => o.key === value)
    );
    setFocusedIndex(currentIdx);

    const handlePointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, options, value]);

  const handleSelect = (nextKey: T) => {
    onChange(nextKey);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setOpen(true);
      const nextIdx = Math.max(
        0,
        options.findIndex((o) => o.key === value)
      );
      setFocusedIndex(nextIdx);
      window.requestAnimationFrame(() => {
        optionRefs.current[nextIdx]?.focus();
      });
    }
  };

  const handleListKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = (focusedIndex + 1) % options.length;
      setFocusedIndex(next);
      optionRefs.current[next]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const next = (focusedIndex - 1 + options.length) % options.length;
      setFocusedIndex(next);
      optionRefs.current[next]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      setFocusedIndex(0);
      optionRefs.current[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      const last = options.length - 1;
      setFocusedIndex(last);
      optionRefs.current[last]?.focus();
    }
  };

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={handleTriggerKeyDown}
        className={`apple-menu-trigger apple-pressable${open ? ' is-open' : ''}`}
      >
        <ArrowUpDown
          size={13}
          strokeWidth={1.75}
          className="shrink-0"
          style={{
            color: open ? 'var(--apple-blue-text)' : 'var(--apple-label-secondary)',
          }}
          aria-hidden="true"
        />
        <span className="truncate">{selectedOption?.label}</span>
        <ChevronDown
          size={13}
          strokeWidth={1.8}
          className="apple-menu-chevron shrink-0"
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          id={listboxId}
          role="listbox"
          aria-label={ariaLabel}
          onKeyDown={handleListKeyDown}
          className="apple-menu-popover"
        >
          {options.map((opt, idx) => {
            const selected = opt.key === value;
            return (
              <button
                key={opt.key}
                ref={(el) => {
                  optionRefs.current[idx] = el;
                }}
                type="button"
                role="option"
                aria-selected={selected}
                onMouseEnter={() => setFocusedIndex(idx)}
                onClick={() => handleSelect(opt.key)}
                className={`apple-menu-option${selected ? ' is-selected' : ''}`}
              >
                <span className="truncate">{opt.label}</span>
                {selected && (
                  <Check
                    size={15}
                    strokeWidth={2.25}
                    className="shrink-0"
                    style={{ color: 'var(--apple-blue)' }}
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
