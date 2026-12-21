import { Moon, Settings, Sun, WifiOff } from 'lucide-react';
import { IS_DEV_SANDBOX_ALLOWED } from '../config/env';
import type { ThemeMode } from '../hooks/useThemeMode';
import { formatSpouseName } from '../utils/format';

interface HeaderBarProps {
  userLabel: string;
  revision: number;
  updatedAtKst: string;
  isOfflineReadOnly: boolean;
  isDevSandbox: boolean;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onOpenSettings: () => void;
}

export function HeaderBar({
  userLabel,
  revision,
  isOfflineReadOnly,
  isDevSandbox,
  theme,
  onToggleTheme,
  onOpenSettings,
}: HeaderBarProps) {
  const isDark = theme === 'dark';

  return (
    <header className="apple-header-bar sticky top-0 z-30 w-full">
      <div className="mx-auto flex w-full max-w-[680px] items-center justify-between gap-3 px-4 py-2">
        <div className="flex min-w-0 items-baseline gap-2">
          <h1
            className="m-0 truncate font-bold"
            style={{
              fontSize: '1.125rem',
              letterSpacing: '-0.025em',
              lineHeight: 1.25,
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
                오프라인
              </span>
            ) : IS_DEV_SANDBOX_ALLOWED && isDevSandbox ? (
              <span style={{ color: 'var(--apple-blue-text)' }}>샌드박스 · v{revision}</span>
            ) : (
              `${formatSpouseName(userLabel)} · v${revision}`
            )}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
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
