import { useEffect, useState } from 'react';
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
  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      setIsScrolled(window.scrollY > 20);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const metaLine = isOfflineReadOnly ? (
    <span
      className="inline-flex items-center gap-1 font-medium"
      style={{ color: 'var(--apple-orange-text)' }}
    >
      <WifiOff size={11} strokeWidth={1.9} aria-hidden="true" />
      오프라인 읽기 전용
    </span>
  ) : IS_DEV_SANDBOX_ALLOWED && isDevSandbox ? (
    <span style={{ color: 'var(--apple-blue-text)' }}>
      고덕·포레온 · 샌드박스 · v{revision} · {relativeUpdated}
    </span>
  ) : (
    `고덕·포레온 · ${formatSpouseName(userLabel)} · v${revision} · ${relativeUpdated}`
  );

  return (
    <header
      className={`apple-header-bar sticky top-0 z-30 w-full ${isScrolled ? 'is-scrolled' : ''}`}
    >
      <div className="mx-auto flex w-full max-w-[680px] flex-col px-4 lg:max-w-[1040px]">
        {/* Top Row: Large Title (or compact title when scrolled) + iOS 26 Circular Glass Action Pills */}
        <div
          className="flex items-center justify-between gap-2 transition-all duration-200"
          style={{
            paddingTop: isScrolled ? '0.5rem' : '0.875rem',
            paddingBottom: isScrolled ? '0.5rem' : '0.375rem',
          }}
        >
          <div className="flex min-w-0 flex-col">
            <h1
              className="m-0 truncate font-bold transition-all duration-200"
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: isScrolled ? 'var(--ios-text-headline)' : 'var(--ios-text-large-title)',
                letterSpacing: isScrolled ? '-0.024em' : '-0.032em',
                lineHeight: isScrolled ? 1.24 : 1.15,
                color: 'var(--apple-label-primary)',
              }}
            >
              {TAB_TITLES[activeTab]}
            </h1>
            {!isScrolled && (
              <span
                className="mt-1 truncate"
                style={{
                  fontSize: '0.75rem',
                  color: 'var(--apple-label-tertiary)',
                  fontVariantNumeric: 'tabular-nums',
                  letterSpacing: '-0.01em',
                }}
              >
                {metaLine}
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {!isOfflineReadOnly && (
              <button
                type="button"
                onClick={onRefresh}
                disabled={isRefreshing}
                aria-label="최신 데이터 새로고침"
                title="최신 데이터 새로고침"
                className="apple-pressable apple-glass-icon-btn"
              >
                <span className="apple-glass-icon-circle">
                  <RefreshCw
                    size={16}
                    strokeWidth={1.85}
                    className={isRefreshing ? 'animate-spin' : ''}
                    aria-hidden="true"
                  />
                </span>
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
              <span className="apple-glass-icon-circle">
                <Bell size={17} strokeWidth={1.85} aria-hidden="true" />
              </span>
              {unreadPolicyCount > 0 && (
                <span
                  className="numeric absolute top-0.5 right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 font-bold text-white"
                  style={{
                    background: 'var(--apple-red-graphic)',
                    fontSize: '0.625rem',
                    lineHeight: 1,
                    boxShadow: '0 0 0 1.5px var(--apple-bg-grouped)',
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
              <span className="apple-glass-icon-circle">
                {isDark ? (
                  <Sun size={17} strokeWidth={1.85} aria-hidden="true" />
                ) : (
                  <Moon size={17} strokeWidth={1.85} aria-hidden="true" />
                )}
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="설정"
              title="설정"
              className="apple-pressable apple-glass-icon-btn"
            >
              <span className="apple-glass-icon-circle">
                <Settings size={17} strokeWidth={1.85} aria-hidden="true" />
              </span>
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
