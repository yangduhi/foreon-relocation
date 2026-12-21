import { type ClockPort, systemClock } from '../ports';
import type {
  AffordabilityVerdict,
  BorrowerStrategyType,
  CreditRepaymentType,
  DataSource,
  InterestType,
  OccupancyStatus,
  PolicyAlert,
  SyncHealthStatus,
  SyncStatusItem,
} from '../types/domain';

const MINUS_SIGN = '\u2212';

/**
 * 만원 단위 숫자를 실시간 한글 금액 보조 표기로 변환 (예: 245000 -> "24억 5,000만 원")
 */
export function formatKoreanManwon(value: number): string {
  if (!Number.isFinite(value) || value === 0) return '0만 원';
  const sign = value < 0 ? MINUS_SIGN : '';
  const abs = Math.round(Math.abs(value));
  const eok = Math.floor(abs / 10000);
  const man = abs % 10000;
  if (eok > 0 && man > 0) return `${sign}${eok.toLocaleString()}억 ${man.toLocaleString()}만 원`;
  if (eok > 0) return `${sign}${eok.toLocaleString()}억 원`;
  return `${sign}${man.toLocaleString()}만 원`;
}

/**
 * 375px 모바일 비교판용 축약 억 단위 표기 (예: 235000 -> "23.50억", -12000 -> "−1.20억")
 */
export function formatCompactEok(manwon: number, signed = false): string {
  if (!Number.isFinite(manwon) || manwon === 0) return '0.00억';
  const sign = manwon < 0 ? MINUS_SIGN : signed ? '+' : '';
  const eok = Math.abs(manwon) / 10000;
  return `${sign}${eok.toFixed(2)}억`;
}

/**
 * 만원 단위 쉼표 표기 (예: 21849 -> "+21,849만")
 */
export function formatSignedManwon(manwon: number): string {
  if (!Number.isFinite(manwon) || manwon === 0) return '0만';
  const sign = manwon < 0 ? MINUS_SIGN : '+';
  return `${sign}${Math.round(Math.abs(manwon)).toLocaleString()}만`;
}

export function formatManwonShort(manwon: number): string {
  if (!Number.isFinite(manwon)) return '0만';
  const sign = manwon < 0 ? MINUS_SIGN : '';
  return `${sign}${Math.round(Math.abs(manwon)).toLocaleString()}만`;
}

/**
 * 현재 KST RFC 3339 문자열 (YYYY-MM-DDTHH:mm:ss+09:00)
 */
export function nowKstIso(clock: ClockPort = systemClock): string {
  const kstMs = clock.nowMs() + 9 * 60 * 60 * 1000;
  const iso = new Date(kstMs).toISOString().slice(0, 19);
  return `${iso}+09:00`;
}

export function formatKstShort(kstIso: string): string {
  if (!kstIso || kstIso.length < 16) return '-';
  return `${kstIso.slice(5, 7)}/${kstIso.slice(8, 10)} ${kstIso.slice(11, 16)}`;
}

/**
 * KST ISO 타임스탬프를 현재 시각 기준 상대 표기로 변환 (예: "방금", "3분 전", "2시간 전", "03/15")
 */
export function formatRelativeKst(kstIso: string | null | undefined, clock: ClockPort = systemClock): string {
  if (!kstIso) return '-';
  const ts = Date.parse(kstIso);
  if (!Number.isFinite(ts)) return formatKstShort(kstIso);
  const diffSec = Math.floor((clock.nowMs() - ts) / 1000);
  if (diffSec < 45) return '방금';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}분 전`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour}시간 전`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 7) return `${diffDay}일 전`;
  return formatKstShort(kstIso);
}

/**
 * 클립보드 텍스트 복사 (navigator.clipboard 미지원 시 textarea 폴백)
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // 폴백으로 진행
  }
  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.setAttribute('readonly', '');
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

// 내부 enum -> 사용자 한글 라벨 매퍼 (직노출 금지)
export function getSyncStatusLabel(status: SyncHealthStatus): string {
  switch (status) {
    case 'OK':
      return '정상';
    case 'PENDING':
      return '최초 수집 대기';
    case 'KEY_PENDING':
      return '실거래 API 키 등록 대기';
    case 'AUTH_REQUIRED':
      return '집 PC 네이버 재로그인 필요';
    case 'BLOCKED_403_429':
      return '수집 요청 제한 감지';
    case 'STALE':
      return '수집 지연 확인 필요';
    case 'ERROR':
      return '수집 오류 확인 필요';
  }
}

export function getSyncSourceLabel(source: SyncStatusItem['source'] | string): string {
  switch (source) {
    case 'MOLIT_VM':
      return '국토부 실거래';
    case 'NAVER_PC':
      return '네이버 호가 (집 PC)';
    case 'NAVER_VM':
      return '네이버 호가 (클라우드)';
    case 'POLICY_VM':
      return '정책·세법 레이더';
    case 'BACKUP_VM':
      return '일일 암호화 백업';
    default:
      return source || '자동 수집';
  }
}

/**
 * 클라우드 VM 네이버 수집(NAVER_VM)이 403/429 제한에 걸렸더라도
 * 집 PC 수집(NAVER_PC)이 정상(OK)으로 최신 데이터를 받아온 경우 대체 완료로 판정한다.
 */
