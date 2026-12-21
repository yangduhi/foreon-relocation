import { DEFAULT_RULE_CONFIG } from '../engine/taxAndLoanEngine';
import type {
  ApiErrorResponse,
  AppStatePayload,
  AppStateRecord,
  BootstrapResponse,
  ChecklistItem,
  FullDatabaseDump,
  ListingItem,
  RuleConfig,
} from '../types/domain';
import { WORKER_BASE_URL, IS_DEV_SANDBOX_ALLOWED } from '../config/env';
import { formatSpouseName, nowKstIso } from '../utils/format';

export class ApiHttpError extends Error {
  status: number;
  code: ApiErrorResponse['error'];
  currentRevision?: number;
  latestAppState?: AppStateRecord;

  constructor(
    status: number,
    code: ApiErrorResponse['error'],
    message: string,
    currentRevision?: number,
    latestAppState?: AppStateRecord
  ) {
    super(message);
    this.name = 'ApiHttpError';
    this.status = status;
    this.code = code;
    this.currentRevision = currentRevision;
    this.latestAppState = latestAppState;
  }
}

export function createZeroInitialAppState(): AppStateRecord {
  const ts = nowKstIso();
  return {
    revision: 1,
    updatedAt: ts,
    updatedByLabel: 'system',
    assetProfile: {
      godeokBaselineSellManwon: 0,
      existingMortgageManwon: 0,
      houseAcquisitionManwon: 0,
      houseHoldYears: 0,
      houseResideYears: 0,
      plannedSellYear: 2027,
      jointOwnershipRatio: [0.5, 0.5],
      cashManwon: 0,
      overseasStockEvalManwon: 0,
      overseasStockCostManwon: 0,
      overseasStockSplitAccounts: true,
      overseasStockSplitYears: false,
      husbandIncomeManwon: 0,
      wifeIncomeManwon: 0,
      husbandPlannedCreditManwon: 0,
      wifePlannedCreditManwon: 0,
      customSellBrokerageRatePct: null,
      customBuyBrokerageRatePct: null,
      registrationReserveManwon: null,
      movingAndStorageManwon: 0,
      interiorReserve59Manwon: 0,
      interiorReserve84Manwon: 0,
      foreon59PublicPriceManwon: 0,
      foreon84PublicPriceManwon: 0,
      holdingTaxCreditRatePct: 0,
      updatedAt: ts,
      updatedByLabel: 'system',
    },
    loanConfig: {
      mortgageRatePct: 4.5,
      interestType: 'PERIODIC_5Y',
      creditRatePct: 5.5,
      creditType: 'INTEREST_ONLY',
    },
    timelineDates: {
      godeokPermitDate: null,
      godeokClosingDate: null,
      foreonPermitDate: null,
      foreonClosingDate: null,
    },
    benchmarkPrices: [
      {
        complex: 'HELIO_CITY',
        label: '헬리오시티 59㎡',
        areaM2: 59,
        askingPriceManwon: 0,
        recentDealManwon: 0,
        updatedAtKst: ts,
        memo: '',
      },
      {
        complex: 'JAMSIL_LE_EL',
        label: '잠실 르엘 59㎡',
        areaM2: 59,
        askingPriceManwon: 0,
        recentDealManwon: 0,
        updatedAtKst: ts,
        memo: '',
      },
      {
        complex: 'JAMSIL_RAEMIAN_IPARK',
        label: '잠실래미안아이파크 59㎡',
        areaM2: 59,
        askingPriceManwon: 0,
        recentDealManwon: 0,
        updatedAtKst: ts,
        memo: '',
      },
    ],
    docBoard: [
      {
        id: 'doc-1',
        title: '토지거래계약허가 신청서 및 토지이용계획서(실거주용)',
        issuer: '강동구청 부동산정보과',
        owner: 'JOINT',
        prepared: false,
        issuedDate: null,
        memo: '',
      },
      {
        id: 'doc-2',
        title: '주택취득자금 조달 및 입주계획서',
        issuer: '정부24 / 강동구청',
        owner: 'JOINT',
        prepared: false,
        issuedDate: null,
        memo: '',
      },
      {
        id: 'doc-3',
        title: '주민등록등본 및 가족관계증명서(상세)',
        issuer: '정부24',
        owner: 'JOINT',
        prepared: false,
        issuedDate: null,
        memo: '',
      },
      {
        id: 'doc-4',
        title: '기존주택(고덕 74) 처분계획서 또는 매매계약서 사본',
        issuer: '공인중개사 / 본인 작성',
        owner: 'JOINT',
        prepared: false,
        issuedDate: null,
        memo: '',
      },
      {
        id: 'doc-5',
        title: '금융기관 예금잔액증명서 및 주식잔고증명서',
        issuer: '거래 은행·증권사',
        owner: 'SPOUSE_A',
        prepared: false,
        issuedDate: null,
        memo: '',
      },
      {
        id: 'doc-6',
        title: '근로소득원천징수영수증 및 소득금액증명원(부부 각자)',
        issuer: '홈택스',
        owner: 'SPOUSE_B',
        prepared: false,
        issuedDate: null,
        memo: '',
      },
    ],
    movingBudgetSheet: [],
    stockSchedule: {
      taxReserveAccountName: '',
      taxReserveConfirmedManwon: 0,
      tranches: [],
    },
    bankConsultLogs: [],
  };
}

