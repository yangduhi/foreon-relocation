import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { type AppTabId, BottomTabBar } from './components/BottomTabBar';
import { HeaderBar } from './components/HeaderBar';
import { LoginGate } from './components/LoginGate';
import { PolicyRadarSheet } from './components/PolicyRadarSheet';
import { ReauthSheet } from './components/ReauthSheet';
import { SettingsSheet } from './components/SettingsSheet';
import { LaunchCurtain } from './components/shared/LaunchCurtain';
import { OfflineIndicator } from './components/shared/OfflineIndicator';
import { ToastHost } from './components/shared/ToastHost';
import { Tab1Briefing } from './components/Tab1Briefing';
import { Tab2Listings } from './components/Tab2Listings';
import { Tab3Simulator } from './components/Tab3Simulator';
import { Tab4Execution } from './components/Tab4Execution';
import { TabTrends } from './components/TabTrends';
import { IS_DEV_SANDBOX_ALLOWED } from './config/env';
import { useDashboardController } from './hooks/useDashboardController';
import { useThemeMode } from './hooks/useThemeMode';
import type { AssetProfile } from './types/domain';
import { nowKstIso } from './utils/format';
import { triggerHaptic } from './utils/haptics';
import { computeListingSignals } from './utils/listingSignals';

type TabId = AppTabId;

const TAB_ORDER: readonly TabId[] = ['briefing', 'listings', 'trends', 'simulator', 'execution'];
const PULL_REFRESH_THRESHOLD_PX = 72;
const SWIPE_TAB_MIN_PX = 56;
const SWIPE_TAB_FLICK_PX = 32;
const SWIPE_TAB_FLICK_VELOCITY = 0.35;

function shouldIgnoreHorizontalSwipe(target: EventTarget | null, boundary: HTMLElement | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (
    target.closest(
      'input, textarea, select, [contenteditable="true"], [role="slider"], [data-no-tab-swipe]'
    )
  ) {
    return true;
  }
  let el: HTMLElement | null = target;
  while (el && el !== boundary) {
    const style = window.getComputedStyle(el);
    const overflowX = style.overflowX;
    if (
      (overflowX === 'auto' || overflowX === 'scroll') &&
      el.scrollWidth > el.clientWidth + 4
    ) {
      return true;
    }
    el = el.parentElement;
  }
  return false;
}

