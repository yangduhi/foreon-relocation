import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print pointer-events-none fixed left-4 right-4 z-40 flex justify-center"
      style={{ top: 'calc(3.5rem + env(safe-area-inset-top))' }}
    >
      <div
        className="flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-medium text-white shadow-md"
        style={{
          background: 'rgba(180, 83, 9, 0.94)',
          fontSize: 'var(--text-caption)',
        }}
      >
        <WifiOff size={13} strokeWidth={1.75} aria-hidden="true" />
        <span>오프라인 상태 · 저장된 정보만 표시</span>
      </div>
    </div>
  );
}
