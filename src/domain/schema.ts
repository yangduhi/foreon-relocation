import type {
  BootstrapResponse,
  ListingItem,
  OccupancyStatus,
  PrimaryComplexCode,
} from '../types/domain';

/**
 * Single declarative source of truth for apartment exclusive-area classification bands (㎡).
 * Wide bands (57~62 / 72~77 / 82~87㎡) prevent decimal/type-variant drops across
 * NAVER, MOLIT, briefing summaries, listing filters, and baseline price resolution.
 */
export const AREA_BANDS = {
  A59: { min: 57, max: 62, label: '59㎡' },
  A74: { min: 72, max: 77, label: '74㎡' },
  A84: { min: 82, max: 87, label: '84㎡' },
} as const;

export type AreaBandKey = keyof typeof AREA_BANDS;

export function toFiniteNumber(value: unknown): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'string') {
    const cleaned = value.replace(/[,\s]/g, '');
    if (!cleaned) return 0;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

export function isActiveFlag(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value === 'string') {
    const v = value.trim().toLowerCase();
    return v !== 'false' && v !== '0' && v !== '';
  }
  return Boolean(value);
}

export function isInAreaBand(areaM2: number | string, band: AreaBandKey): boolean {
  const n = toFiniteNumber(areaM2);
  const { min, max } = AREA_BANDS[band];
  return n >= min && n <= max;
}

export function isGodeokXiComplex(complex: unknown): boolean {
  const code = String(complex ?? '').trim().toUpperCase();
  return code === 'GODEOK_XI_REFERENCE' || code === 'GODEOK_XI' || code.includes('고덕자이');
}

export function isGodeokIparkComplex(complex: unknown): boolean {
  if (isGodeokXiComplex(complex)) return false;
  const code = String(complex ?? '').trim().toUpperCase();
  return (
    code === 'GODEOK_CENTRAL_IPARK' ||
    code === 'GODEOK_IPARK' ||
    code.includes('고덕센트럴아이파크') ||
    code.includes('고센아')
  );
}

export function isForeonComplex(complex: unknown): boolean {
  const code = String(complex ?? '').trim().toUpperCase();
  return code === 'OLYMPIC_PARK_FOREON' || code.includes('포레온');
}

export function isForeonBandListing(
  item: Pick<ListingItem, 'complex' | 'areaM2' | 'isActive' | 'occupancyStatus'>,
  band: 'A59' | 'A84',
  options?: { liveInOnly?: boolean }
): boolean {
  if (!isActiveFlag(item.isActive)) return false;
  if (!isForeonComplex(item.complex)) return false;
  if (!isInAreaBand(item.areaM2, band)) return false;
  if (options?.liveInOnly && item.occupancyStatus === 'TENANT_BLOCKED') return false;
  return true;
}

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

const VALID_COMPLEXES = new Set<PrimaryComplexCode>([
  'GODEOK_CENTRAL_IPARK',
  'GODEOK_XI_REFERENCE',
  'OLYMPIC_PARK_FOREON',
]);

const VALID_OCCUPANCY = new Set<OccupancyStatus>([
  'VACANT',
  'MOVE_OUT_AGREED',
  'TENANT_BLOCKED',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Validates untrusted BootstrapResponse payloads crossing the HTTP / offline-cache boundary.
 */
export function validateBootstrapResponse(raw: unknown): ValidationResult<BootstrapResponse> {
  if (!isRecord(raw)) {
    return { ok: false, error: '응답 본문이 유효한 JSON 객체가 아닙니다.' };
  }
  if (!isRecord(raw.currentUser) || typeof raw.currentUser.userHash !== 'string') {
    return { ok: false, error: '사용자 인증 정보(currentUser)가 누락되었습니다.' };
  }
  if (
    !isRecord(raw.appState) ||
    typeof raw.appState.revision !== 'number' ||
    !Number.isFinite(raw.appState.revision) ||
    !isRecord(raw.appState.assetProfile) ||
    !isRecord(raw.appState.loanConfig)
  ) {
    return { ok: false, error: '공유 상태(appState) 구조가 올바르지 않습니다.' };
  }
  if (!isRecord(raw.ruleConfig) || typeof raw.ruleConfig.version !== 'string') {
    return { ok: false, error: '규제 설정(ruleConfig)이 누락되었습니다.' };
  }
  if (!Array.isArray(raw.listings)) {
    return { ok: false, error: '매물 목록(listings) 형식이 올바르지 않습니다.' };
  }
  if (!Array.isArray(raw.checklist)) {
    return { ok: false, error: '체크리스트(checklist) 형식이 올바르지 않습니다.' };
  }
  if (!isRecord(raw.deltaBriefing)) {
    return { ok: false, error: '브리핑 요약(deltaBriefing)이 누락되었습니다.' };
  }
  return { ok: true, value: raw as unknown as BootstrapResponse };
}


/**
 * Validates and clamps listing fields from untrusted input.
 */
export function sanitizeListingFields(raw: unknown): ValidationResult<{
  complex: PrimaryComplexCode;
  areaM2: number;
  priceManwon: number;
  kbAssessedPriceManwon: number;
  occupancyStatus: OccupancyStatus;
  rating: 1 | 2 | 3 | 4 | 5;
}> {
  if (!isRecord(raw)) {
    return { ok: false, error: '매물 입력이 객체 형식이 아닙니다.' };
  }
  const complex = raw.complex as PrimaryComplexCode;
  if (!VALID_COMPLEXES.has(complex)) {
    return { ok: false, error: '지원되지 않는 단지 코드입니다.' };
  }
  const occupancyStatus = raw.occupancyStatus as OccupancyStatus;
  if (!VALID_OCCUPANCY.has(occupancyStatus)) {
    return { ok: false, error: '지원되지 않는 입주 상태입니다.' };
  }
  const areaM2 = Math.max(0, toFiniteNumber(raw.areaM2));
  const priceManwon = Math.max(0, Math.round(toFiniteNumber(raw.priceManwon)));
  const kbAssessedPriceManwon = Math.max(0, Math.round(toFiniteNumber(raw.kbAssessedPriceManwon)));
  const rawRating = Math.round(toFiniteNumber(raw.rating));
  const clampedRating = Math.min(5, Math.max(1, rawRating || 3)) as 1 | 2 | 3 | 4 | 5;

  return {
    ok: true,
    value: {
      complex,
      areaM2,
      priceManwon,
      kbAssessedPriceManwon,
      occupancyStatus,
      rating: clampedRating,
    },
  };
}
