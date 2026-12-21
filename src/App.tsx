import { useCallback, useEffect, useRef, useState } from 'react';
import { BottomTabBar, type AppTabId } from './components/BottomTabBar';
import { HeaderBar } from './components/HeaderBar';
import { LoginGate } from './components/LoginGate';
import { PolicyRadarSheet } from './components/PolicyRadarSheet';
import { ReauthSheet } from './components/ReauthSheet';
import { SettingsSheet } from './components/SettingsSheet';
import { LaunchCurtain } from './components/shared/LaunchCurtain';
import { OfflineIndicator } from './components/shared/OfflineIndicator';
import { Tab1Briefing } from './components/Tab1Briefing';
import { Tab2Listings } from './components/Tab2Listings';
import { Tab3Simulator, type RevisionConflictState } from './components/Tab3Simulator';
import { Tab4Execution } from './components/Tab4Execution';
import { IS_DEV_SANDBOX_ALLOWED } from './config/env';
import {
  ApiHttpError,
  type CreateListingInput,
  createDevSandboxBootstrap,
  fetchBackupDump,
  fetchBootstrap,
  patchListing,
  postAckPolicyAlert,
  postApplyRuleConfig,
  postCheckBriefing,
  postListing,
  postRestoreDump,
  putAppState,
  putChecklistItem,
} from './services/apiClient';
import {
  clearRememberedSession,
  isAutoLoginEnabled,
  loadValidRememberedSession,
  saveRememberedSession,
} from './services/authSession';
import { disableGoogleAutoSelect } from './services/googleAuth';
import {
  refreshOfflineCacheSnapshot,
  unlockOfflineCacheWithPin,
  wipeAllOfflineCache,
} from './services/secureOfflineCache';
import type {
  AppStatePayload,
  AssetProfile,
  BootstrapResponse,
  ChecklistItem,
  FullDatabaseDump,
  ListingItem,
  LoanSimulationConfig,
  RuleConfig,
} from './types/domain';
import { computeGodeok74SummaryPrices } from './utils/baselinePrices';
import { nowKstIso } from './utils/format';
import { tryAutoOpenExternalBrowser } from './utils/inAppBrowser';

type SessionMode = 'UNAUTH' | 'AUTHENTICATED' | 'OFFLINE_UNLOCKED' | 'DEV_SANDBOX';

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

function recomputeBriefingFromListings(
  prev: BootstrapResponse['deltaBriefing'],
  listings: ListingItem[]
): BootstrapResponse['deltaBriefing'] {
  const active = listings.filter((l) => l.isActive);
  const godeokSummary = computeGodeok74SummaryPrices(listings);
  const foreon59 = active
    .filter(
      (l) =>
        l.complex === 'OLYMPIC_PARK_FOREON' &&
        l.areaM2 >= 57 &&
        l.areaM2 <= 62 &&
        l.occupancyStatus !== 'TENANT_BLOCKED'
    )
    .map((l) => l.priceManwon);
  const foreon84 = active
    .filter(
      (l) =>
        l.complex === 'OLYMPIC_PARK_FOREON' &&
        l.areaM2 >= 82 &&
        l.areaM2 <= 87 &&
        l.occupancyStatus !== 'TENANT_BLOCKED'
    )
    .map((l) => l.priceManwon);

  return {
    ...prev,
    godeok74LowestAskingManwon:
      godeokSummary.lowestAskingManwon > 0 ? godeokSummary.lowestAskingManwon : null,
    foreon59LowestLiveInManwon: foreon59.length > 0 ? Math.min(...foreon59) : null,
    foreon84LowestLiveInManwon: foreon84.length > 0 ? Math.min(...foreon84) : null,
  };
}

