import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppTabId } from '../components/BottomTabBar';
import type { RevisionConflictState } from '../components/Tab3Simulator';
import { IS_DEV_SANDBOX_ALLOWED } from '../config/env';
import {
  type ApiPort,
  type CreateListingInput,
  createSerializedTaskRunner,
} from '../ports';
import {
  ApiHttpError,
  createDevSandboxBootstrap,
  createInMemoryApiClient,
  defaultWorkerApiClient,
} from '../services/apiClient';
import {
  clearRememberedSession,
  isAutoLoginEnabled,
  loadValidRememberedSession,
  saveRememberedSession,
} from '../services/authSession';
import { disableGoogleAutoSelect } from '../services/googleAuth';
import {
  refreshOfflineCacheSnapshot,
  unlockOfflineCacheWithPin,
  wipeAllOfflineCache,
} from '../services/secureOfflineCache';
import type {
  AppStatePayload,
  AssetProfile,
  BootstrapResponse,
  ChecklistItem,
  ListingItem,
  LoanSimulationConfig,
  RuleConfig,
} from '../types/domain';
import { recomputeBriefingFromListings } from '../utils/baselinePrices';
import { nowKstIso } from '../utils/format';
import { tryAutoOpenExternalBrowser } from '../utils/inAppBrowser';

export type SessionMode = 'UNAUTH' | 'AUTHENTICATED' | 'OFFLINE_UNLOCKED' | 'DEV_SANDBOX';

/**
 * 전역 세션, 낙관적 락(revision), 401/403/409 오류 복구,
 * 및 직렬화된 ApiPort(Worker / In-Memory Sandbox 교체 가능) 오케스트레이션 훅.
 */
