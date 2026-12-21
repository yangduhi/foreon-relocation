import { useState } from 'react';
import { ChevronRight, Download, PlusSquare, Share, Smartphone } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { SheetDialog } from './SheetDialog';

interface PWAInstallButtonProps {
  onInstalled?: () => void;
}

export function PWAInstallButton({ onInstalled }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handlePress = async () => {
    if (isInstallable) {
      const ok = await install();
      if (ok) {
        onInstalled?.();
      }
      return;
    }
    setGuideOpen(true);
  };

  if (!isInstallable && !isIOS && !isAndroid) {
    return null;
  }

  const label = isInstallable ? '홈 화면 앱 설치' : '홈 화면에 앱 추가';
  const hint = isInstallable ? '바로 설치' : isIOS ? 'iPhone 안내' : 'Galaxy 안내';

  return (
    <>
      <section className="flex flex-col gap-1.5">
        <h3
          className="m-0 px-1 font-semibold"
          style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}
        >
          앱 설치
        </h3>
        <div className="card overflow-hidden">
          <button
            type="button"
            onClick={() => void handlePress()}
            className="apple-pressable flex min-h-[3rem] w-full items-center justify-between gap-3 border-0 bg-transparent px-4 py-3 text-left"
            style={{ color: 'var(--apple-label-primary)' }}
          >
            <span className="flex min-w-0 items-center gap-2 font-medium" style={{ fontSize: 'var(--text-body)' }}>
              {isInstallable ? (
                <Download
                  size={16}
                  strokeWidth={1.75}
                  style={{ color: 'var(--apple-blue-graphic)' }}
                  aria-hidden="true"
                />
              ) : (
                <Smartphone
                  size={16}
                  strokeWidth={1.75}
                  style={{ color: 'var(--apple-blue-graphic)' }}
                  aria-hidden="true"
                />
              )}
              <span className="truncate">{label}</span>
            </span>
            <span className="flex shrink-0 items-center gap-1" style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}>
              <span>{hint}</span>
              <ChevronRight size={16} strokeWidth={1.75} aria-hidden="true" />
            </span>
          </button>
        </div>
      </section>

      <SheetDialog
        open={guideOpen}
        title={isIOS ? 'iPhone 홈 화면에 추가' : 'Galaxy 홈 화면에 추가'}
        onClose={() => setGuideOpen(false)}
      >
        <div className="flex flex-col gap-4 pb-2">
          <ol className="m-0 flex list-none flex-col gap-3 p-0" style={{ fontSize: 'var(--text-subhead)', color: 'var(--apple-label-primary)' }}>
            {isIOS ? (
              <>
                <li className="flex items-start gap-3">
                  <span
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-semibold"
                    style={{ background: 'var(--apple-fill-secondary)', fontSize: 'var(--text-caption)' }}
                  >
                    1
                  </span>
                  <span className="flex flex-wrap items-center gap-1 pt-0.5 leading-snug">
                    Safari 하단의 <strong>공유</strong>
                    <Share size={14} strokeWidth={1.75} aria-hidden="true" />
                    버튼을 탭하세요.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-semibold"
                    style={{ background: 'var(--apple-fill-secondary)', fontSize: 'var(--text-caption)' }}
                  >
                    2
                  </span>
                  <span className="flex flex-wrap items-center gap-1 pt-0.5 leading-snug">
                    메뉴에서 <strong>홈 화면에 추가</strong>
                    <PlusSquare size={14} strokeWidth={1.75} aria-hidden="true" />
                    를 누른 뒤 <strong>추가</strong>를 선택하세요.
                  </span>
                </li>
              </>
            ) : (
              <>
                <li className="flex items-start gap-3">
                  <span
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-semibold"
                    style={{ background: 'var(--apple-fill-secondary)', fontSize: 'var(--text-caption)' }}
                  >
                    1
                  </span>
                  <span className="pt-0.5 leading-snug">
                    Chrome 또는 삼성 인터넷에서 브라우저 메뉴(⋮ 또는 ≡)를 여세요.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-semibold"
                    style={{ background: 'var(--apple-fill-secondary)', fontSize: 'var(--text-caption)' }}
                  >
                    2
                  </span>
                  <span className="pt-0.5 leading-snug">
                    <strong>앱 설치</strong> 또는 <strong>현재 페이지 추가 → 홈 화면</strong>을 선택하세요.
                  </span>
                </li>
              </>
            )}
          </ol>

          <button
            type="button"
            onClick={() => setGuideOpen(false)}
            className="apple-btn-primary apple-pressable w-full px-4"
            style={{ fontSize: 'var(--text-subhead)' }}
          >
            확인
          </button>
        </div>
      </SheetDialog>
    </>
  );
}