// Dev-only sandbox generator (strictly unreachable and tree-shaken in production builds)
export function createDevSandboxBootstrap(): BootstrapResponse {
  if (!IS_DEV_SANDBOX_ALLOWED) {
    throw new Error('Production build disables dev sandbox');
  }
  const ts = nowKstIso();
  return {
    currentUser: {
      spouseCode: 'SPOUSE_A',
      displayLabel: '양두희',
      userHash: 'dev-sandbox-local',
    },
    appState: createZeroInitialAppState(),
    ruleConfig: { ...DEFAULT_RULE_CONFIG, updatedAt: ts },
    ruleHistory: [{ ...DEFAULT_RULE_CONFIG, updatedAt: ts }],
    listings: [],
    policyAlerts: [],
    checklist: [
      { id: 'chk-1-1', phase: 1, title: '부부 소득·현금·해외주식 원가 및 기존 주담대 잔액 확정', owner: 'JOINT', completed: false, memo: '', updatedAt: ts, updatedByLabel: 'system' },
      { id: 'chk-1-2', phase: 1, title: '시중은행 2곳 이상 차주별(단독 대 합산) 스트레스 DSR 사전심사', owner: 'SPOUSE_A', completed: false, memo: '', updatedAt: ts, updatedByLabel: 'system' },
      { id: 'chk-2-1', phase: 2, title: '고덕 74 실거래·호가 추이 기반 목표 매도가 및 최저 수용가 합의', owner: 'JOINT', completed: false, memo: '', updatedAt: ts, updatedByLabel: 'system' },
      { id: 'chk-2-2', phase: 2, title: '포레온 59㎡·84㎡ 실거주 가능(공실·퇴거합의) 타깃 동·층 현장 임장', owner: 'JOINT', completed: false, memo: '', updatedAt: ts, updatedByLabel: 'system' },
      { id: 'chk-3-1', phase: 3, title: '고덕 74 매수자 가계약·토지거래허가 약정 및 잔금일 조율', owner: 'SPOUSE_A', completed: false, memo: '', updatedAt: ts, updatedByLabel: 'system' },
      { id: 'chk-3-2', phase: 3, title: '포레온 매도자와 토지거래허가 약정 체결(불허 시 계약금 반환 특약)', owner: 'JOINT', completed: false, memo: '', updatedAt: ts, updatedByLabel: 'system' },
      { id: 'chk-4-1', phase: 4, title: '강동구청 토지거래계약허가 신청서·자금조달계획서·처분계획서 접수', owner: 'SPOUSE_B', completed: false, memo: '', updatedAt: ts, updatedByLabel: 'system' },
      { id: 'chk-4-2', phase: 4, title: '토지거래허가증 교부 확인 후 정식 매매계약서 작성 및 계약금 지급', owner: 'JOINT', completed: false, memo: '', updatedAt: ts, updatedByLabel: 'system' },
      { id: 'chk-5-1', phase: 5, title: '해외주식 분할 매도·환전 실행 및 양도세(22%) 별도 계좌 즉시 분리', owner: 'SPOUSE_A', completed: false, memo: '', updatedAt: ts, updatedByLabel: 'system' },
      { id: 'chk-5-2', phase: 5, title: '처분조건부(6개월 내 처분·전입) 주담대 본심사 약정 및 중도금 일정 확정', owner: 'SPOUSE_A', completed: false, memo: '', updatedAt: ts, updatedByLabel: 'system' },
      { id: 'chk-6-1', phase: 6, title: '고덕 74 매도 잔금 수령·기존 주담대 말소 및 포레온 매수 잔금·이전등기', owner: 'JOINT', completed: false, memo: '', updatedAt: ts, updatedByLabel: 'system' },
      { id: 'chk-6-2', phase: 6, title: '허가일 4개월·대출실행 6개월 이내 포레온 전입신고 및 실거주 입주 완료', owner: 'SPOUSE_B', completed: false, memo: '', updatedAt: ts, updatedByLabel: 'system' },
      { id: 'chk-7-1', phase: 7, title: '고덕 매도 양도일 속한 달 말일부터 2개월 이내 양도소득세 예정신고·납부', owner: 'SPOUSE_A', completed: false, memo: '', updatedAt: ts, updatedByLabel: 'system' },
      { id: 'chk-7-2', phase: 7, title: '익년 5월 해외주식 양도소득세 확정신고 및 취득 후 2년 실거주 의무 유지', owner: 'JOINT', completed: false, memo: '', updatedAt: ts, updatedByLabel: 'system' },
    ],
    syncStatus: [
      {
        source: 'MOLIT_VM',
        status: 'KEY_PENDING',
        lastSyncAtKst: ts,
        message: '공공데이터 인증키 등록 대기 중',
        itemCount: 0,
      },
      {
        source: 'NAVER_PC',
        status: 'PENDING',
        lastSyncAtKst: ts,
        message: '최초 네이버 호가 수집 스케줄 대기 중',
        itemCount: 0,
      },
      {
        source: 'POLICY_VM',
        status: 'OK',
        lastSyncAtKst: ts,
        message: '정책 모니터링 대기 정상',
        itemCount: 0,
      },
      {
        source: 'BACKUP_VM',
        status: 'PENDING',
        lastSyncAtKst: ts,
        message: '23:00 일일 암호화 백업 대기 중',
        itemCount: 0,
      },
    ],
    activityLog: [
      {
        id: 1,
        actorLabel: '시스템',
        actionType: 'INIT',
        summary: '개발 샌드박스 초기화 완료 (자산·소득 0원 기본값)',
        createdAtKst: ts,
      },
    ],
    deltaBriefing: {
      sinceKst: ts,
      newListingsCount: 0,
      priceDropCount: 0,
      soldOrRemovedCount: 0,
      newRealDealsCount: 0,
      unreadHighPolicyCount: 0,
      godeok74LatestDealManwon: null,
      godeok74LowestAskingManwon: null,
      foreon59LowestLiveInManwon: null,
      foreon84LowestLiveInManwon: null,
      headlines: ['지난 확인 이후 시세·정책 변동 없음'],
    },
  };
}

