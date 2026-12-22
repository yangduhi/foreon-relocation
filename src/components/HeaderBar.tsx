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
    let rafId = 0;
    const syncScroll = () => {
      rafId = 0;
      const y = window.scrollY;
      setIsScrolled((prev) => {
        // Hysteresis prevents rapid flip-flopping near the threshold on touch inertia
        if (!prev && y >= 34) return true;
        if (prev && y <= 18) return false;
        return prev;
      });
    };
    const onScroll = () => {
      if (rafId === 0) {
        rafId = window.requestAnimationFrame(syncScroll);
      }
    };
    syncScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
    };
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
    <>
      {/* Fixed-height sticky iOS 26 navigation bar (never resizes -> 0 layout thrash / 0 oscillation) */}
      <header
        className={`apple-header-bar sticky top-0 z-30 w-full ${isScrolled ? 'is-scrolled' : ''}`}
      >
        <div className="mx-auto flex h-[3.25rem] w-full max-w-[680px] items-center justify-between gap-2 px-4 lg:max-w-[1040px]">
          <span
            aria-hidden={!isScrolled}
            className={`apple-header-compact-title truncate font-bold ${isScrolled ? 'is-visible' : ''}`}
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: 'var(--ios-text-headline)',
              letterSpacing: '-0.024em',
              lineHeight: 1.24,
              color: 'var(--apple-label-primary)',
            }}
          >
            {TAB_TITLES[activeTab]}
          </span>

          <div className="apple-glass-pill-group shrink-0">
            {!isOfflineReadOnly && (
              <button
                type="button"
                onClick={onRefresh}
                disabled={isRefreshing}
                aria-label="최신 데이터 새로고침"
                title="최신 데이터 새로고침"
                className="apple-glass-pill-btn"
              >
                <RefreshCw
                  size={16}
                  strokeWidth={1.85}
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
              className="apple-glass-pill-btn relative"
            >
              <Bell size={17} strokeWidth={1.85} aria-hidden="true" />
              {unreadPolicyCount > 0 && (
                <span
                  className="numeric absolute top-0.5 right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 font-bold text-white"
                  style={{
                    background: 'var(--apple-red-graphic)',
                    fontSize: '0.625rem',
                    lineHeight: 1,
                    boxShadow: '0 0 0 1.5px var(--apple-bg-secondary)',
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
              className="apple-glass-pill-btn"
            >
              {isDark ? (
                <Sun size={17} strokeWidth={1.85} aria-hidden="true" />
              ) : (
                <Moon size={17} strokeWidth={1.85} aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="설정"
              title="설정"
              className="apple-glass-pill-btn"
            >
              <Settings size={17} strokeWidth={1.85} aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {/* Native iOS 26 Large Title in normal document flow (scrolls smoothly at native compositor fps) */}
      <div
        className={`apple-large-title-wrap mx-auto flex w-full max-w-[680px] flex-col px-4 pt-0.5 pb-1.5 lg:max-w-[1040px] ${
          isScrolled ? 'is-hidden' : ''
        }`}
      >
        <h1
          className="m-0 truncate font-bold"
          style={{
            fontFamily: 'var(--font-display)',
            fontSize: 'var(--ios-text-large-title)',
            letterSpacing: '-0.032em',
            lineHeight: 1.15,
            color: 'var(--apple-label-primary)',
          }}
        >
          {TAB_TITLES[activeTab]}
        </h1>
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
      </div>
    </>
  );
}
