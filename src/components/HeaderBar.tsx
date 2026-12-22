import { Bell, Moon, RefreshCw, Settings, Sun, WifiOff } from 'lucide-react';
import { IS_DEV_SANDBOX_ALLOWED } from '../config/env';
import type { ThemeMode } from '../hooks/useThemeMode';
import { formatRelativeKst, formatSpouseName } from '../utils/format';
import type { AppTabId } from './BottomTabBar';

const TAB_TITLES: Record<AppTabId, string> = {
  briefing: '현황',
  listings: '매물',
  trends: '동향',
  simulator: '자금·세금',
  execution: '실행',
};

interface HeaderBarProps {
  activeTab: AppTabId;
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
  activeTab,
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
        <div className="flex min-w-0 flex-col">
          <div className="flex items-baseline gap-2">
            <h1
              className="m-0 truncate font-bold"
              style={{
                fontSize: '1.25rem',
                letterSpacing: '-0.03em',
                lineHeight: 1.15,
                color: 'var(--apple-label-primary)',
              }}
            >
              {TAB_TITLES[activeTab]}
            </h1>
            <span
              className="shrink-0 font-medium"
              style={{
                fontSize: 'var(--text-caption)',
                color: 'var(--apple-label-tertiary)',
                letterSpacing: '-0.01em',
              }}
            >
              고덕·포레온
            </span>
          </div>
          <span
            className="truncate"
            style={{
              fontSize: '0.6875rem',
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
              className="apple-pressable apple-glass-icon-btn"
            >
              <RefreshCw
                size={18}
                strokeWidth={1.65}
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
            className="apple-pressable apple-glass-icon-btn relative"
          >
            <Bell size={19} strokeWidth={1.65} aria-hidden="true" />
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
            className="apple-pressable apple-glass-icon-btn"
          >
            {isDark ? (
              <Sun size={19} strokeWidth={1.65} aria-hidden="true" />
            ) : (
              <Moon size={19} strokeWidth={1.65} aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="설정"
            title="설정"
            className="apple-pressable apple-glass-icon-btn"
          >
            <Settings size={19} strokeWidth={1.65} aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>
  );
}
