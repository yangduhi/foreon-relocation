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
      <CheckCircle2 size={16} strokeWidth={2} style={{ color: '#30D158' }} aria-hidden="true" />
    ) : toast.severity === 'warning' ? (
      <AlertTriangle size={16} strokeWidth={2} style={{ color: '#FF9F0A' }} aria-hidden="true" />
    ) : toast.severity === 'error' ? (
      <XCircle size={16} strokeWidth={2} style={{ color: '#FF453A' }} aria-hidden="true" />
    ) : (
      <Info size={16} strokeWidth={2} style={{ color: '#64B5FF' }} aria-hidden="true" />
    );

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed left-3 right-3 z-50 flex justify-center"
      style={{ bottom: bottomOffset ?? 'calc(4.75rem + env(safe-area-inset-bottom))' }}
    >
      <div
        className="pointer-events-auto flex max-w-[460px] items-center gap-2.5 rounded-full px-4 py-2.5 text-white shadow-xl"
        style={{
          background: 'rgba(28, 28, 30, 0.94)',
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
          border: '1px solid rgba(255, 255, 255, 0.14)',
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
            className="apple-pressable shrink-0 rounded-full border-0 px-2.5 font-semibold"
            style={{
              minHeight: '2rem',
              fontSize: 'var(--text-caption)',
              background: 'rgba(10, 132, 255, 0.24)',
              color: '#64B5FF',
            }}
          >
            {toast.actionLabel}
          </button>
        )}
        <button
          type="button"
          onClick={onDismiss}
          aria-label="알림 닫기"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-0 bg-transparent text-white/70"
        >
          <X size={14} strokeWidth={2} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
