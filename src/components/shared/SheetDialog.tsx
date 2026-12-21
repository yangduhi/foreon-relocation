import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

interface SheetDialogProps {
  open: boolean;
  title: string;
  onClose: () => void;
  fullHeight?: boolean;
  children: React.ReactNode;
}

const EXIT_DURATION_MS = 180;

export function SheetDialog({
  open,
  title,
  onClose,
  fullHeight = false,
  children,
}: SheetDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    if (open) {
      setMounted(true);
      setClosing(false);
      return;
    }
    if (!mounted) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setMounted(false);
      setClosing(false);
      return;
    }
    setClosing(true);
    const id = window.setTimeout(() => {
      setMounted(false);
      setClosing(false);
    }, EXIT_DURATION_MS);
    return () => window.clearTimeout(id);
  }, [open, mounted]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (mounted) {
      if (!closing) {
        previousFocusRef.current = document.activeElement as HTMLElement | null;
        if (!dialog.open) {
          dialog.showModal();
        }
        window.setTimeout(() => {
          closeButtonRef.current?.focus();
        }, 0);
      }
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = prevOverflow;
      };
    }

    if (dialog.open) {
      dialog.close();
    }
    if (previousFocusRef.current && document.body.contains(previousFocusRef.current)) {
      previousFocusRef.current.focus();
      previousFocusRef.current = null;
    }
  }, [mounted, closing]);

  if (!mounted) return null;

  const handleBackdropClick = (e: React.MouseEvent<HTMLDialogElement>) => {
    if (e.target === dialogRef.current) {
      onClose();
    }
  };

  const handleCancel = (e: React.SyntheticEvent<HTMLDialogElement>) => {
    e.preventDefault();
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      className={`apple-dialog apple-dialog-backdrop-anim${closing ? ' is-closing' : ''}`}
      aria-labelledby="sheet-dialog-title"
      onClick={handleBackdropClick}
      onCancel={handleCancel}
    >
      <div
        className="flex h-full w-full items-center justify-center p-4 sm:p-6"
        style={{
          paddingTop: 'max(1rem, env(safe-area-inset-top))',
          paddingBottom: 'max(1rem, env(safe-area-inset-bottom))',
          paddingLeft: 'max(1rem, env(safe-area-inset-left))',
          paddingRight: 'max(1rem, env(safe-area-inset-right))',
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          className={`apple-sheet-motion flex w-full max-w-[520px] flex-col overflow-hidden rounded-[1.25rem] ${
            closing ? 'is-closing ' : ''
          }${fullHeight ? 'h-[86dvh] sm:h-[84dvh]' : 'max-h-[86dvh]'}`}
          style={{
            background: 'var(--apple-bg-elevated)',
            color: 'var(--apple-label-primary)',
            border: '1px solid var(--apple-separator)',
            boxShadow: '0 24px 64px rgba(0, 0, 0, 0.28)',
          }}
          role="document"
        >
          <div
            className="flex shrink-0 items-center justify-between px-4 py-3"
            style={{ borderBottom: '1px solid var(--apple-separator)' }}
          >
            <h2
              id="sheet-dialog-title"
              className="m-0 font-semibold"
              style={{
                fontSize: 'var(--text-title)',
                letterSpacing: 'var(--tracking-title)',
                lineHeight: 'var(--leading-title)',
              }}
            >
              {title}
            </h2>
            <button
              ref={closeButtonRef}
              type="button"
              onClick={onClose}
              aria-label="시트 닫기"
              className="apple-pressable flex h-11 w-11 items-center justify-center rounded-full border-0 bg-transparent"
              style={{ color: 'var(--apple-label-secondary)' }}
            >
              <X size={20} strokeWidth={1.5} aria-hidden="true" />
            </button>
          </div>
          <div
            className="apple-sheet-scroll flex-1 overflow-y-auto px-4 py-4"
            style={{ background: 'var(--apple-bg-grouped)' }}
          >
            {children}
          </div>
        </div>
      </div>
    </dialog>
  );
}