export function useDashboardController(workerApi: ApiPort = defaultWorkerApiClient) {
  // 1회 로그인 후 authSession(localStorage)에 세션을 저장해 자동 로그인을 유지하며,
  // 설정 화면의 명시적 로그아웃 또는 403 비인가 응답 시에만 파기한다.
  const idTokenRef = useRef<string | null>(null);
  const activeApiRef = useRef<ApiPort>(workerApi);
  const authRequestSeqRef = useRef(0);
  const pendingRetryRef = useRef<((token: string) => Promise<void>) | null>(null);
  const mutationRunnerRef = useRef(createSerializedTaskRunner());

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

  const wipeAllLocalData = useCallback(
    (noticeMessage?: string, disableAutoLogin = true) => {
      idTokenRef.current = null;
      activeApiRef.current = workerApi;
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
    },
    [workerApi]
  );

  const syncBootstrapIntoState = useCallback((data: BootstrapResponse, resetDraft = true) => {
    setBootstrap(data);
    if (resetDraft) {
      setDraftProfile(data.appState.assetProfile);
      setDraftLoanConfig(data.appState.loanConfig);
      setIsDirty(false);
    }
    void refreshOfflineCacheSnapshot(data).catch(() => {
      // ignore if offline cache key is not active
    });
  }, []);

  const runAuthedAction = useCallback(
    (
      action: (api: ApiPort, token: string) => Promise<void>,
      tokenOverride?: string
    ): Promise<boolean> =>
      mutationRunnerRef.current.enqueue(async () => {
        const isSandbox = IS_DEV_SANDBOX_ALLOWED && sessionMode === 'DEV_SANDBOX';
        const token = isSandbox ? 'dev-sandbox-token' : (tokenOverride ?? idTokenRef.current);
        if (!token) {
          pendingRetryRef.current = async (freshToken) => {
            await action(activeApiRef.current, freshToken);
          };
          setShowReauthSheet(true);
          return false;
        }
        try {
          await action(activeApiRef.current, token);
          return true;
        } catch (err) {
          if (err instanceof ApiHttpError && err.status === 401) {
            pendingRetryRef.current = async (freshToken) => {
              await action(activeApiRef.current, freshToken);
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
          return false;
        }
      }),
    [sessionMode, showToast, wipeAllLocalData]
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
      activeApiRef.current = workerApi;
      idTokenRef.current = idToken;
      setAuthErrorMessage(null);
      setAuthLoading(true);
      try {
        const data = await workerApi.fetchBootstrap(idToken);
        if (authRequestSeqRef.current !== seq) return;
        saveRememberedSession(idToken);
        setAutoLoginEnabled(true);
        syncBootstrapIntoState(data, true);
        transitionToSession('AUTHENTICATED');
      } catch (err) {
        if (authRequestSeqRef.current !== seq) return;
        if (err instanceof ApiHttpError && err.status === 403) {
          wipeAllLocalData(
            '허용되지 않은 Google 계정입니다. 보안을 위해 로컬 데이터를 모두 파기했습니다.',
            true
          );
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
    [syncBootstrapIntoState, transitionToSession, wipeAllLocalData, workerApi]
  );

  useEffect(() => {
    tryAutoOpenExternalBrowser();
  }, []);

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
    const initial = createDevSandboxBootstrap();
    activeApiRef.current = createInMemoryApiClient({ initial });
    syncBootstrapIntoState(initial, true);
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
      setIsSaving(true);
      try {
        await runAuthedAction(async (api, token) => {
          const res = await api.putAppState(token, expectedRevision, patch);
          syncBootstrapIntoState({ ...bootstrap, appState: res.appState }, true);
          setRevisionConflict(null);
          showToast(`공유 기준값 저장 완료 (v${res.revision})`);
        }, tokenOverride);
      } finally {
        setIsSaving(false);
      }
    },
    [bootstrap, draftLoanConfig, draftProfile, runAuthedAction, showToast, syncBootstrapIntoState]
  );

  const handleSaveAppStateSlice = useCallback(
    async (
      patch: Partial<AppStatePayload>,
      toastText: string,
      syncDraftProfile = false
    ): Promise<boolean> => {
      if (!bootstrap) return false;
      return runAuthedAction(async (api, token) => {
        const res = await api.putAppState(token, bootstrap.appState.revision, patch);
        syncBootstrapIntoState({ ...bootstrap, appState: res.appState }, syncDraftProfile);
        showToast(`${toastText} (v${res.revision})`);
      });
    },
    [bootstrap, runAuthedAction, showToast, syncBootstrapIntoState]
  );

  const handleAcknowledgeBriefing = useCallback(async () => {
    if (!bootstrap) return;
    await runAuthedAction(async (api, token) => {
      const res = await api.postCheckBriefing(token);
      setBootstrap((curr) =>
        curr
          ? {
              ...curr,
              deltaBriefing: {
                ...curr.deltaBriefing,
                sinceKst: res.lastCheckedAtKst,
                headlines: ['지난 확인 이후 시세·정책 변동 없음'],
              },
            }
          : curr
      );
      showToast('브리핑 확인 완료');
    });
  }, [bootstrap, runAuthedAction, showToast]);

  const handleCreateListing = useCallback(
    async (input: CreateListingInput): Promise<boolean> => {
      if (!bootstrap) return false;
      return runAuthedAction(async (api, token) => {
        const res = await api.postListing(token, input);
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
    [bootstrap, runAuthedAction, showToast, syncBootstrapIntoState]
  );

  const handleUpdateListing = useCallback(
    async (
      id: string,
      patch: Partial<
        Pick<ListingItem, 'notes' | 'rating' | 'kbAssessedPriceManwon' | 'occupancyStatus' | 'isActive'>
      >
    ) => {
      if (!bootstrap) return;
      const prevBootstrap = bootstrap;
      const optimisticListings = prevBootstrap.listings.map((item) =>
        item.id === id ? { ...item, ...patch, observedAtKst: nowKstIso() } : item
      );
      setBootstrap({
        ...prevBootstrap,
        listings: optimisticListings,
        deltaBriefing: recomputeBriefingFromListings(
          prevBootstrap.deltaBriefing,
          optimisticListings
        ),
      });

      let succeeded = false;
      await runAuthedAction(async (api, token) => {
        const res = await api.patchListing(token, id, patch);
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
        setBootstrap((curr) => (curr ? prevBootstrap : curr));
      }
    },
    [bootstrap, runAuthedAction, showToast, syncBootstrapIntoState]
  );

  const handleAckPolicyAlert = useCallback(
    async (alertId: string) => {
      if (!bootstrap) return;
      const myHash = bootstrap.currentUser.userHash;
      await runAuthedAction(async (api, token) => {
        const res = await api.postAckPolicyAlert(token, alertId);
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
    [bootstrap, runAuthedAction, showToast, syncBootstrapIntoState]
  );

  const handleAckAllPolicyAlerts = useCallback(async () => {
    if (!bootstrap) return;
    const myHash = bootstrap.currentUser.userHash;
    const unread = bootstrap.policyAlerts.filter((a) => !a.acknowledgedHashes.includes(myHash));
    if (unread.length === 0) return;

    await runAuthedAction(async (api, token) => {
      for (const alert of unread) {
        await api.postAckPolicyAlert(token, alert.id);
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
  }, [bootstrap, runAuthedAction, showToast, syncBootstrapIntoState]);

  const handleApplyRuleConfig = useCallback(
    async (payload: { alertId?: string; nextVersion: string; patch: Partial<RuleConfig> }) => {
      if (!bootstrap) return;
      await runAuthedAction(async (api, token) => {
        const prevRule = bootstrap.ruleConfig;
        const res = await api.postApplyRuleConfig(token, payload);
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
    [bootstrap, runAuthedAction, showToast, syncBootstrapIntoState]
  );

  const handleUpdateChecklistItem = useCallback(
    async (
      id: string,
      patch: Partial<Pick<ChecklistItem, 'owner' | 'completed' | 'dueDate' | 'memo'>>
    ) => {
      if (!bootstrap) return;
      const prevBootstrap = bootstrap;
      const optimisticList = prevBootstrap.checklist.map((item) =>
        item.id === id
          ? {
              ...item,
              ...patch,
              updatedAt: nowKstIso(),
              updatedByLabel: prevBootstrap.currentUser.displayLabel,
            }
          : item
      );
      setBootstrap({ ...prevBootstrap, checklist: optimisticList });

      let succeeded = false;
      await runAuthedAction(async (api, token) => {
        const res = await api.putChecklistItem(token, id, patch);
        succeeded = true;
        const nextList = prevBootstrap.checklist.map((item) => (item.id === id ? res.item : item));
        syncBootstrapIntoState({ ...prevBootstrap, checklist: nextList }, false);
        showToast('체크리스트가 저장되었습니다.');
      });
      if (!succeeded) {
        setBootstrap((curr) => (curr ? prevBootstrap : curr));
      }
    },
    [bootstrap, runAuthedAction, showToast, syncBootstrapIntoState]
  );


  return {
    sessionMode,
    loginExiting,
    authLoading,
    authErrorMessage,
    showReauthSheet,
    setShowReauthSheet,
    autoLoginEnabled,
    bootstrap,
    activeTab,
    setActiveTab,
    settingsOpen,
    setSettingsOpen,
    policyRadarOpen,
    setPolicyRadarOpen,
    appliedListing,
    setAppliedListing,
    draftProfile,
    setDraftProfile,
    draftLoanConfig,
    setDraftLoanConfig,
    manualForeon59Manwon,
    setManualForeon59Manwon,
    manualForeon84Manwon,
    setManualForeon84Manwon,
    isDirty,
    setIsDirty,
    isSaving,
    revisionConflict,
    setRevisionConflict,
    toastMessage,
    showToast,
    isOfflineReadOnly: sessionMode === 'OFFLINE_UNLOCKED',
    isDevSandbox: IS_DEV_SANDBOX_ALLOWED && sessionMode === 'DEV_SANDBOX',
    wipeAllLocalData,
    syncBootstrapIntoState,
    handleCancelAuth,
    handleGoogleCredential,
    handleUnlockWithPin,
    handleEnterDevSandbox,
    handleReauthenticated,
    executeSaveSharedState,
    handleSaveAppStateSlice,
    handleAcknowledgeBriefing,
    handleCreateListing,
    handleUpdateListing,
    handleAckPolicyAlert,
    handleAckAllPolicyAlerts,
    handleApplyRuleConfig,
    handleUpdateChecklistItem,
  };
}