export function isSupersededNaverVm(
  item: SyncStatusItem,
  allItems: SyncStatusItem[]
): boolean {
  if (item.source !== 'NAVER_VM' || item.status === 'OK') return false;
  const naverPc = allItems.find((s) => s.source === 'NAVER_PC');
  if (!naverPc || naverPc.status !== 'OK') return false;
  return naverPc.itemCount > 0 || naverPc.lastSyncAtKst >= item.lastSyncAtKst;
}

export function getSyncRecoveryGuide(status: SyncHealthStatus): string {
  switch (status) {
    case 'KEY_PENDING':
      return '공공데이터포털 실거래 API 키 등록 후 자동 수집이 시작됩니다.';
    case 'AUTH_REQUIRED':
      return '집 Windows PC에서 네이버 세션을 다시 로그인해 주세요.';
    case 'BLOCKED_403_429':
      return '요청 빈도 제한이 감지되었습니다. 다음 스케줄까지 대기하거나 수집 간격을 점검하세요.';
    case 'STALE':
      return '18시간 이상 갱신되지 않았습니다. 정기 작업 실행 상태를 확인해 주세요.';
    case 'ERROR':
      return '수집 중 오류가 발생했습니다. Worker 및 수집기 로그를 점검해 주세요.';
    case 'PENDING':
      return '최초 정기 스케줄 실행을 기다리고 있습니다.';
    case 'OK':
      return '모든 파이프라인이 정상 가동 중입니다.';
  }
}

export function getOccupancyLabel(status: OccupancyStatus): string {
  switch (status) {
    case 'VACANT':
      return '공실 · 즉시 입주 가능';
    case 'MOVE_OUT_AGREED':
      return '퇴거 합의 · 실거주 가능';
    case 'TENANT_BLOCKED':
      return '전세 승계 매물 · 실거주 불가';
  }
}

export function getDataSourceLabel(source: DataSource): string {
  switch (source) {
    case 'MOLIT_OFFICIAL':
      return '국토부 실거래';
    case 'NAVER_LOCAL_BRIDGE':
      return '네이버 호가';
    case 'PARSED_ASKING':
      return '텍스트 등록 호가';
    case 'FIELD_VISIT':
      return '현장 임장 기록';
  }
}

export function getAgencyLabel(agency: PolicyAlert['agency']): string {
  switch (agency) {
    case 'FSC':
      return '금융위';
    case 'MOEF':
      return '재정경제부';
    case 'MOLIT':
      return '국토부';
    case 'SEOUL_GANGDONG':
      return '강동구청';
    case 'KFB':
      return '은행연합회';
  }
}

export function getVerdictMeta(verdict: AffordabilityVerdict): {
  label: string;
  pillClass: string;
  symbol: string;
} {
  switch (verdict) {
    case 'PASS':
      return { label: '안정 진입', pillClass: 'apple-pill-green', symbol: '○' };
    case 'CONDITIONAL':
      return { label: '조건부 가능', pillClass: 'apple-pill-orange', symbol: '△' };
    case 'FAIL':
      return { label: '진입 불가', pillClass: 'apple-pill-red', symbol: '×' };
  }
}

export function getInterestTypeLabel(type: InterestType): string {
  switch (type) {
    case 'PERIODIC_5Y':
      return '5년 주기형';
    case 'MIXED_5Y':
      return '5년 혼합형';
    case 'VARIABLE':
      return '변동형';
  }
}

export function getCreditTypeLabel(type: CreditRepaymentType): string {
  switch (type) {
    case 'INTEREST_ONLY':
      return '만기일시(마통)';
    case 'AMORTIZED_5Y':
      return '5년 원리금균등';
  }
}

export function getBorrowerShortLabel(strategy: BorrowerStrategyType): string {
  switch (strategy) {
    case 'HUSBAND_SOLO':
      return '양두희 단독';
    case 'WIFE_SOLO':
      return '최수인 단독';
    case 'COUPLE_COMBINED':
      return '부부 소득합산';
  }
}

/**
 * Worker 응답·이력에 남아 있는 배우자 A/B, SPOUSE_A/B 표기를 실명으로 정규화 (이메일 하드코딩 없음)
 */
export function formatSpouseName(
  raw: string | null | undefined,
  spouseCode?: 'SPOUSE_A' | 'SPOUSE_B'
): string {
  const normalized = (raw ?? '')
    .replace(/배우자\s*A/g, '양두희')
    .replace(/배우자\s*B/g, '최수인')
    .replace(/SPOUSE_A/g, '양두희')
    .replace(/SPOUSE_B/g, '최수인')
    .trim();
  if (normalized) return normalized;
  if (spouseCode === 'SPOUSE_A') return '양두희';
  if (spouseCode === 'SPOUSE_B') return '최수인';
  return '사용자';
}

/**
 * 외부 URL 프로토콜 검증 (javascript:/data: 차단)
 */
export function sanitizeExternalUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}
