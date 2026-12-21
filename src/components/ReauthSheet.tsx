import { useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { GOOGLE_CLIENT_ID } from '../config/env';
import { mountGoogleSignInButton } from '../services/googleAuth';
import { SheetDialog } from './shared/SheetDialog';

interface ReauthSheetProps {
  open: boolean;
  onReauthenticated: (newIdToken: string) => void;
  onCancel: () => void;
  onFullLogout: () => void;
}

export function ReauthSheet({
  open,
  onReauthenticated,
  onCancel,
  onFullLogout,
}: ReauthSheetProps) {
  const gisContainerRef = useRef<HTMLDivElement | null>(null);
  const [gisUnavailable, setGisUnavailable] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (!GOOGLE_CLIENT_ID || !gisContainerRef.current) {
      setGisUnavailable(true);
      return;
    }
    return mountGoogleSignInButton(
      gisContainerRef.current,
      onReauthenticated,
      () => setGisUnavailable(true)
    );
  }, [open, onReauthenticated]);

  return (
    <SheetDialog open={open} title="재인증 필요" onClose={onCancel}>
      <div className="card flex flex-col gap-4 p-4">
        <div className="flex items-start gap-2.5">
          <RefreshCw
            size={18}
            strokeWidth={1.6}
            className="mt-0.5 shrink-0"
            style={{ color: 'var(--apple-blue-text)' }}
            aria-hidden="true"
          />
          <div className="min-w-0">
            <p className="m-0 font-semibold" style={{ fontSize: 'var(--text-body)' }}>
              세션이 만료되었습니다
            </p>
            <p
              className="m-0 mt-1"
              style={{
                fontSize: 'var(--text-caption)',
                color: 'var(--apple-label-secondary)',
              }}
            >
              편집값은 유지됩니다. 다시 로그인하면 이어서 저장합니다.
            </p>
          </div>
        </div>

        <div ref={gisContainerRef} className="flex min-h-[44px] items-center justify-center" />
        {gisUnavailable && (
          <p
            className="m-0 text-center"
            style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-orange-text)' }}
          >
            Google 로그인 설정이 연결되지 않았습니다.
          </p>
        )}

        <div
          className="flex flex-col gap-3 pt-3"
          style={{ borderTop: '1px solid var(--apple-separator)' }}
        >
          <button
            type="button"
            onClick={onCancel}
            className="apple-btn-secondary apple-pressable w-full px-4"
            style={{ fontSize: 'var(--text-subhead)' }}
          >
            돌아가기
          </button>
          <button
            type="button"
            onClick={onFullLogout}
            className="apple-pressable mt-1 w-full rounded-[0.625rem] border-0 bg-transparent px-4 font-medium"
            style={{
              fontSize: 'var(--text-subhead)',
              color: 'var(--apple-red-text)',
            }}
          >
            로그아웃 · 로컬 파기
          </button>
        </div>
      </div>
    </SheetDialog>
  );
}
