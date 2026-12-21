import { BottomTabBar } from './components/BottomTabBar';
import { HeaderBar } from './components/HeaderBar';
import { LoginGate } from './components/LoginGate';
import { PolicyRadarSheet } from './components/PolicyRadarSheet';
import { ReauthSheet } from './components/ReauthSheet';
import { SettingsSheet } from './components/SettingsSheet';
import { LaunchCurtain } from './components/shared/LaunchCurtain';
import { OfflineIndicator } from './components/shared/OfflineIndicator';
import { Tab1Briefing } from './components/Tab1Briefing';
import { Tab2Listings } from './components/Tab2Listings';
import { Tab3Simulator } from './components/Tab3Simulator';
import { Tab4Execution } from './components/Tab4Execution';
import { IS_DEV_SANDBOX_ALLOWED } from './config/env';
import { useDashboardController } from './hooks/useDashboardController';
import { useThemeMode } from './hooks/useThemeMode';
import type { AssetProfile } from './types/domain';
import { nowKstIso } from './utils/format';

function DashboardSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-label="데이터 불러오는 중" aria-busy="true">
      <div className="skeleton h-11 w-full" />
      <div className="skeleton h-32 w-full" />
      <div className="skeleton h-64 w-full" />
      <div className="skeleton h-48 w-full" />
    </div>
  );
}

export default function App() {
  const c = useDashboardController();
  const { theme, toggleTheme } = useThemeMode();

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
            userLabel={c.bootstrap?.currentUser.displayLabel ?? '사용자'}
            revision={c.bootstrap?.appState.revision ?? 1}
            updatedAtKst={c.bootstrap?.appState.updatedAt ?? nowKstIso()}
            isOfflineReadOnly={c.isOfflineReadOnly}
            isDevSandbox={c.isDevSandbox}
            theme={theme}
            onToggleTheme={toggleTheme}
            onOpenSettings={() => c.setSettingsOpen(true)}
          />

          <OfflineIndicator />

          <main
            className="mx-auto w-full max-w-[680px] px-4 pt-4"
            style={{ paddingBottom: 'calc(5.25rem + env(safe-area-inset-bottom))' }}
          >
            {!c.bootstrap || !c.draftProfile || !c.draftLoanConfig ? (
              <DashboardSkeleton />
            ) : (
              <div key={c.activeTab} className="apple-tab-panel w-full min-w-0">
                {c.activeTab === 'briefing' ? (
                  <Tab1Briefing
                    assetProfile={c.draftProfile}
                    loanConfig={c.draftLoanConfig}
                    ruleConfig={c.bootstrap.ruleConfig}
                    listings={c.bootstrap.listings}
                    syncStatus={c.bootstrap.syncStatus}
                    deltaBriefing={c.bootstrap.deltaBriefing}
                    manualForeon59Manwon={c.manualForeon59Manwon}
                    manualForeon84Manwon={c.manualForeon84Manwon}
                    isOfflineReadOnly={c.isOfflineReadOnly}
                    onAcknowledgeBriefing={c.handleAcknowledgeBriefing}
                    onGoToSimulator={() => c.setActiveTab('simulator')}
                    onGoToListings={() => c.setActiveTab('listings')}
                    onOpenPolicyRadar={() => c.setPolicyRadarOpen(true)}
                  />
                ) : c.activeTab === 'listings' ? (
                  <Tab2Listings
                    assetProfile={c.draftProfile}
                    deltaBriefing={c.bootstrap.deltaBriefing}
                    listings={c.bootstrap.listings}
                    syncStatus={c.bootstrap.syncStatus}
                    benchmarkPrices={c.bootstrap.appState.benchmarkPrices}
                    isOfflineReadOnly={c.isOfflineReadOnly}
                    onCreateListing={c.handleCreateListing}
                    onUpdateListing={c.handleUpdateListing}
                    onApplyToSimulator={(listing) => {
                      c.setAppliedListing(listing);
                      c.setActiveTab('simulator');
                      c.showToast(`대입됨: ${listing.building} ${listing.areaM2}㎡`);
                    }}
                    onSaveBenchmarkPrices={(benchmarkPrices) =>
                      c.handleSaveAppStateSlice({ benchmarkPrices }, '비교군 벤치마크 시세 저장')
                    }
                  />
                ) : c.activeTab === 'simulator' ? (
                  <Tab3Simulator
                    draftProfile={c.draftProfile}
                    draftLoanConfig={c.draftLoanConfig}
                    ruleConfig={c.bootstrap.ruleConfig}
                    listings={c.bootstrap.listings}
                    deltaBriefing={c.bootstrap.deltaBriefing}
                    appliedListing={c.appliedListing}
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
                        `최신 공유값(v${c.revisionConflict.currentRevision})을 불러왔습니다.`
                      );
                    }}
                    onResolveConflictOverwrite={async () => {
                      if (!c.revisionConflict) return;
                      await c.executeSaveSharedState(c.revisionConflict.currentRevision);
                    }}
                    onDismissConflict={() => c.setRevisionConflict(null)}
                    onOpenPolicyRadar={() => c.setPolicyRadarOpen(true)}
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
                  />
                )}
              </div>
            )}
          </main>

          <BottomTabBar activeTab={c.activeTab} onSelectTab={c.setActiveTab} />

          {c.bootstrap && (
            <PolicyRadarSheet
              open={c.policyRadarOpen}
              onClose={() => c.setPolicyRadarOpen(false)}
              currentUser={c.bootstrap.currentUser}
              ruleConfig={c.bootstrap.ruleConfig}
              ruleHistory={c.bootstrap.ruleHistory}
              policyAlerts={c.bootstrap.policyAlerts}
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
              onCacheStateChanged={(msg) => c.showToast(msg)}
            />
          )}

          <ReauthSheet
            open={c.showReauthSheet}
            onReauthenticated={c.handleReauthenticated}
            onCancel={() => {
              c.setShowReauthSheet(false);
              c.showToast('편집 상태와 오프라인 캐시가 메모리에 보존되었습니다.');
            }}
            onFullLogout={() =>
              c.wipeAllLocalData('로그아웃되었습니다. 모든 로컬 데이터를 영구 파기했습니다.')
            }
          />

          <div
            aria-live="polite"
            aria-atomic="true"
            className="pointer-events-none fixed left-4 right-4 z-40 flex justify-center"
            style={{
              bottom:
                c.activeTab === 'simulator' && c.isDirty
                  ? 'calc(8.25rem + env(safe-area-inset-bottom))'
                  : 'calc(4.75rem + env(safe-area-inset-bottom))',
            }}
          >
            {c.toastMessage && (
              <div
                className="rounded-full px-4 py-2 font-medium text-white shadow-lg"
                style={{
                  background: 'rgba(28, 28, 30, 0.92)',
                  fontSize: 'var(--text-caption)',
                }}
              >
                {c.toastMessage}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
