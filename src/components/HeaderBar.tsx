import { Bell, Moon, RefreshCw, Settings, Sun, WifiOff } from 'lucide-react';
import { IS_DEV_SANDBOX_ALLOWED } from '../config/env';
import type { ThemeMode } from '../hooks/useThemeMode';
import { formatRelativeKst, formatSpouseName } from '../utils/format';

interface HeaderBarProps {
  userLabel: string;
  revision: number;
  updatedAtKst: string;
  isOfflineReadOnly: boolean;
  isDevSandbox: boolean;
  isRefreshing: boolean;
  unreadPolicyCount: number;
  theme: ThemeMode;
  onRefresh: () => void;
  onOpenPolicyRadar: () => void;
  onToggleTheme: () => void;
  onOpenSettings: () => void;
}

export function HeaderBar({
  userLabel,
  revision,
  updatedAtKst,
  isOfflineReadOnly,
  isDevSandbox,
  isRefreshing,
  unreadPolicyCount,
  theme,
  onRefresh,
  onOpenPolicyRadar,
  onToggleTheme,
  onOpenSettings,
}: HeaderBarProps) {
  const isDark = theme === 'dark';
  const relativeUpdated = formatRelativeKst(updatedAtKst);

  return (
    <header className="apple-header-bar sticky top-0 z-30 w-full">
      <div className="mx-auto flex w-full max-w-[680px] lg:max-w-[1040px] items-center justify-between gap-2 px-4 py-2">
        <div className="flex min-w-0 flex-col sm:flex-row sm:items-baseline sm:gap-2">
          <h1
            className="m-0 truncate font-bold"
            style={{
              fontSize: '1.125rem',
              letterSpacing: '-0.025em',
              lineHeight: 1.2,
              color: 'var(--apple-label-primary)',
            }}
          >
            고덕·포레온
          </h1>
          <span
            className="truncate"
            style={{
              fontSize: 'var(--text-caption)',
              color: 'var(--apple-label-tertiary)',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {isOfflineReadOnly ? (
              <span
                className="inline-flex items-center gap-1 font-medium"
                style={{ color: 'var(--apple-orange-text)' }}
              >
                <WifiOff size={11} strokeWidth={1.75} aria-hidden="true" />
                오프라인 읽기 전용
              </span>
            ) : IS_DEV_SANDBOX_ALLOWED && isDevSandbox ? (
              <span style={{ color: 'var(--apple-blue-text)' }}>
                샌드박스 · v{revision} · {relativeUpdated}
              </span>
            ) : (
              `${formatSpouseName(userLabel)} · v${revision} · ${relativeUpdated}`
            )}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          {!isOfflineReadOnly && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              aria-label="최신 데이터 새로고침"
              title="최신 데이터 새로고침"
              className="apple-pressable flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-0 bg-transparent p-0"
              style={{ color: 'var(--apple-label-primary)' }}
            >
              <RefreshCw
                size={18}
                strokeWidth={1.6}
                className={isRefreshing ? 'animate-spin' : ''}
                aria-hidden="true"
              />
            </button>
          )}

          <button
            type="button"
            onClick={onOpenPolicyRadar}
            aria-label={
              unreadPolicyCount > 0
                ? `정책 레이더 (미확인 ${unreadPolicyCount}건)`
                : '정책 레이더 열기'
            }
            title="정책·세법 레이더"
            className="apple-pressable relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-0 bg-transparent p-0"
            style={{ color: 'var(--apple-label-primary)' }}
          >
            <Bell size={19} strokeWidth={1.6} aria-hidden="true" />
            {unreadPolicyCount > 0 && (
              <span
                className="numeric absolute top-1.5 right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 font-bold text-white"
                style={{
                  background: 'var(--apple-red-graphic)',
                  fontSize: '0.625rem',
                  lineHeight: 1,
                }}
              >
                {unreadPolicyCount > 9 ? '9+' : unreadPolicyCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? '라이트 모드로 전환' : '다크 모드로 전환'}
            title={isDark ? '라이트 모드로 전환' : '다크 모드로 전환'}
            className="apple-pressable flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-0 bg-transparent p-0"
            style={{ color: 'var(--apple-label-primary)' }}
          >
            {isDark ? (
              <Sun size={19} strokeWidth={1.6} aria-hidden="true" />
            ) : (
              <Moon size={19} strokeWidth={1.6} aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="설정"
            title="설정"
            className="apple-pressable flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-0 bg-transparent p-0"
            style={{ color: 'var(--apple-label-primary)' }}
          >
            <Settings size={20} strokeWidth={1.6} aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>
  );
}