export default function App() {
  // Auth token kept strictly in JS memory (never written to localStorage/sessionStorage)
  const idTokenRef = useRef<string | null>(null);
  const authRequestSeqRef = useRef(0);
  const pendingRetryRef = useRef<((token: string) => Promise<void>) | null>(null);

  const [sessionMode, setSessionMode] = useState<SessionMode>('UNAUTH');
  const [loginExiting, setLoginExiting] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authErrorMessage, setAuthErrorMessage] = useState<string | null>(null);
  const [showReauthSheet, setShowReauthSheet] = useState(false);
  const [autoLoginEnabled, setAutoLoginEnabled] = useState<boolean>(() => isAutoLoginEnabled());
  const autoLoginAttemptedRef = useRef(false);

  const [bootstrap, setBootstrap] = useState<BootstrapResponse | null>(null);
  const [activeTab, setActiveTab] = useState<AppTabId>('briefing');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [policyRadarOpen, setPolicyRadarOpen] = useState(false);
  const [appliedListing, setAppliedListing] = useState<ListingItem | null>(null);

  // Draft simulation state separated from shared server state
  const [draftProfile, setDraftProfile] = useState<AssetProfile | null>(null);
  const [draftLoanConfig, setDraftLoanConfig] = useState<LoanSimulationConfig | null>(null);
  const [manualForeon59Manwon, setManualForeon59Manwon] = useState(0);
  const [manualForeon84Manwon, setManualForeon84Manwon] = useState(0);
  const [isDirty, setIsDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [revisionConflict, setRevisionConflict] = useState<RevisionConflictState | null>(null);

  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const id = window.setTimeout(() => setToastMessage(null), 3200);
    return () => window.clearTimeout(id);
  }, [toastMessage]);

  // Permanent wipe on 403, explicit 로그인 해제, or 3-strike PIN failure
  const wipeAllLocalData = useCallback((noticeMessage?: string, disableAutoLogin = true) => {
    idTokenRef.current = null;
    pendingRetryRef.current = null;
    clearRememberedSession(disableAutoLogin);
    if (disableAutoLogin) {
      setAutoLoginEnabled(false);
    }
    wipeAllOfflineCache();
    disableGoogleAutoSelect();
    setBootstrap(null);
    setDraftProfile(null);
    setDraftLoanConfig(null);
    setAppliedListing(null);
    setManualForeon59Manwon(0);
    setManualForeon84Manwon(0);
    setIsDirty(false);
    setRevisionConflict(null);
    setSettingsOpen(false);
    setPolicyRadarOpen(false);
    setShowReauthSheet(false);
    setSessionMode('UNAUTH');
    setAuthErrorMessage(noticeMessage ?? null);
  }, []);

  const syncBootstrapIntoState = useCallback((data: BootstrapResponse, resetDraft = true) => {
    setBootstrap(data);
    if (resetDraft) {
      setDraftProfile(data.appState.assetProfile);
      setDraftLoanConfig(data.appState.loanConfig);
      setIsDirty(false);
    }
    void refreshOfflineCacheSnapshot(data).catch(() => {
      // ignore if cache key not active
    });
  }, []);

  const appendSandboxLog = useCallback(
    (data: BootstrapResponse, actionType: string, summary: string): BootstrapResponse['activityLog'] => [
      {
        id: Date.now() + Math.floor(Math.random() * 1000),
        actorLabel: data.currentUser.displayLabel,
        actionType,
        summary,
        createdAtKst: nowKstIso(),
      },
      ...data.activityLog,
    ].slice(0, 50),
    []
  );

  // Unified API execution helper preserving 401/403 separation across all endpoints
  const runAuthedAction = useCallback(
    async (
      action: (token: string) => Promise<void>,
      tokenOverride?: string
    ): Promise<void> => {
      const token = tokenOverride ?? idTokenRef.current;
      if (!token) {
        pendingRetryRef.current = async (freshToken) => {
          await action(freshToken);
        };
        setShowReauthSheet(true);
        return;
      }
      try {
        await action(token);
      } catch (err) {
        if (err instanceof ApiHttpError && err.status === 401) {
          pendingRetryRef.current = async (freshToken) => {
            await action(freshToken);
          };
          setShowReauthSheet(true);
        } else if (err instanceof ApiHttpError && err.status === 403) {
          wipeAllLocalData('비인가 계정으로 확인되어 모든 로컬 데이터를 즉시 파기했습니다.');
        } else if (
          err instanceof ApiHttpError &&
          err.status === 409 &&
          err.latestAppState &&
          err.currentRevision != null
        ) {
          setRevisionConflict({
            currentRevision: err.currentRevision,
            latestAppState: err.latestAppState,
          });
        } else {
          showToast(
            err instanceof Error
              ? err.message
              : '요청을 저장하지 못했습니다. 네트워크 연결을 확인한 뒤 다시 시도해 주세요.'
          );
        }
      }
    },
    [showToast, wipeAllLocalData]
  );

  const transitionToSession = useCallback((nextMode: SessionMode, afterTransition?: () => void) => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setSessionMode(nextMode);
      afterTransition?.();
      return;
    }
    setLoginExiting(true);
    window.setTimeout(() => {
      setSessionMode(nextMode);
      setLoginExiting(false);
      afterTransition?.();
    }, 350);
  }, []);

  const handleCancelAuth = useCallback(() => {
    authRequestSeqRef.current += 1;
    idTokenRef.current = null;
    setAuthLoading(false);
    setAuthErrorMessage(null);
  }, []);

  const handleGoogleCredential = useCallback(
    async (idToken: string) => {
      const seq = ++authRequestSeqRef.current;
      idTokenRef.current = idToken;
      setAuthErrorMessage(null);
      setAuthLoading(true);
      try {
        const data = await fetchBootstrap(idToken);
        if (authRequestSeqRef.current !== seq) return;
        saveRememberedSession(idToken);
        setAutoLoginEnabled(true);
        syncBootstrapIntoState(data, true);
        transitionToSession('AUTHENTICATED');
      } catch (err) {
        if (authRequestSeqRef.current !== seq) return;
        if (err instanceof ApiHttpError && err.status === 403) {
          wipeAllLocalData('허용되지 않은 Google 계정입니다. 보안을 위해 로컬 데이터를 모두 파기했습니다.', true);
        } else if (err instanceof ApiHttpError && err.status === 401) {
          idTokenRef.current = null;
          clearRememberedSession(false);
          setAuthErrorMessage('로그인 세션이 만료되었습니다. Google로 다시 로그인해 주세요.');
        } else {
          setAuthErrorMessage(
            err instanceof Error
              ? err.message
              : '서버에 연결하지 못했습니다. 인터넷 상태를 확인하고 잠시 후 다시 시도해 주세요.'
          );
        }
      } finally {
        if (authRequestSeqRef.current === seq) {
          setAuthLoading(false);
        }
      }
    },
    [syncBootstrapIntoState, transitionToSession, wipeAllLocalData]
  );

  // Auto-open shared links in external Chrome/browser when opened from in-app browsers
  useEffect(() => {
    tryAutoOpenExternalBrowser();
  }, []);

  // Restore saved Google session automatically on launch when user has not signed out
  useEffect(() => {
    if (autoLoginAttemptedRef.current || sessionMode !== 'UNAUTH') return;
    autoLoginAttemptedRef.current = true;
    const savedToken = loadValidRememberedSession();
    if (savedToken) {
      void handleGoogleCredential(savedToken);
    }
  }, [handleGoogleCredential, sessionMode]);

  const handleUnlockWithPin = useCallback(
    async (pin: string) => {
      const result = await unlockOfflineCacheWithPin(pin);
      if (result.ok) {
        setBootstrap(result.data);
        setDraftProfile(result.data.appState.assetProfile);
        setDraftLoanConfig(result.data.appState.loanConfig);
        setIsDirty(false);
        setAuthErrorMessage(null);
        transitionToSession('OFFLINE_UNLOCKED', () => {
          showToast('오프라인 암호화 캐시를 읽기 전용으로 열었습니다.');
        });
        return { ok: true };
      }
      if (result.wiped) {
        wipeAllLocalData(result.message);
      }
      return { ok: false, message: result.message, wiped: result.wiped };
    },
    [showToast, transitionToSession, wipeAllLocalData]
  );

  const handleEnterDevSandbox = useCallback(() => {
    if (!IS_DEV_SANDBOX_ALLOWED) return;
    const data = createDevSandboxBootstrap();
    syncBootstrapIntoState(data, true);
    setAuthErrorMessage(null);
    transitionToSession('DEV_SANDBOX', () => {
      showToast('개발 샌드박스(0원 초기 상태)로 진입했습니다.');
    });
  }, [showToast, syncBootstrapIntoState, transitionToSession]);

  const handleReauthenticated = useCallback(
    async (newToken: string) => {
      idTokenRef.current = newToken;
      saveRememberedSession(newToken);
      setAutoLoginEnabled(true);
      setShowReauthSheet(false);
      showToast('세션이 갱신되었습니다.');
      const retry = pendingRetryRef.current;
      pendingRetryRef.current = null;
      if (retry) {
        await retry(newToken);
      }
    },
    [showToast]
  );

  const executeSaveSharedState = useCallback(
    async (expectedRevision: number, tokenOverride?: string) => {
      if (!bootstrap || !draftProfile || !draftLoanConfig) return;
      const patch: Partial<AppStatePayload> = {
        assetProfile: {
          ...draftProfile,
          updatedAt: nowKstIso(),
          updatedByLabel: bootstrap.currentUser.displayLabel,
        },
        loanConfig: draftLoanConfig,
      };

      if (IS_DEV_SANDBOX_ALLOWED && sessionMode === 'DEV_SANDBOX') {
        const nextTs = nowKstIso();
        const nextAppState = {
          ...bootstrap.appState,
          assetProfile: patch.assetProfile!,
          loanConfig: patch.loanConfig!,
          revision: bootstrap.appState.revision + 1,
          updatedAt: nextTs,
          updatedByLabel: bootstrap.currentUser.displayLabel,
        };
        const nextBootstrap: BootstrapResponse = {
          ...bootstrap,
          appState: nextAppState,
          activityLog: appendSandboxLog(
            bootstrap,
            'SAVE_STATE',
            `공유 기준값 저장 (v${nextAppState.revision})`
          ),
        };
        syncBootstrapIntoState(nextBootstrap, true);
        setRevisionConflict(null);
        showToast(`공유 기준값 저장 완료 (v${nextAppState.revision})`);
        return;
      }

      setIsSaving(true);
      try {
        await runAuthedAction(async (token) => {
          const res = await putAppState(token, expectedRevision, patch);
          syncBootstrapIntoState({ ...bootstrap, appState: res.appState }, true);
          setRevisionConflict(null);
          showToast(`공유 기준값 저장 완료 (v${res.revision})`);
        }, tokenOverride);
      } finally {
        setIsSaving(false);
      }
    },
    [
      appendSandboxLog,
      bootstrap,
      draftLoanConfig,
      draftProfile,
      runAuthedAction,
      sessionMode,
      showToast,
      syncBootstrapIntoState,
    ]
  );

  const handleSaveAppStateSlice = useCallback(
    async (patch: Partial<AppStatePayload>, toastText: string, syncDraftProfile = false) => {
      if (!bootstrap) return;
      if (IS_DEV_SANDBOX_ALLOWED && sessionMode === 'DEV_SANDBOX') {
        const nextTs = nowKstIso();
        const nextAppState = {
          ...bootstrap.appState,
          ...patch,
          revision: bootstrap.appState.revision + 1,
          updatedAt: nextTs,
          updatedByLabel: bootstrap.currentUser.displayLabel,
        };
        const nextBootstrap: BootstrapResponse = {
          ...bootstrap,
          appState: nextAppState,
          activityLog: appendSandboxLog(bootstrap, 'UPDATE_SLICE', `${toastText} (v${nextAppState.revision})`),
        };
        syncBootstrapIntoState(nextBootstrap, syncDraftProfile);
        if (syncDraftProfile && patch.assetProfile) {
          setDraftProfile(patch.assetProfile);
          setIsDirty(false);
        }
        showToast(toastText);
        return;
      }

      await runAuthedAction(async (token) => {
        const res = await putAppState(token, bootstrap.appState.revision, patch);
        syncBootstrapIntoState({ ...bootstrap, appState: res.appState }, syncDraftProfile);
        showToast(`${toastText} (v${res.revision})`);
      });
    },
    [appendSandboxLog, bootstrap, runAuthedAction, sessionMode, showToast, syncBootstrapIntoState]
  );

  const handleAcknowledgeBriefing = useCallback(async () => {
    if (!bootstrap) return;
    if (IS_DEV_SANDBOX_ALLOWED && sessionMode === 'DEV_SANDBOX') {
      const nextTs = nowKstIso();
      setBootstrap({
        ...bootstrap,
        deltaBriefing: {
          ...bootstrap.deltaBriefing,
          sinceKst: nextTs,
          headlines: ['지난 확인 이후 시세·정책 변동 없음'],
        },
        activityLog: appendSandboxLog(bootstrap, 'ACK_BRIEFING', '변동 브리핑 확인 완료'),
      });
      showToast('브리핑 확인 시각이 기록되었습니다.');
      return;
    }

    await runAuthedAction(async (token) => {
      const res = await postCheckBriefing(token);
      setBootstrap({
        ...bootstrap,
        deltaBriefing: {
          ...bootstrap.deltaBriefing,
          sinceKst: res.lastCheckedAtKst,
          headlines: ['지난 확인 이후 시세·정책 변동 없음'],
        },
      });
      showToast('브리핑 확인 완료');
    });
  }, [appendSandboxLog, bootstrap, runAuthedAction, sessionMode, showToast]);

  const handleCreateListing = useCallback(
    async (input: CreateListingInput) => {
      if (!bootstrap) return;
      if (IS_DEV_SANDBOX_ALLOWED && sessionMode === 'DEV_SANDBOX') {
        const ts = nowKstIso();
        const newItem: ListingItem = {
          ...input,
          id: `manual-${Date.now()}`,
          firstSeenAtKst: ts,
          observedAtKst: ts,
          priceHistory: [{ priceManwon: input.priceManwon, observedAtKst: ts }],
        };
        const nextListings = [newItem, ...bootstrap.listings];
        const nextBootstrap: BootstrapResponse = {
          ...bootstrap,
          listings: nextListings,
          deltaBriefing: {
            ...recomputeBriefingFromListings(bootstrap.deltaBriefing, nextListings),
            newListingsCount: bootstrap.deltaBriefing.newListingsCount + 1,
          },
          activityLog: appendSandboxLog(
            bootstrap,
            'CREATE_LISTING',
            `매물 수동 등록: ${newItem.building} ${newItem.areaM2}㎡`
          ),
        };
        syncBootstrapIntoState(nextBootstrap, false);
        showToast('매물이 등록되었습니다.');
        return;
      }

      await runAuthedAction(async (token) => {
        const res = await postListing(token, input);
        const nextListings = [res.item, ...bootstrap.listings];
        syncBootstrapIntoState(
          {
            ...bootstrap,
            listings: nextListings,
            deltaBriefing: recomputeBriefingFromListings(bootstrap.deltaBriefing, nextListings),
          },
          false
        );
        showToast('매물이 등록되었습니다.');
      });
    },
    [appendSandboxLog, bootstrap, runAuthedAction, sessionMode, showToast, syncBootstrapIntoState]
  );

  const handleUpdateListing = useCallback(
    async (
      id: string,
      patch: Partial<Pick<ListingItem, 'notes' | 'rating' | 'kbAssessedPriceManwon' | 'occupancyStatus' | 'isActive'>>
    ) => {
      if (!bootstrap) return;
      if (IS_DEV_SANDBOX_ALLOWED && sessionMode === 'DEV_SANDBOX') {
        const nextListings = bootstrap.listings.map((item) =>
          item.id === id ? { ...item, ...patch, observedAtKst: nowKstIso() } : item
        );
        syncBootstrapIntoState(
          {
            ...bootstrap,
            listings: nextListings,
            deltaBriefing: recomputeBriefingFromListings(bootstrap.deltaBriefing, nextListings),
            activityLog: appendSandboxLog(bootstrap, 'UPDATE_LISTING', '매물 별점·메모 수정'),
          },
          false
        );
        showToast('매물 정보가 저장되었습니다.');
        return;
      }

      const prevBootstrap = bootstrap;
      const optimisticListings = prevBootstrap.listings.map((item) =>
        item.id === id ? { ...item, ...patch, observedAtKst: nowKstIso() } : item
      );
      setBootstrap({
        ...prevBootstrap,
        listings: optimisticListings,
        deltaBriefing: recomputeBriefingFromListings(prevBootstrap.deltaBriefing, optimisticListings),
      });

      let succeeded = false;
      await runAuthedAction(async (token) => {
        const res = await patchListing(token, id, patch);
        succeeded = true;
        const nextListings = prevBootstrap.listings.map((item) => (item.id === id ? res.item : item));
        syncBootstrapIntoState(
          {
            ...prevBootstrap,
            listings: nextListings,
            deltaBriefing: recomputeBriefingFromListings(prevBootstrap.deltaBriefing, nextListings),
          },
          false
        );
        showToast('매물 정보가 저장되었습니다.');
      });
      if (!succeeded) {
        // 403 등으로 wipeAllLocalData가 실행된 경우(null)에는 복원하지 않음
        setBootstrap((curr) => (curr ? prevBootstrap : curr));
      }
    },
    [appendSandboxLog, bootstrap, runAuthedAction, sessionMode, showToast, syncBootstrapIntoState]
  );

  const handleAckPolicyAlert = useCallback(
    async (alertId: string) => {
      if (!bootstrap) return;
      const myHash = bootstrap.currentUser.userHash;
      if (IS_DEV_SANDBOX_ALLOWED && sessionMode === 'DEV_SANDBOX') {
        const nextAlerts = bootstrap.policyAlerts.map((a) =>
          a.id === alertId && !a.acknowledgedHashes.includes(myHash)
            ? { ...a, acknowledgedHashes: [...a.acknowledgedHashes, myHash] }
            : a
        );
        const unreadHigh = nextAlerts.filter(
          (a) => a.impact === 'HIGH' && !a.acknowledgedHashes.includes(myHash)
        ).length;
        syncBootstrapIntoState(
          {
            ...bootstrap,
            policyAlerts: nextAlerts,
            deltaBriefing: { ...bootstrap.deltaBriefing, unreadHighPolicyCount: unreadHigh },
            activityLog: appendSandboxLog(bootstrap, 'ACK_POLICY', '정책 알림 읽음 확인'),
          },
          false
        );
        showToast('정책 알림을 읽음 처리했습니다.');
        return;
      }

      await runAuthedAction(async (token) => {
        const res = await postAckPolicyAlert(token, alertId);
        const nextAlerts = bootstrap.policyAlerts.map((a) =>
          a.id === alertId ? { ...a, acknowledgedHashes: res.acknowledgedHashes } : a
        );
        const unreadHigh = nextAlerts.filter(
          (a) => a.impact === 'HIGH' && !a.acknowledgedHashes.includes(myHash)
        ).length;
        syncBootstrapIntoState(
          {
            ...bootstrap,
            policyAlerts: nextAlerts,
            deltaBriefing: { ...bootstrap.deltaBriefing, unreadHighPolicyCount: unreadHigh },
          },
          false
        );
        showToast('정책 알림을 읽음 처리했습니다.');
      });
    },
    [appendSandboxLog, bootstrap, runAuthedAction, sessionMode, showToast, syncBootstrapIntoState]
  );

  const handleAckAllPolicyAlerts = useCallback(async () => {
    if (!bootstrap) return;
    const myHash = bootstrap.currentUser.userHash;
    const unread = bootstrap.policyAlerts.filter((a) => !a.acknowledgedHashes.includes(myHash));
    if (unread.length === 0) return;

    if (IS_DEV_SANDBOX_ALLOWED && sessionMode === 'DEV_SANDBOX') {
      const nextAlerts = bootstrap.policyAlerts.map((a) =>
        a.acknowledgedHashes.includes(myHash)
          ? a
          : { ...a, acknowledgedHashes: [...a.acknowledgedHashes, myHash] }
      );
      syncBootstrapIntoState(
        {
          ...bootstrap,
          policyAlerts: nextAlerts,
          deltaBriefing: { ...bootstrap.deltaBriefing, unreadHighPolicyCount: 0 },
          activityLog: appendSandboxLog(bootstrap, 'ACK_POLICY_ALL', `정책 알림 ${unread.length}건 일괄 읽음`),
        },
        false
      );
      showToast(`${unread.length}건 모두 읽음 처리했습니다.`);
      return;
    }

    await runAuthedAction(async (token) => {
      for (const alert of unread) {
        await postAckPolicyAlert(token, alert.id);
      }
      const nextAlerts = bootstrap.policyAlerts.map((a) =>
        a.acknowledgedHashes.includes(myHash)
          ? a
          : { ...a, acknowledgedHashes: [...a.acknowledgedHashes, myHash] }
      );
      syncBootstrapIntoState(
        {
          ...bootstrap,
          policyAlerts: nextAlerts,
          deltaBriefing: { ...bootstrap.deltaBriefing, unreadHighPolicyCount: 0 },
        },
        false
      );
      showToast(`${unread.length}건 모두 읽음 처리했습니다.`);
    });
  }, [appendSandboxLog, bootstrap, runAuthedAction, sessionMode, showToast, syncBootstrapIntoState]);

  const handleApplyRuleConfig = useCallback(
    async (payload: { alertId?: string; nextVersion: string; patch: Partial<RuleConfig> }) => {
      if (!bootstrap) return;
      if (IS_DEV_SANDBOX_ALLOWED && sessionMode === 'DEV_SANDBOX') {
        const prevRule = bootstrap.ruleConfig;
        const nextRule: RuleConfig = {
          ...prevRule,
          ...payload.patch,
          version: payload.nextVersion,
          updatedAt: nowKstIso(),
          updatedByLabel: bootstrap.currentUser.displayLabel,
        };
        const nextAlerts = payload.alertId
          ? bootstrap.policyAlerts.map((a) =>
              a.id === payload.alertId ? { ...a, appliedVersion: payload.nextVersion } : a
            )
          : bootstrap.policyAlerts;
        syncBootstrapIntoState(
          {
            ...bootstrap,
            ruleConfig: nextRule,
            ruleHistory: [prevRule, ...bootstrap.ruleHistory].slice(0, 20),
            policyAlerts: nextAlerts,
            activityLog: appendSandboxLog(
              bootstrap,
              'APPLY_RULE',
              `규제 기준 반영: ${prevRule.version} → ${nextRule.version}`
            ),
          },
          false
        );
        showToast(`규제 기준이 ${nextRule.version}(으)로 반영되었습니다.`);
        return;
      }

      await runAuthedAction(async (token) => {
        const prevRule = bootstrap.ruleConfig;
        const res = await postApplyRuleConfig(token, payload);
        const nextAlerts = payload.alertId
          ? bootstrap.policyAlerts.map((a) =>
              a.id === payload.alertId ? { ...a, appliedVersion: res.ruleConfig.version } : a
            )
          : bootstrap.policyAlerts;
        syncBootstrapIntoState(
          {
            ...bootstrap,
            ruleConfig: res.ruleConfig,
            ruleHistory: [prevRule, ...bootstrap.ruleHistory].slice(0, 20),
            policyAlerts: nextAlerts,
          },
          false
        );
        showToast(`규제 기준이 ${res.ruleConfig.version}(으)로 반영되었습니다.`);
      });
    },
    [appendSandboxLog, bootstrap, runAuthedAction, sessionMode, showToast, syncBootstrapIntoState]
  );

  const handleUpdateChecklistItem = useCallback(
    async (
      id: string,
      patch: Partial<Pick<ChecklistItem, 'owner' | 'completed' | 'dueDate' | 'memo'>>
    ) => {
      if (!bootstrap) return;
      if (IS_DEV_SANDBOX_ALLOWED && sessionMode === 'DEV_SANDBOX') {
        const nextList = bootstrap.checklist.map((item) =>
          item.id === id
            ? {
                ...item,
                ...patch,
                updatedAt: nowKstIso(),
                updatedByLabel: bootstrap.currentUser.displayLabel,
              }
            : item
        );
        syncBootstrapIntoState(
          {
            ...bootstrap,
            checklist: nextList,
            activityLog: appendSandboxLog(bootstrap, 'UPDATE_CHECKLIST', '실행 체크리스트 업데이트'),
          },
          false
        );
        showToast('체크리스트가 저장되었습니다.');
        return;
      }

      await runAuthedAction(async (token) => {
        const res = await putChecklistItem(token, id, patch);
        const nextList = bootstrap.checklist.map((item) => (item.id === id ? res.item : item));
        syncBootstrapIntoState({ ...bootstrap, checklist: nextList }, false);
        showToast('체크리스트가 저장되었습니다.');
      });
    },
    [appendSandboxLog, bootstrap, runAuthedAction, sessionMode, showToast, syncBootstrapIntoState]
  );

  const handleDownloadBackup = useCallback(async () => {
    if (sessionMode !== 'AUTHENTICATED') return;
    await runAuthedAction(async (token) => {
      const dump = await fetchBackupDump(token);
      const blob = new Blob([JSON.stringify(dump, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `house-move-backup-${dump.exportedAtKst.slice(0, 10)}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      showToast('D1 백업 JSON 다운로드를 시작했습니다.');
    });
  }, [runAuthedAction, sessionMode, showToast]);

  const handleRestoreBackup = useCallback(
    async (payload: FullDatabaseDump) => {
      if (!bootstrap) return;
      if (IS_DEV_SANDBOX_ALLOWED && sessionMode === 'DEV_SANDBOX') {
        const currentRule =
          payload.ruleConfigs?.find((r) => r.isCurrent) ?? bootstrap.ruleConfig;
        const ruleHistory = (payload.ruleConfigs ?? []).filter((r) => !r.isCurrent);
        const nextBootstrap: BootstrapResponse = {
          ...bootstrap,
          appState: payload.appState,
          ruleConfig: currentRule,
          ruleHistory,
          listings: payload.listings,
          policyAlerts: payload.policyAlerts ?? bootstrap.policyAlerts,
          checklist: payload.checklist,
          syncStatus: payload.syncStatus ?? bootstrap.syncStatus,
          activityLog: appendSandboxLog(
            bootstrap,
            'RESTORE_BACKUP',
            `JSON 백업 복원 (매물 ${payload.listings.length}건)`
          ),
          deltaBriefing: recomputeBriefingFromListings(bootstrap.deltaBriefing, payload.listings),
        };
        syncBootstrapIntoState(nextBootstrap, true);
        showToast('백업 파일이 복원되었습니다.');
        return;
      }

      await runAuthedAction(async (token) => {
        await postRestoreDump(token, payload);
        const fresh = await fetchBootstrap(token);
        syncBootstrapIntoState(fresh, true);
        showToast('백업 파일이 원자적으로 복원되었습니다.');
      });
    },
    [appendSandboxLog, bootstrap, runAuthedAction, sessionMode, showToast, syncBootstrapIntoState]
  );

  const isOfflineReadOnly = sessionMode === 'OFFLINE_UNLOCKED';
  const isDevSandbox = IS_DEV_SANDBOX_ALLOWED && sessionMode === 'DEV_SANDBOX';

  return (
    <>
      <LaunchCurtain />

      {sessionMode === 'UNAUTH' ? (
        <LoginGate
          onGoogleCredential={handleGoogleCredential}
          onCancelAuth={handleCancelAuth}
          onUnlockWithPin={handleUnlockWithPin}
          onEnterDevSandbox={IS_DEV_SANDBOX_ALLOWED ? handleEnterDevSandbox : undefined}
          authErrorMessage={authErrorMessage}
          authLoading={authLoading}
          isExiting={loginExiting}
          autoLoginEnabled={autoLoginEnabled}
        />
      ) : (
        <div className="min-h-[100dvh]" style={{ background: 'var(--apple-bg-grouped)' }}>
      <HeaderBar
        userLabel={bootstrap?.currentUser.displayLabel ?? '사용자'}
        revision={bootstrap?.appState.revision ?? 1}
        updatedAtKst={bootstrap?.appState.updatedAt ?? nowKstIso()}
        isOfflineReadOnly={isOfflineReadOnly}
        isDevSandbox={isDevSandbox}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <OfflineIndicator />

      <main
        className="mx-auto w-full max-w-[680px] px-4 pt-4"
        style={{ paddingBottom: 'calc(5.25rem + env(safe-area-inset-bottom))' }}
      >
        {!bootstrap || !draftProfile || !draftLoanConfig ? (
          <DashboardSkeleton />
        ) : (
          <div key={activeTab} className="apple-tab-panel w-full min-w-0">
            {activeTab === 'briefing' ? (
              <Tab1Briefing
                assetProfile={draftProfile}
                loanConfig={draftLoanConfig}
                ruleConfig={bootstrap.ruleConfig}
                listings={bootstrap.listings}
                syncStatus={bootstrap.syncStatus}
                deltaBriefing={bootstrap.deltaBriefing}
                manualForeon59Manwon={manualForeon59Manwon}
                manualForeon84Manwon={manualForeon84Manwon}
                isOfflineReadOnly={isOfflineReadOnly}
                onAcknowledgeBriefing={handleAcknowledgeBriefing}
                onGoToSimulator={() => setActiveTab('simulator')}
                onOpenPolicyRadar={() => setPolicyRadarOpen(true)}
              />
            ) : activeTab === 'listings' ? (
              <Tab2Listings
                assetProfile={draftProfile}
                deltaBriefing={bootstrap.deltaBriefing}
                listings={bootstrap.listings}
                syncStatus={bootstrap.syncStatus}
                benchmarkPrices={bootstrap.appState.benchmarkPrices}
                isOfflineReadOnly={isOfflineReadOnly}
                onCreateListing={handleCreateListing}
                onUpdateListing={handleUpdateListing}
                onApplyToSimulator={(listing) => {
                  setAppliedListing(listing);
                  setActiveTab('simulator');
                  showToast(`대입됨: ${listing.building} ${listing.areaM2}㎡`);
                }}
                onSaveBenchmarkPrices={(benchmarkPrices) =>
                  handleSaveAppStateSlice({ benchmarkPrices }, '비교군 벤치마크 시세 저장')
                }
              />
            ) : activeTab === 'simulator' ? (
              <Tab3Simulator
                draftProfile={draftProfile}
                draftLoanConfig={draftLoanConfig}
                ruleConfig={bootstrap.ruleConfig}
                listings={bootstrap.listings}
                deltaBriefing={bootstrap.deltaBriefing}
                appliedListing={appliedListing}
                manualForeon59Manwon={manualForeon59Manwon}
                manualForeon84Manwon={manualForeon84Manwon}
                isDirty={isDirty}
                isSaving={isSaving}
                isOfflineReadOnly={isOfflineReadOnly}
                revisionConflict={revisionConflict}
                onChangeProfile={(patch) => {
                  setDraftProfile((prev) => (prev ? { ...prev, ...patch } : prev));
                  setIsDirty(true);
                }}
                onChangeLoanConfig={(patch) => {
                  setDraftLoanConfig((prev) => (prev ? { ...prev, ...patch } : prev));
                  setIsDirty(true);
                }}
                onChangeManualForeon59={(val) => setManualForeon59Manwon(val)}
                onChangeManualForeon84={(val) => setManualForeon84Manwon(val)}
                onClearAppliedListing={() => {
                  setAppliedListing(null);
                  showToast('대입 매물이 해제되었습니다.');
                }}
                onDiscardChanges={() => {
                  setDraftProfile(bootstrap.appState.assetProfile);
                  setDraftLoanConfig(bootstrap.appState.loanConfig);
                  setIsDirty(false);
                  showToast('공유 기준값으로 복원했습니다.');
                }}
                onSaveSharedState={() => executeSaveSharedState(bootstrap.appState.revision)}
                onResolveConflictLoadLatest={() => {
                  if (!revisionConflict) return;
                  syncBootstrapIntoState(
                    { ...bootstrap, appState: revisionConflict.latestAppState },
                    true
                  );
                  setRevisionConflict(null);
                  showToast(`최신 공유값(v${revisionConflict.currentRevision})을 불러왔습니다.`);
                }}
                onResolveConflictOverwrite={async () => {
                  if (!revisionConflict) return;
                  await executeSaveSharedState(revisionConflict.currentRevision);
                }}
                onDismissConflict={() => setRevisionConflict(null)}
                onOpenPolicyRadar={() => setPolicyRadarOpen(true)}
              />
            ) : (
              <Tab4Execution
                assetProfile={bootstrap.appState.assetProfile}
                ruleConfig={bootstrap.ruleConfig}
                timelineDates={bootstrap.appState.timelineDates}
                checklist={bootstrap.checklist}
                stockSchedule={bootstrap.appState.stockSchedule}
                docBoard={bootstrap.appState.docBoard}
                movingBudgetSheet={bootstrap.appState.movingBudgetSheet}
                bankConsultLogs={bootstrap.appState.bankConsultLogs}
                isOfflineReadOnly={isOfflineReadOnly}
                onSaveTimelineDates={(timelineDates) =>
                  handleSaveAppStateSlice({ timelineDates }, '핵심 일정 저장')
                }
                onUpdateChecklistItem={handleUpdateChecklistItem}
                onSaveStockSchedule={(stockSchedule) =>
                  handleSaveAppStateSlice({ stockSchedule }, '해외주식 분할매도 일정 저장')
                }
                onSaveDocBoard={(docBoard) =>
                  handleSaveAppStateSlice({ docBoard }, '허가 서류 준비 현황 저장')
                }
                onSaveMovingBudgetAndSync={(movingBudgetSheet, syncTotals) => {
                  if (syncTotals) {
                    const nextProfile: AssetProfile = {
                      ...bootstrap.appState.assetProfile,
                      movingAndStorageManwon: syncTotals.movingAndStorageManwon,
                      interiorReserve59Manwon: syncTotals.interiorReserve59Manwon,
                      interiorReserve84Manwon: syncTotals.interiorReserve84Manwon,
                      updatedAt: nowKstIso(),
                      updatedByLabel: bootstrap.currentUser.displayLabel,
                    };
                    return handleSaveAppStateSlice(
                      { movingBudgetSheet, assetProfile: nextProfile },
                      '이사·인테리어 예산이 공유 기준값에 즉시 반영되었습니다.',
                      true
                    );
                  }
                  return handleSaveAppStateSlice({ movingBudgetSheet }, '이사·인테리어 예산표 저장');
                }}
                onSaveBankConsultLogs={(bankConsultLogs) =>
                  handleSaveAppStateSlice({ bankConsultLogs }, '은행 지점 상담 기록 저장')
                }
              />
            )}
          </div>
        )}
      </main>

      <BottomTabBar activeTab={activeTab} onSelectTab={setActiveTab} />

      {bootstrap && (
        <PolicyRadarSheet
          open={policyRadarOpen}
          onClose={() => setPolicyRadarOpen(false)}
          currentUser={bootstrap.currentUser}
          ruleConfig={bootstrap.ruleConfig}
          ruleHistory={bootstrap.ruleHistory}
          policyAlerts={bootstrap.policyAlerts}
          isOfflineReadOnly={isOfflineReadOnly}
          onAckAlert={handleAckPolicyAlert}
          onAckAllAlerts={handleAckAllPolicyAlerts}
          onApplyRuleConfig={handleApplyRuleConfig}
        />
      )}

      {bootstrap && (
        <SettingsSheet
          open={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          bootstrapData={bootstrap}
          activityLog={bootstrap.activityLog}
          isOfflineReadOnly={isOfflineReadOnly}
          isDevSandbox={isDevSandbox}
          autoLoginEnabled={autoLoginEnabled}
          onDownloadBackup={handleDownloadBackup}
          onRestoreBackup={handleRestoreBackup}
          onLogoutAndWipe={() =>
            wipeAllLocalData('로그인이 해제되었습니다. 다음 방문 시 Google 로그인을 다시 진행해 주세요.', true)
          }
          onCacheStateChanged={(msg) => showToast(msg)}
        />
      )}

      <ReauthSheet
        open={showReauthSheet}
        onReauthenticated={handleReauthenticated}
        onCancel={() => {
          setShowReauthSheet(false);
          showToast('편집 상태와 오프라인 캐시가 메모리에 보존되었습니다.');
        }}
        onFullLogout={() =>
          wipeAllLocalData('로그아웃되었습니다. 모든 로컬 데이터를 영구 파기했습니다.')
        }
      />

      {/* Screen-reader friendly toast announcement */}
      <div
        aria-live="polite"
        aria-atomic="true"
        className="no-print pointer-events-none fixed left-4 right-4 z-40 flex justify-center"
        style={{
          bottom:
            activeTab === 'simulator' && isDirty
              ? 'calc(8.25rem + env(safe-area-inset-bottom))'
              : 'calc(4.75rem + env(safe-area-inset-bottom))',
        }}
      >
        {toastMessage && (
          <div
            className="rounded-full px-4 py-2 font-medium text-white shadow-lg"
            style={{
              background: 'rgba(28, 28, 30, 0.92)',
              fontSize: 'var(--text-caption)',
            }}
          >
            {toastMessage}
          </div>
        )}
      </div>
        </div>
      )}
    </>
  );
}
