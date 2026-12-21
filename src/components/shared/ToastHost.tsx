import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';

export type ToastSeverity = 'success' | 'warning' | 'error' | 'info';

export interface ToastItem {
  id: number;
  message: string;
  severity: ToastSeverity;
  actionLabel?: string;
  onAction?: () => void;
}

interface ToastHostProps {
  toast: ToastItem | null;
  onDismiss: () => void;
  bottomOffset?: string;
}

export function ToastHost({ toast, onDismiss, bottomOffset }: ToastHostProps) {
  if (!toast) return null;

  const icon =
    toast.severity === 'success' ? (
      <CheckCircle2
        size={16}
        strokeWidth={2}
        style={{ color: 'var(--apple-toast-success)' }}
        aria-hidden="true"
      />
    ) : toast.severity === 'warning' ? (
      <AlertTriangle
        size={16}
        strokeWidth={2}
        style={{ color: 'var(--apple-toast-warning)' }}
        aria-hidden="true"
      />
    ) : toast.severity === 'error' ? (
      <XCircle
        size={16}
        strokeWidth={2}
        style={{ color: 'var(--apple-toast-error)' }}
        aria-hidden="true"
      />
    ) : (
      <Info
        size={16}
        strokeWidth={2}
        style={{ color: 'var(--apple-toast-info)' }}
        aria-hidden="true"
      />
    );

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed left-3 right-3 z-50 flex justify-center"
      style={{ bottom: bottomOffset ?? 'calc(4.75rem + env(safe-area-inset-bottom))' }}
    >
      <div
        className="pointer-events-auto flex max-w-[460px] items-center gap-2 rounded-full pl-4 pr-2 py-1.5 shadow-xl"
        style={{
          background: 'var(--apple-toast-bg)',
          color: 'var(--apple-on-accent)',
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
          border: '1px solid var(--apple-toast-border)',
          fontSize: 'var(--text-subhead)',
          animation: 'apple-tab-enter 180ms cubic-bezier(0.16, 1, 0.3, 1) both',
        }}
      >
        <span className="shrink-0">{icon}</span>
        <span className="min-w-0 flex-1 leading-snug">{toast.message}</span>
        {toast.actionLabel && toast.onAction && (
          <button
            type="button"
            onClick={() => {
              toast.onAction?.();
              onDismiss();
            }}
            className="apple-pressable shrink-0 rounded-full border-0 px-3 font-semibold"
            style={{
              minHeight: 'var(--touch-min)',
              fontSize: 'var(--text-caption)',
              background: 'var(--apple-toast-action-bg)',
              color: 'var(--apple-toast-action-text)',
            }}
          >
            {toast.actionLabel}
          </button>
        )}
        <button
          type="button"
          onClick={onDismiss}
          aria-label="알림 닫기"
          className="flex shrink-0 items-center justify-center rounded-full border-0 bg-transparent text-white/80"
          style={{ minWidth: 'var(--touch-min)', minHeight: 'var(--touch-min)' }}
        >
          <X size={15} strokeWidth={2} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