async function parseErrorResponse(res: Response): Promise<ApiHttpError> {
  let payload: Partial<ApiErrorResponse> = {};
  try {
    payload = (await res.json()) as Partial<ApiErrorResponse>;
  } catch {
    // non-JSON fallback
  }
  const fallbackCode: ApiErrorResponse['error'] =
    res.status === 401
      ? 'UNAUTHORIZED'
      : res.status === 403
        ? 'FORBIDDEN_ACCOUNT'
        : res.status === 409
          ? 'REVISION_CONFLICT'
          : res.status === 404
            ? 'NOT_FOUND'
            : res.status >= 400 && res.status < 500
              ? 'BAD_REQUEST'
              : 'INTERNAL_ERROR';

  return new ApiHttpError(
    res.status,
    payload.error ?? fallbackCode,
    payload.message ?? `요청을 처리하지 못했습니다 (HTTP ${res.status}). 잠시 후 다시 시도해 주세요.`,
    payload.currentRevision,
    payload.appState
  );
}

async function apiFetch<T>(
  path: string,
  idToken: string,
  init?: RequestInit
): Promise<T> {
  if (!WORKER_BASE_URL) {
    throw new ApiHttpError(503, 'INTERNAL_ERROR', '백엔드 주소(VITE_WORKER_BASE_URL)가 설정되지 않았습니다.');
  }
  const res = await fetch(`${WORKER_BASE_URL}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    throw await parseErrorResponse(res);
  }
  return (await res.json()) as T;
}

function normalizeAppStateNames(appState: AppStateRecord): AppStateRecord {
  return {
    ...appState,
    updatedByLabel: formatSpouseName(appState.updatedByLabel),
    assetProfile: {
      ...appState.assetProfile,
      updatedByLabel: formatSpouseName(appState.assetProfile.updatedByLabel),
    },
  };
}

function normalizeBootstrapNames(data: BootstrapResponse): BootstrapResponse {
  return {
    ...data,
    currentUser: {
      ...data.currentUser,
      displayLabel: formatSpouseName(
        data.currentUser.displayLabel,
        data.currentUser.spouseCode
      ),
    },
    appState: normalizeAppStateNames(data.appState),
    ruleConfig: {
      ...data.ruleConfig,
      updatedByLabel: formatSpouseName(data.ruleConfig.updatedByLabel),
    },
    ruleHistory: data.ruleHistory.map((r) => ({
      ...r,
      updatedByLabel: formatSpouseName(r.updatedByLabel),
    })),
    checklist: data.checklist.map((item) => ({
      ...item,
      updatedByLabel: formatSpouseName(item.updatedByLabel),
    })),
    activityLog: data.activityLog.map((log) => ({
      ...log,
      actorLabel: formatSpouseName(log.actorLabel),
      summary: formatSpouseName(log.summary),
    })),
  };
}

export async function fetchBootstrap(idToken: string): Promise<BootstrapResponse> {
  const data = await apiFetch<BootstrapResponse>('/api/app/bootstrap', idToken, { method: 'GET' });
  return normalizeBootstrapNames(data);
}

export async function putAppState(
  idToken: string,
  expectedRevision: number,
  patch: Partial<AppStatePayload>
): Promise<{ revision: number; updatedAt: string; appState: AppStateRecord }> {
  const res = await apiFetch<{ revision: number; updatedAt: string; appState: AppStateRecord }>(
    '/api/app/state',
    idToken,
    {
      method: 'PUT',
      body: JSON.stringify({ expectedRevision, patch }),
    }
  );
  return {
    ...res,
    appState: normalizeAppStateNames(res.appState),
  };
}

export function postCheckBriefing(idToken: string): Promise<{ lastCheckedAtKst: string }> {
  return apiFetch<{ lastCheckedAtKst: string }>('/api/app/check-briefing', idToken, {
    method: 'POST',
  });
}

export function fetchBackupDump(
  idToken: string
): Promise<{ exportedAtKst: string; schemaVersion: 5; payload: FullDatabaseDump }> {
  return apiFetch<{ exportedAtKst: string; schemaVersion: 5; payload: FullDatabaseDump }>(
    '/api/app/backup',
    idToken,
    { method: 'GET' }
  );
}

export function postRestoreDump(
  idToken: string,
  payload: FullDatabaseDump
): Promise<{ restoredAtKst: string; counts: Record<string, number> }> {
  return apiFetch<{ restoredAtKst: string; counts: Record<string, number> }>(
    '/api/app/restore',
    idToken,
    {
      method: 'POST',
      body: JSON.stringify({ schemaVersion: 5, payload }),
    }
  );
}

export type CreateListingInput = Omit<
  ListingItem,
  'id' | 'firstSeenAtKst' | 'observedAtKst' | 'priceHistory'
>;

export function postListing(
  idToken: string,
  input: CreateListingInput
): Promise<{ item: ListingItem }> {
  return apiFetch<{ item: ListingItem }>('/api/app/listings', idToken, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function patchListing(
  idToken: string,
  id: string,
  patch: Partial<Pick<ListingItem, 'notes' | 'rating' | 'kbAssessedPriceManwon' | 'occupancyStatus' | 'isActive'>>
): Promise<{ item: ListingItem }> {
  return apiFetch<{ item: ListingItem }>(`/api/app/listings/${encodeURIComponent(id)}`, idToken, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export function postAckPolicyAlert(
  idToken: string,
  id: string
): Promise<{ id: string; acknowledgedHashes: string[] }> {
  return apiFetch<{ id: string; acknowledgedHashes: string[] }>(
    `/api/app/policy-alerts/${encodeURIComponent(id)}/ack`,
    idToken,
    { method: 'POST' }
  );
}

export function postApplyRuleConfig(
  idToken: string,
  payload: { alertId?: string; nextVersion: string; patch: Partial<RuleConfig> }
): Promise<{ ruleConfig: RuleConfig }> {
  return apiFetch<{ ruleConfig: RuleConfig }>('/api/app/rule-config/apply', idToken, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function putChecklistItem(
  idToken: string,
  id: string,
  patch: Partial<Pick<ChecklistItem, 'owner' | 'completed' | 'dueDate' | 'memo'>>
): Promise<{ item: ChecklistItem }> {
  return apiFetch<{ item: ChecklistItem }>(`/api/app/checklist/${encodeURIComponent(id)}`, idToken, {
    method: 'PUT',
    body: JSON.stringify(patch),
  });
}