// #8 Tab-specific skeleton layouts
function DashboardSkeleton({ tab }: { tab: TabId }) {
  if (tab === 'listings') {
    return (
      <div className="flex flex-col gap-3" aria-label="매물 불러오는 중" aria-busy="true">
        <div className="flex gap-2">
          <div className="skeleton h-10 w-24 rounded-full" />
          <div className="skeleton h-10 w-24 rounded-full" />
          <div className="skeleton h-10 w-24 rounded-full" />
        </div>
        <div className="skeleton h-11 w-full rounded-[0.625rem]" />
        <div className="skeleton h-36 w-full rounded-[var(--radius-card)]" />
        <div className="skeleton h-36 w-full rounded-[var(--radius-card)]" />
      </div>
    );
  }
  if (tab === 'trends') {
    return (
      <div className="flex flex-col gap-4" aria-label="동향 불러오는 중" aria-busy="true">
        <div className="skeleton h-11 w-full rounded-[1rem]" />
        <div className="skeleton h-44 w-full rounded-[var(--radius-card)]" />
        <div className="skeleton h-52 w-full rounded-[var(--radius-card)]" />
      </div>
    );
  }
  if (tab === 'simulator') {
    return (
      <div className="flex flex-col gap-4" aria-label="계산기 불러오는 중" aria-busy="true">
        <div className="skeleton h-10 w-full rounded-[0.625rem]" />
        <div className="skeleton h-48 w-full rounded-[var(--radius-card)]" />
        <div className="skeleton h-32 w-full rounded-[var(--radius-card)]" />
        <div className="skeleton h-44 w-full rounded-[var(--radius-card)]" />
      </div>
    );
  }
  if (tab === 'execution') {
    return (
      <div className="flex flex-col gap-4" aria-label="실행 보드 불러오는 중" aria-busy="true">
        <div className="skeleton h-20 w-full rounded-[var(--radius-card)]" />
        <div className="skeleton h-52 w-full rounded-[var(--radius-card)]" />
        <div className="skeleton h-40 w-full rounded-[var(--radius-card)]" />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4" aria-label="브리핑 불러오는 중" aria-busy="true">
      <div className="skeleton h-52 w-full rounded-[var(--radius-card)]" />
      <div className="skeleton h-24 w-full rounded-[var(--radius-card)]" />
      <div className="skeleton h-44 w-full rounded-[var(--radius-card)]" />
    </div>
  );
}

export default function App() {
  const c = useDashboardController();
  const { theme, toggleTheme } = useThemeMode();

  // #4 Per-tab scroll position memory
  const scrollPositionsRef = useRef<Record<TabId, number>>({
    briefing: 0,
    listings: 0,
    trends: 0,
    simulator: 0,
    execution: 0,
  });

  // #18 Ref for Tab 2 search shortcut ('/')
  const listingsSearchRef = useRef<HTMLInputElement | null>(null);

  // #10 Pull-to-refresh & horizontal swipe tab navigation state
  const pullStartYRef = useRef<number | null>(null);
  const [pullOffset, setPullOffset] = useState(0);
  const swipeStartRef = useRef<{
    x: number;
    y: number;
    time: number;
    locked: 'none' | 'horizontal' | 'vertical';
  } | null>(null);
  const [swipeDragX, setSwipeDragX] = useState(0);
  const [tabSlideDir, setTabSlideDir] = useState<'none' | 'left' | 'right'>('none');

  const handleSelectTab = useCallback(
    (nextTab: TabId, slideDir: 'none' | 'left' | 'right' = 'none') => {
      if (nextTab === c.activeTab) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      setTabSlideDir(slideDir);
      scrollPositionsRef.current[c.activeTab] = window.scrollY;
      c.setActiveTab(nextTab);
      const targetY = scrollPositionsRef.current[nextTab] ?? 0;
      window.requestAnimationFrame(() => {
        window.scrollTo({ top: targetY, behavior: 'auto' });
      });
    },
    [c]
  );

  // #18 Desktop keyboard shortcuts (1-4 tabs, / search Tab 2, Ctrl/Cmd+S save simulator)
  useEffect(() => {
    if (c.sessionMode === 'UNAUTH') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      // Ctrl/Cmd + S to save simulator draft
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        if (
          c.activeTab === 'simulator' &&
          c.isDirty &&
          !c.isSaving &&
          !c.isOfflineReadOnly &&
          c.bootstrap
        ) {
          e.preventDefault();
          void c.executeSaveSharedState(c.bootstrap.appState.revision);
        }
        return;
      }

      if (isEditable || e.metaKey || e.ctrlKey || e.altKey) return;
      if (c.policyRadarOpen || c.settingsOpen || c.showReauthSheet) return;

      if (e.key === '1') {
        e.preventDefault();
        handleSelectTab('briefing');
      } else if (e.key === '2') {
        e.preventDefault();
        handleSelectTab('listings');
      } else if (e.key === '3') {
        e.preventDefault();
        handleSelectTab('trends');
      } else if (e.key === '4') {
        e.preventDefault();
        handleSelectTab('simulator');
      } else if (e.key === '5') {
        e.preventDefault();
        handleSelectTab('execution');
      } else if (e.key === '/') {
        e.preventDefault();
        if (c.activeTab !== 'listings') {
          handleSelectTab('listings');
        }
        window.setTimeout(() => {
          listingsSearchRef.current?.focus();
        }, 60);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [c, handleSelectTab]);

  // #2 Unread policy alerts count
  const unreadPolicyCount = useMemo(() => {
    if (!c.bootstrap) return 0;
    const userHash = c.bootstrap.currentUser.userHash;
    return c.bootstrap.policyAlerts.filter((a) => !a.acknowledgedHashes.includes(userHash)).length;
  }, [c.bootstrap]);

  // #3 Bottom tab bar badges
  const tabBadges = useMemo(() => {
    if (!c.bootstrap) return undefined;
    const db = c.bootstrap.deltaBriefing;
    const briefingUnread =
      db.newListingsCount > 0 ||
      db.priceDropCount > 0 ||
      db.soldOrRemovedCount > 0 ||
      db.newRealDealsCount > 0;
    const urgentChecklistCount = c.bootstrap.checklist
      .filter((item) => !item.completed && Boolean(item.dueDate))
      .filter((item) => {
        const diffMs = new Date(`${item.dueDate}T00:00:00+09:00`).getTime() - Date.now();
        return diffMs <= 7 * 86_400_000;
      }).length;
    const signals7d = computeListingSignals({
      listings: c.bootstrap.listings,
      windowDays: 7,
      segment: 'ALL',
    });
    return {
      briefingUnread,
      trendsHasSignals:
        signals7d.counts.priceDrop > 0 || signals7d.counts.suspectedSold > 0,
      simulatorDirty: c.isDirty,
      executionUrgentCount: urgentChecklistCount,
    };
  }, [c.bootstrap, c.isDirty]);

  // #10 Pull-to-refresh & horizontal swipe tab handlers
  const handleTouchStart = (e: React.TouchEvent<HTMLElement>) => {
    if (e.touches.length !== 1) {
      pullStartYRef.current = null;
      swipeStartRef.current = null;
      return;
    }
    const touch = e.touches[0];
    const hasOpenModal =
      c.policyRadarOpen ||
      c.settingsOpen ||
      c.showReauthSheet ||
      Boolean(document.querySelector('[role="dialog"]'));

    if (!hasOpenModal && !shouldIgnoreHorizontalSwipe(e.target, e.currentTarget)) {
      swipeStartRef.current = {
        x: touch.clientX,
        y: touch.clientY,
        time: performance.now(),
        locked: 'none',
      };
    } else {
      swipeStartRef.current = null;
    }

    if (c.isOfflineReadOnly || c.isRefreshing || window.scrollY > 2) {
      pullStartYRef.current = null;
      return;
    }
    pullStartYRef.current = touch.clientY;
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLElement>) => {
    if (e.touches.length !== 1) return;
    const touch = e.touches[0];

    const swipe = swipeStartRef.current;
    if (swipe) {
      const dx = touch.clientX - swipe.x;
      const dy = touch.clientY - swipe.y;
      if (swipe.locked === 'none' && Math.hypot(dx, dy) >= 10) {
        if (Math.abs(dx) > Math.abs(dy) * 1.35) {
          swipe.locked = 'horizontal';
          pullStartYRef.current = null;
          setPullOffset(0);
        } else {
          swipe.locked = 'vertical';
        }
      }
      if (swipe.locked === 'horizontal') {
        const idx = TAB_ORDER.indexOf(c.activeTab);
        const canGoNext = dx < 0 && idx < TAB_ORDER.length - 1;
        const canGoPrev = dx > 0 && idx > 0;
        const damped =
          canGoNext || canGoPrev
            ? Math.max(-72, Math.min(72, dx * 0.36))
            : Math.max(-24, Math.min(24, dx * 0.14));
        setSwipeDragX(damped);
        return;
      }
    }

    if (pullStartYRef.current === null) return;
    const delta = touch.clientY - pullStartYRef.current;
    if (delta > 0 && window.scrollY <= 2) {
      setPullOffset(Math.min(104, delta * 0.55));
    } else {
      setPullOffset(0);
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLElement>) => {
    const swipe = swipeStartRef.current;
    swipeStartRef.current = null;
    setSwipeDragX(0);

    if (swipe && swipe.locked === 'horizontal') {
      const endTouch = e.changedTouches[0];
      if (endTouch) {
        const dx = endTouch.clientX - swipe.x;
        const elapsed = Math.max(1, performance.now() - swipe.time);
        const velocity = Math.abs(dx) / elapsed;
        const passedThreshold =
          Math.abs(dx) >= SWIPE_TAB_MIN_PX ||
          (Math.abs(dx) >= SWIPE_TAB_FLICK_PX && velocity >= SWIPE_TAB_FLICK_VELOCITY);
        if (passedThreshold) {
          const idx = TAB_ORDER.indexOf(c.activeTab);
          if (dx < 0 && idx < TAB_ORDER.length - 1) {
            triggerHaptic('light');
            handleSelectTab(TAB_ORDER[idx + 1], 'left');
          } else if (dx > 0 && idx > 0) {
            triggerHaptic('light');
            handleSelectTab(TAB_ORDER[idx - 1], 'right');
          }
        }
      }
      pullStartYRef.current = null;
      setPullOffset(0);
      return;
    }

    if (pullStartYRef.current === null) return;
    const shouldRefresh = pullOffset >= PULL_REFRESH_THRESHOLD_PX;
    pullStartYRef.current = null;
    setPullOffset(0);
    if (shouldRefresh && !c.isOfflineReadOnly && !c.isRefreshing) {
      triggerHaptic('medium');
      void c.handleRefreshBootstrap();
    }
  };

  return (
    <>
      <LaunchCurtain />

      {c.sessionMode === 'UNAUTH' ? (
        <LoginGate
          onGoogleCredential={c.handleGoogleCredential}
          onCancelAuth={c.handleCancelAuth}
          onUnlockWithPin={c.handleUnlockWithPin}
          onEnterDevSandbox={IS_DEV_SANDBOX_ALLOWED ? c.handleEnterDevSandbox : undefined}
          authErrorMessage={c.authErrorMessage}
          authLoading={c.authLoading}
          isExiting={c.loginExiting}
          autoLoginEnabled={c.autoLoginEnabled}
        />
      ) : (
        <div className="min-h-[100dvh]" style={{ background: 'var(--apple-bg-grouped)' }}>
          <HeaderBar
            activeTab={c.activeTab}
            userLabel={c.bootstrap?.currentUser.displayLabel ?? '사용자'}
            revision={c.bootstrap?.appState.revision ?? 1}
            updatedAtKst={c.bootstrap?.appState.updatedAt ?? nowKstIso()}
            isOfflineReadOnly={c.isOfflineReadOnly}
            isDevSandbox={c.isDevSandbox}
            isRefreshing={c.isRefreshing}
            unreadPolicyCount={unreadPolicyCount}
            theme={theme}
            onRefresh={() => void c.handleRefreshBootstrap()}
            onOpenPolicyRadar={() => c.setPolicyRadarOpen(true)}
            onToggleTheme={toggleTheme}
            onOpenSettings={() => c.setSettingsOpen(true)}
          />

          <OfflineIndicator isOfflineReadOnly={c.isOfflineReadOnly} />

          {/* #10 Pull-to-refresh indicator */}
          {pullOffset > 10 && (
            <div
              className="flex items-center justify-center gap-1.5 overflow-hidden transition-all"
              style={{
                height: `${Math.round(pullOffset * 0.65)}px`,
                color:
                  pullOffset >= PULL_REFRESH_THRESHOLD_PX
                    ? 'var(--apple-blue-text)'
                    : 'var(--apple-label-tertiary)',
                fontSize: 'var(--text-caption)',
              }}
              aria-hidden="true"
            >
              <RefreshCw
                size={14}
                strokeWidth={1.75}
                style={{
                  transform: `rotate(${Math.min(180, pullOffset * 2.2)}deg)`,
                }}
              />
              <span>
                {pullOffset >= PULL_REFRESH_THRESHOLD_PX
                  ? '놓아서 새로고침'
                  : '당겨서 새로고침'}
              </span>
            </div>
          )}

          <main
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            onTouchCancel={handleTouchEnd}
            className="mx-auto w-full max-w-[680px] px-4 pt-2 lg:max-w-[1040px]"
            style={{ paddingBottom: 'calc(6.75rem + env(safe-area-inset-bottom))' }}
          >
            {!c.bootstrap || !c.draftProfile || !c.draftLoanConfig ? (
              <DashboardSkeleton tab={c.activeTab} />
            ) : (
              <div
                key={c.activeTab}
                className={`apple-tab-panel w-full min-w-0 ${
                  tabSlideDir === 'left'
                    ? 'is-slide-left'
                    : tabSlideDir === 'right'
                      ? 'is-slide-right'
                      : ''
                }`}
                style={{
                  transform: swipeDragX !== 0 ? `translate3d(${swipeDragX}px, 0, 0)` : undefined,
                  transition: swipeDragX !== 0 ? 'none' : 'transform 220ms var(--ios-spring)',
                }}
              >
                {c.activeTab === 'briefing' ? (
                  <Tab1Briefing
                    assetProfile={c.draftProfile}
                    loanConfig={c.draftLoanConfig}
                    ruleConfig={c.bootstrap.ruleConfig}
                    listings={c.bootstrap.listings}
                    syncStatus={c.bootstrap.syncStatus}
                    deltaBriefing={c.bootstrap.deltaBriefing}
                    timelineDates={c.bootstrap.appState.timelineDates}
                    checklist={c.bootstrap.checklist}
                    docBoard={c.bootstrap.appState.docBoard}
                    policyAlerts={c.bootstrap.policyAlerts}
                    currentUserHash={c.bootstrap.currentUser.userHash}
                    briefingCheckedMeta={c.briefingCheckedMeta}
                    manualForeon59Manwon={c.manualForeon59Manwon}
                    manualForeon84Manwon={c.manualForeon84Manwon}
                    isOfflineReadOnly={c.isOfflineReadOnly}
                    onAcknowledgeBriefing={c.handleAcknowledgeBriefing}
                    onGoToSimulator={(unit) => {
                      if (unit) c.setSimulatorInitialUnit(unit);
                      handleSelectTab('simulator');
                    }}
                    onApplyToSimulator={(listing) => {
                      c.setAppliedListing(listing);
                      handleSelectTab('simulator');
                      c.showToast(`대입됨: ${listing.building} ${listing.areaM2}㎡`, {
                        severity: 'success',
                      });
                    }}
                    onGoToListings={() => handleSelectTab('listings')}
                    onGoToExecution={() => handleSelectTab('execution')}
                    onOpenPolicyRadar={() => c.setPolicyRadarOpen(true)}
                    onJumpToTab={handleSelectTab}
                    onNotifyToast={(msg) => c.showToast(msg, { severity: 'success' })}
                  />
                ) : c.activeTab === 'listings' ? (
                  <Tab2Listings
                    assetProfile={c.draftProfile}
                    loanConfig={c.draftLoanConfig}
                    ruleConfig={c.bootstrap.ruleConfig}
                    deltaBriefing={c.bootstrap.deltaBriefing}
                    listings={c.bootstrap.listings}
                    syncStatus={c.bootstrap.syncStatus}
                    benchmarkPrices={c.bootstrap.appState.benchmarkPrices}
                    isOfflineReadOnly={c.isOfflineReadOnly}
                    searchInputRef={listingsSearchRef}
                    onCreateListing={c.handleCreateListing}
                    onUpdateListing={c.handleUpdateListing}
                    onApplyToSimulator={(listing) => {
                      c.setAppliedListing(listing);
                      handleSelectTab('simulator');
                      c.showToast(`대입됨: ${listing.building} ${listing.areaM2}㎡`, {
                        severity: 'success',
                      });
                    }}
                    onSaveBenchmarkPrices={(benchmarkPrices) =>
                      c.handleSaveAppStateSlice({ benchmarkPrices }, '비교군 벤치마크 시세 저장')
                    }
                    onShowToast={c.showToast}
                  />
                ) : c.activeTab === 'trends' ? (
                  <TabTrends
                    listings={c.bootstrap.listings}
                    onApplyToSimulator={(listing) => {
                      c.setAppliedListing(listing);
                      handleSelectTab('simulator');
                      c.showToast(`대입됨: ${listing.building} ${listing.areaM2}㎡`, {
                        severity: 'success',
                      });
                    }}
                  />
                ) : c.activeTab === 'simulator' ? (
                  <Tab3Simulator
                    draftProfile={c.draftProfile}
                    draftLoanConfig={c.draftLoanConfig}
                    savedProfile={c.bootstrap.appState.assetProfile}
                    savedLoanConfig={c.bootstrap.appState.loanConfig}
                    ruleConfig={c.bootstrap.ruleConfig}
                    listings={c.bootstrap.listings}
                    deltaBriefing={c.bootstrap.deltaBriefing}
                    appliedListing={c.appliedListing}
                    initialUnit={c.simulatorInitialUnit}
                    manualForeon59Manwon={c.manualForeon59Manwon}
                    manualForeon84Manwon={c.manualForeon84Manwon}
                    isDirty={c.isDirty}
                    isSaving={c.isSaving}
                    isOfflineReadOnly={c.isOfflineReadOnly}
                    revisionConflict={c.revisionConflict}
                    onChangeProfile={(patch) => {
                      c.setDraftProfile((prev) => (prev ? { ...prev, ...patch } : prev));
                      c.setIsDirty(true);
                    }}
                    onChangeLoanConfig={(patch) => {
                      c.setDraftLoanConfig((prev) => (prev ? { ...prev, ...patch } : prev));
                      c.setIsDirty(true);
                    }}
                    onChangeManualForeon59={(val) => c.setManualForeon59Manwon(val)}
                    onChangeManualForeon84={(val) => c.setManualForeon84Manwon(val)}
                    onClearAppliedListing={() => {
                      c.setAppliedListing(null);
                      c.showToast('대입 매물이 해제되었습니다.');
                    }}
                    onDiscardChanges={() => {
                      c.setDraftProfile(c.bootstrap!.appState.assetProfile);
                      c.setDraftLoanConfig(c.bootstrap!.appState.loanConfig);
                      c.setIsDirty(false);
                      c.showToast('공유 기준값으로 복원했습니다.');
                    }}
                    onSaveSharedState={() =>
                      c.executeSaveSharedState(c.bootstrap!.appState.revision)
                    }
                    onResolveConflictLoadLatest={() => {
                      if (!c.revisionConflict) return;
                      c.syncBootstrapIntoState(
                        { ...c.bootstrap!, appState: c.revisionConflict.latestAppState },
                        true
                      );
                      c.setRevisionConflict(null);
                      c.showToast(
                        `최신 공유값(v${c.revisionConflict.currentRevision})을 불러왔습니다.`,
                        { severity: 'info' }
                      );
                    }}
                    onResolveConflictOverwrite={async () => {
                      if (!c.revisionConflict) return;
                      await c.executeSaveSharedState(c.revisionConflict.currentRevision);
                    }}
                    onDismissConflict={() => c.setRevisionConflict(null)}
                    onOpenPolicyRadar={() => c.setPolicyRadarOpen(true)}
                    onNotifyToast={(msg) => c.showToast(msg, { severity: 'success' })}
                  />
                ) : (
                  <Tab4Execution
                    assetProfile={c.bootstrap.appState.assetProfile}
                    ruleConfig={c.bootstrap.ruleConfig}
                    timelineDates={c.bootstrap.appState.timelineDates}
                    checklist={c.bootstrap.checklist}
                    stockSchedule={c.bootstrap.appState.stockSchedule}
                    docBoard={c.bootstrap.appState.docBoard}
                    movingBudgetSheet={c.bootstrap.appState.movingBudgetSheet}
                    bankConsultLogs={c.bootstrap.appState.bankConsultLogs}
                    isOfflineReadOnly={c.isOfflineReadOnly}
                    onSaveTimelineDates={(timelineDates) =>
                      c.handleSaveAppStateSlice({ timelineDates }, '핵심 일정 저장')
                    }
                    onUpdateChecklistItem={c.handleUpdateChecklistItem}
                    onSaveStockSchedule={(stockSchedule) =>
                      c.handleSaveAppStateSlice({ stockSchedule }, '해외주식 분할매도 일정 저장')
                    }
                    onSaveDocBoard={(docBoard) =>
                      c.handleSaveAppStateSlice({ docBoard }, '허가 서류 준비 현황 저장')
                    }
                    onSaveMovingBudgetAndSync={(movingBudgetSheet, syncTotals) => {
                      if (syncTotals) {
                        const nextProfile: AssetProfile = {
                          ...c.bootstrap!.appState.assetProfile,
                          movingAndStorageManwon: syncTotals.movingAndStorageManwon,
                          interiorReserve59Manwon: syncTotals.interiorReserve59Manwon,
                          interiorReserve84Manwon: syncTotals.interiorReserve84Manwon,
                          updatedAt: nowKstIso(),
                          updatedByLabel: c.bootstrap!.currentUser.displayLabel,
                        };
                        return c.handleSaveAppStateSlice(
                          { movingBudgetSheet, assetProfile: nextProfile },
                          '이사·인테리어 예산이 공유 기준값에 즉시 반영되었습니다.',
                          true
                        );
                      }
                      return c.handleSaveAppStateSlice(
                        { movingBudgetSheet },
                        '이사·인테리어 예산표 저장'
                      );
                    }}
                    onSaveBankConsultLogs={(bankConsultLogs) =>
                      c.handleSaveAppStateSlice({ bankConsultLogs }, '은행 지점 상담 기록 저장')
                    }
                    onApplyBankQuote={(ratePct, rateType, bankName) => {
                      c.handleApplyBankQuote(ratePct, rateType, bankName);
                      handleSelectTab('simulator');
                    }}
                    onShowToast={c.showToast}
                  />
                )}
              </div>
            )}
          </main>

          <BottomTabBar
            activeTab={c.activeTab}
            badges={tabBadges}
            onSelectTab={handleSelectTab}
          />

          {c.bootstrap && (
            <PolicyRadarSheet
              open={c.policyRadarOpen}
              onClose={() => c.setPolicyRadarOpen(false)}
              currentUser={c.bootstrap.currentUser}
              ruleConfig={c.bootstrap.ruleConfig}
              ruleHistory={c.bootstrap.ruleHistory}
              policyAlerts={c.bootstrap.policyAlerts}
              assetProfile={c.draftProfile ?? c.bootstrap.appState.assetProfile}
              loanConfig={c.draftLoanConfig ?? c.bootstrap.appState.loanConfig}
              listings={c.bootstrap.listings}
              deltaBriefing={c.bootstrap.deltaBriefing}
              manualForeon59Manwon={c.manualForeon59Manwon}
              manualForeon84Manwon={c.manualForeon84Manwon}
              isOfflineReadOnly={c.isOfflineReadOnly}
              onAckAlert={c.handleAckPolicyAlert}
              onAckAllAlerts={c.handleAckAllPolicyAlerts}
              onApplyRuleConfig={c.handleApplyRuleConfig}
            />
          )}

          {c.bootstrap && (
            <SettingsSheet
              open={c.settingsOpen}
              onClose={() => c.setSettingsOpen(false)}
              bootstrapData={c.bootstrap}
              activityLog={c.bootstrap.activityLog}
              isOfflineReadOnly={c.isOfflineReadOnly}
              isDevSandbox={c.isDevSandbox}
              autoLoginEnabled={c.autoLoginEnabled}
              onLogoutAndWipe={() =>
                c.wipeAllLocalData(
                  '로그인이 해제되었습니다. 다음 방문 시 Google 로그인을 다시 진행해 주세요.',
                  true
                )
              }
              onCacheStateChanged={(msg) => c.showToast(msg, { severity: 'info' })}
              onRestoreAppState={async (patch, msg) => {
                await c.handleSaveAppStateSlice(patch, msg, true);
              }}
            />
          )}

          <ReauthSheet
            open={c.showReauthSheet}
            onReauthenticated={c.handleReauthenticated}
            onCancel={() => {
              c.setShowReauthSheet(false);
              c.showToast('편집 상태와 오프라인 캐시가 메모리에 보존되었습니다.', {
                severity: 'info',
              });
            }}
            onFullLogout={() =>
              c.wipeAllLocalData('로그아웃되었습니다. 모든 로컬 데이터를 영구 파기했습니다.')
            }
          />

          <ToastHost
            toast={c.toast}
            onDismiss={c.dismissToast}
            bottomOffset={
              c.activeTab === 'simulator' && c.isDirty
                ? 'calc(8.75rem + env(safe-area-inset-bottom))'
                : 'calc(5.25rem + env(safe-area-inset-bottom))'
            }
          />
        </div>
      )}
    </>
  );
}
