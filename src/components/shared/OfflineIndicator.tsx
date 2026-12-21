import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';

interface OfflineIndicatorProps {
  isOfflineReadOnly?: boolean;
}

export function OfflineIndicator({ isOfflineReadOnly = false }: OfflineIndicatorProps) {
  const isOnline = useOnlineStatus();

  if (isOnline && !isOfflineReadOnly) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed left-4 right-4 z-40 flex justify-center"
      style={{ top: 'calc(3.75rem + env(safe-area-inset-top))' }}
    >
      <div
        className="flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-medium shadow-md"
        style={{
          background: 'var(--apple-orange-banner)',
          color: 'var(--apple-on-accent)',
          fontSize: 'var(--text-caption)',
        }}
      >
        <WifiOff size={13} strokeWidth={1.75} aria-hidden="true" />
        <span>
          {!isOnline
            ? '오프라인 상태 · 읽기 전용 (저장·편집은 온라인 복구 후 가능)'
            : '오프라인 캐시 열람 중 · 저장하려면 Google 로그인 필요'}
        </span>
      </div>
    </div>
  );
}
