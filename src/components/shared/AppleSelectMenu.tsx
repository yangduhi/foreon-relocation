import React, { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { triggerHaptic } from '../../utils/haptics';

export interface AppleSelectOption<T extends string> {
  value: T;
  label: string;
  sublabel?: string;
}

interface AppleSelectMenuProps<T extends string> {
  value: T;
  options: readonly AppleSelectOption<T>[];
  onChange: (next: T) => void;
  ariaLabel?: string;
  disabled?: boolean;
  fullWidth?: boolean;
  align?: 'left' | 'right';
}

export function AppleSelectMenu<T extends string>({
  value,
  options,
  onChange,
  ariaLabel = '옵션 선택',
  disabled = false,
  fullWidth = true,
  align = 'left',
}: AppleSelectMenuProps<T>) {
  const [open, setOpen] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState<number>(() =>
    Math.max(
      0,
      options.findIndex((o) => o.value === value)
    )
  );
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const listboxId = useId();

  const selectedOption = options.find((o) => o.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const currentIdx = Math.max(
      0,
      options.findIndex((o) => o.value === value)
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

  const handleSelect = (nextValue: T) => {
    triggerHaptic('light');
    onChange(nextValue);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setOpen(true);
      const nextIdx = Math.max(
        0,
        options.findIndex((o) => o.value === value)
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
    <div ref={rootRef} className={`relative ${fullWidth ? 'w-full' : 'shrink-0'}`}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        onClick={() => !disabled && setOpen((prev) => !prev)}
        onKeyDown={handleTriggerKeyDown}
        className={`apple-menu-trigger apple-pressable justify-between ${fullWidth ? 'w-full' : ''}${
          open ? ' is-open' : ''
        }`}
        style={{ fontSize: 'var(--text-subhead)', fontWeight: 500 }}
      >
        <span className="truncate">{selectedOption?.label}</span>
        <ChevronDown
          size={15}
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
          className="apple-menu-popover max-h-64 overflow-y-auto"
          style={{
            left: align === 'left' ? 0 : 'auto',
            right: align === 'right' ? 0 : 'auto',
            minWidth: fullWidth ? '100%' : '11.25rem',
            transformOrigin: align === 'left' ? 'top left' : 'top right',
          }}
        >
          {options.map((opt, idx) => {
            const selected = opt.value === value;
            return (
              <button
                key={opt.value}
                ref={(el) => {
                  optionRefs.current[idx] = el;
                }}
                type="button"
                role="option"
                aria-selected={selected}
                onMouseEnter={() => setFocusedIndex(idx)}
                onClick={() => handleSelect(opt.value)}
                className={`apple-menu-option${selected ? ' is-selected' : ''}`}
              >
                <span className="flex min-w-0 flex-col">
                  <span className="truncate">{opt.label}</span>
                  {opt.sublabel && (
                    <span
                      className="truncate"
                      style={{
                        fontSize: 'var(--text-caption)',
                        color: 'var(--apple-label-tertiary)',
                        fontWeight: 400,
                      }}
                    >
                      {opt.sublabel}
                    </span>
                  )}
                </span>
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
