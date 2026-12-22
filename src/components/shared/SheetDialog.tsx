import React, { useEffect, useId, useRef, useState } from 'react';
import { X } from 'lucide-react';

interface SheetDialogProps {
  open: boolean;
  title: string;
  onClose: () => void;
  fullHeight?: boolean;
  maxWidthClass?: string;
  children: React.ReactNode;
}

const EXIT_DURATION_MS = 180;
const SWIPE_DISMISS_THRESHOLD_PX = 96;

export function SheetDialog({
  open,
  title,
  onClose,
  fullHeight = false,
  maxWidthClass = 'sm:max-w-[540px]',
  children,
}: SheetDialogProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);

  // 모바일 하단 시트 드래그-투-디스미스 상태 (#5)
  const dragStartYRef = useRef<number | null>(null);
  const [dragOffsetY, setDragOffsetY] = useState(0);

  useEffect(() => {
    if (open) {
      setMounted(true);
      setClosing(false);
      setDragOffsetY(0);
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
      setDragOffsetY(0);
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
    if (previousFocusRef.current && document.contains(previousFocusRef.current)) {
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

  const handleHandleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    dragStartYRef.current = e.touches[0]?.clientY ?? null;
  };

  const handleHandleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (dragStartYRef.current === null) return;
    const currentY = e.touches[0]?.clientY ?? dragStartYRef.current;
    const delta = Math.max(0, currentY - dragStartYRef.current);
    setDragOffsetY(delta);
  };

  const handleHandleTouchEnd = () => {
    if (dragOffsetY >= SWIPE_DISMISS_THRESHOLD_PX) {
      dragStartYRef.current = null;
      setDragOffsetY(0);
      onClose();
      return;
    }
    dragStartYRef.current = null;
    setDragOffsetY(0);
  };

  return (
    <dialog
      ref={dialogRef}
      className={`apple-dialog apple-dialog-backdrop-anim${closing ? ' is-closing' : ''}`}
      aria-labelledby={titleId}
      onClick={handleBackdropClick}
      onCancel={handleCancel}
    >
      <div
        className="flex h-full w-full items-end justify-center p-0 sm:items-center sm:p-6"
        style={{
          paddingTop: 'max(0.75rem, env(safe-area-inset-top))',
          paddingLeft: 'env(safe-area-inset-left)',
          paddingRight: 'env(safe-area-inset-right)',
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          className={`apple-sheet-motion flex w-full ${maxWidthClass} flex-col overflow-hidden rounded-t-[var(--radius-sheet)] sm:rounded-[var(--radius-card)] ${
            closing ? 'is-closing ' : ''
          }${fullHeight ? 'h-[90dvh] sm:h-[84dvh]' : 'max-h-[90dvh] sm:max-h-[86dvh]'}`}
          style={{
            background: 'var(--apple-bg-elevated)',
            color: 'var(--apple-label-primary)',
            border: '1px solid var(--apple-separator)',
            boxShadow: '0 24px 64px rgba(0, 0, 0, 0.28)',
            transform: dragOffsetY > 0 ? `translate3d(0, ${dragOffsetY}px, 0)` : undefined,
            transition: dragOffsetY > 0 ? 'none' : 'transform 200ms cubic-bezier(0.16, 1, 0.3, 1)',
          }}
          role="document"
        >
          {/* 모바일 상단 그랩 핸들 + 스와이프 닫기 영역 */}
          <div
            onTouchStart={handleHandleTouchStart}
            onTouchMove={handleHandleTouchMove}
            onTouchEnd={handleHandleTouchEnd}
            onTouchCancel={handleHandleTouchEnd}
            className="flex shrink-0 flex-col"
            style={{ borderBottom: '1px solid var(--apple-separator)', touchAction: 'none' }}
          >
            <div className="flex justify-center pt-2 pb-0.5 sm:hidden" aria-hidden="true">
              <span
                className="h-1 w-10 rounded-full"
                style={{ background: 'var(--apple-border-control)' }}
              />
            </div>
            <div className="flex items-center justify-between px-4 py-2.5 sm:py-3">
              <h2
                id={titleId}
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
                <span
                  className="flex h-8 w-8 items-center justify-center rounded-full"
                  style={{ background: 'var(--apple-fill-tertiary)' }}
                >
                  <X size={17} strokeWidth={2} aria-hidden="true" />
                </span>
              </button>
            </div>
          </div>
          <div
            className="apple-sheet-scroll flex-1 overflow-y-auto px-4 py-4"
            style={{
              background: 'var(--apple-bg-grouped)',
              paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))',
            }}
          >
            {children}
          </div>
        </div>
      </div>
    </dialog>
  );
}
