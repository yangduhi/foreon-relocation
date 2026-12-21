import type { AssetProfile, DeltaBriefingSummary, ListingItem } from '../types/domain';

export interface ResolvedBaselinePrices {
  godeokSellManwon: number;
  godeokSourceLabel: string;
  godeokXi74AskingManwon: number;
  godeokXi74DealManwon: number;
  godeokXi74PriceManwon: number;
  godeokXi74Count: number;
  godeokIpark74Count: number;
  foreon59BuyManwon: number;
  foreon59SourceLabel: string;
  foreon59KbManwon: number;
  foreon84BuyManwon: number;
  foreon84SourceLabel: string;
  foreon84KbManwon: number;
}

function toFiniteNumber(value: unknown): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'string') {
    const cleaned = value.replace(/[,\s]/g, '');
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

function isActiveListing(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value === 'string') {
    const v = value.trim().toLowerCase();
    return v !== 'false' && v !== '0' && v !== '';
  }
  return Boolean(value);
}

/**
 * 수집기 전달 값(GODEOK_XI_REFERENCE 등)을 안전하게 판별한다.
 */
export function isGodeokXiListing(item: Pick<ListingItem, 'complex' | 'building' | 'typeLabel' | 'notes'>): boolean {
  const code = String(item.complex ?? '').trim().toUpperCase();
  return code === 'GODEOK_XI_REFERENCE' || code === 'GODEOK_XI' || code.includes('고덕자이');
}

export function isGodeokIparkListing(item: Pick<ListingItem, 'complex' | 'building' | 'typeLabel' | 'notes'>): boolean {
  if (isGodeokXiListing(item)) return false;
  const code = String(item.complex ?? '').trim().toUpperCase();
  return (
    code === 'GODEOK_CENTRAL_IPARK' ||
    code === 'GODEOK_IPARK' ||
    code.includes('고덕센트럴아이파크') ||
    code.includes('고센아')
  );
}

export function isGodeok74Area(areaM2: number | string): boolean {
  const n = toFiniteNumber(areaM2);
  return n >= 73 && n <= 76.5;
}

export function isGodeok74TypeLabel(typeLabel?: string): boolean {
  const label = String(typeLabel ?? '').trim().toUpperCase();
  if (!label) return false;
  return /^74([A-Z㎡\s]|$)/.test(label);
}

export function isGodeok74Listing(
  item: Pick<ListingItem, 'complex' | 'building' | 'typeLabel' | 'notes' | 'areaM2'>
): boolean {
  return (
    isGodeokIparkListing(item) &&
    (isGodeok74TypeLabel(item.typeLabel) || isGodeok74Area(item.areaM2))
  );
}

function pickLowestAsking(items: ListingItem[]): number {
  const asking = items
    .map((l) => ({ item: l, price: toFiniteNumber(l.priceManwon) }))
    .filter((x) => x.item.dataSource !== 'MOLIT_OFFICIAL' && x.price > 0)
    .sort((a, b) => a.price - b.price);
  return asking[0]?.price ?? 0;
}

function pickLatestDeal(items: ListingItem[]): number {
  const deals = items
    .map((l) => ({ item: l, price: toFiniteNumber(l.priceManwon) }))
    .filter((x) => x.item.dataSource === 'MOLIT_OFFICIAL' && x.price > 0)
    .sort((a, b) =>
      String(b.item.dealOrAskingDate ?? b.item.observedAtKst ?? '').localeCompare(
        String(a.item.dealOrAskingDate ?? a.item.observedAtKst ?? '')
      )
    );
  return deals[0]?.price ?? 0;
}

/**
 * 고덕센트럴아이파크 74 전체 활성 매물 요약 (74A/74B 구분 없이 통합, 실거주 필터 미적용, 고덕자이 참고 제외).
 */
export function computeGodeok74SummaryPrices(listings: ListingItem[]): {
  count: number;
  normalizedCount: number;
  lowestAskingManwon: number;
  latestDealManwon: number;
} {
  const active = listings.filter((l) => isActiveListing(l.isActive) && isGodeok74Listing(l));
  const normalized = active.filter((l) => isGodeok74TypeLabel(l.typeLabel));

  const lowestAskingManwon = pickLowestAsking(active);
  const latestDealManwon = pickLatestDeal(active);

  return {
    count: active.length,
    normalizedCount: normalized.length,
    lowestAskingManwon,
    latestDealManwon,
  };
}

/**
 * 매물 탭 상단 요약 전용 최저가 (실거주 필터·호가 인하 필터와 무관하게 전체 활성 매물 기준).
 * 고덕자이 참고 단지(GODEOK_XI_REFERENCE)는 제외한다.
 */
export function computeAllListingsSummaryPrices(listings: ListingItem[]): {
  godeok74LowestManwon: number;
  foreon59LowestManwon: number;
  foreon84LowestManwon: number;
} {
  const godeok = computeGodeok74SummaryPrices(listings);
  const foreon59 = listings.filter((l) => {
    const area = toFiniteNumber(l.areaM2);
    return isActiveListing(l.isActive) && l.complex === 'OLYMPIC_PARK_FOREON' && area >= 57 && area <= 62;
  });
  const foreon84 = listings.filter((l) => {
    const area = toFiniteNumber(l.areaM2);
    return isActiveListing(l.isActive) && l.complex === 'OLYMPIC_PARK_FOREON' && area >= 82 && area <= 87;
  });

  return {
    godeok74LowestManwon:
      godeok.lowestAskingManwon > 0 ? godeok.lowestAskingManwon : godeok.latestDealManwon,
    foreon59LowestManwon: pickLowestAsking(foreon59) || pickLatestDeal(foreon59),
    foreon84LowestManwon: pickLowestAsking(foreon84) || pickLatestDeal(foreon84),
  };
}

/**
 * 기준가 폴백 우선순위 (v5/04 2-3절):
 * - 고덕 74 (내 주택 매도 기준, 74A/74B 구분 없음): assetProfile.godeokBaselineSellManwon -> latestDeal -> lowestAsking
 *   -> 활성 고덕센트럴아이파크 74 매물(74A/74B·전용 73~76.5㎡ 통합, 실거주 필터 미적용) -> 0
 *   (고덕자이 74는 참고 단지로 별도 집계하며, 세금/대출 계산 기준가를 왜곡하지 않는다.)
 * - 포레온 59/84: deltaBriefing lowestLiveIn -> 활성 매물 최저가 -> 시뮬레이터 직접 입력 -> 0
 */
export function resolveBaselinePrices(params: {
  assetProfile: AssetProfile;
  deltaBriefing: DeltaBriefingSummary;
  listings: ListingItem[];
  manualForeon59Manwon?: number;
  manualForeon84Manwon?: number;
}): ResolvedBaselinePrices {
  const { assetProfile, deltaBriefing, listings, manualForeon59Manwon = 0, manualForeon84Manwon = 0 } = params;

  // 고덕센트럴아이파크 74 / 고덕자이 74(참고) 활성 건수 및 참고 시세
  const godeok74Stats = computeGodeok74SummaryPrices(listings);
  const godeokXi74Active = listings.filter((l) => {
    const area = toFiniteNumber(l.areaM2);
    return isActiveListing(l.isActive) && isGodeokXiListing(l) && area >= 72 && area <= 77;
  });

  let godeokSellManwon = 0;
  let godeokSourceLabel = '미입력';
  if (assetProfile.godeokBaselineSellManwon > 0) {
    godeokSellManwon = assetProfile.godeokBaselineSellManwon;
    godeokSourceLabel = '공유 기준가';
  } else if (deltaBriefing.godeok74LatestDealManwon && deltaBriefing.godeok74LatestDealManwon > 0) {
    godeokSellManwon = deltaBriefing.godeok74LatestDealManwon;
    godeokSourceLabel = '최신 실거래';
  } else if (deltaBriefing.godeok74LowestAskingManwon && deltaBriefing.godeok74LowestAskingManwon > 0) {
    godeokSellManwon = deltaBriefing.godeok74LowestAskingManwon;
    godeokSourceLabel = '최저 호가';
  } else if (godeok74Stats.lowestAskingManwon > 0) {
    godeokSellManwon = godeok74Stats.lowestAskingManwon;
    godeokSourceLabel = '수집 매물 최저';
  } else if (godeok74Stats.latestDealManwon > 0) {
    godeokSellManwon = godeok74Stats.latestDealManwon;
    godeokSourceLabel = '수집 실거래';
  }

  const godeokXi74AskingManwon = pickLowestAsking(godeokXi74Active);
  const godeokXi74DealManwon = pickLatestDeal(godeokXi74Active);
  const godeokXi74PriceManwon =
    godeokXi74AskingManwon > 0 ? godeokXi74AskingManwon : godeokXi74DealManwon;

  const pickForeon = (
    briefingPrice: number | null,
    minArea: number,
    maxArea: number,
    manualPrice: number
  ): { price: number; kb: number; source: string } => {
    if (briefingPrice && briefingPrice > 0) {
      const matched = listings.find(
        (l) =>
          l.complex === 'OLYMPIC_PARK_FOREON' &&
          l.isActive &&
          l.dataSource !== 'MOLIT_OFFICIAL' &&
          l.occupancyStatus !== 'TENANT_BLOCKED' &&
          l.areaM2 >= minArea &&
          l.areaM2 <= maxArea &&
          l.priceManwon === briefingPrice
      );
      return {
        price: briefingPrice,
        kb: matched?.kbAssessedPriceManwon && matched.kbAssessedPriceManwon > 0 ? matched.kbAssessedPriceManwon : briefingPrice,
        source: '실거주 최저가',
      };
    }

    const candidates = listings
      .filter(
        (l) =>
          l.complex === 'OLYMPIC_PARK_FOREON' &&
          l.isActive &&
          l.dataSource !== 'MOLIT_OFFICIAL' &&
          l.occupancyStatus !== 'TENANT_BLOCKED' &&
          l.areaM2 >= minArea &&
          l.areaM2 <= maxArea
      )
      .sort((a, b) => a.priceManwon - b.priceManwon);

    if (candidates.length > 0) {
      const first = candidates[0];
      return {
        price: first.priceManwon,
        kb: first.kbAssessedPriceManwon > 0 ? first.kbAssessedPriceManwon : first.priceManwon,
        source: '수집 매물 최저',
      };
    }

    if (manualPrice > 0) {
      return {
        price: manualPrice,
        kb: manualPrice,
        source: '가상 시뮬레이션',
      };
    }

    return { price: 0, kb: 0, source: '시세 대기' };
  };

  const f59 = pickForeon(deltaBriefing.foreon59LowestLiveInManwon, 58.0, 61.5, manualForeon59Manwon);
  const f84 = pickForeon(deltaBriefing.foreon84LowestLiveInManwon, 83.0, 86.5, manualForeon84Manwon);

  return {
    godeokSellManwon,
    godeokSourceLabel,
    godeokXi74AskingManwon,
    godeokXi74DealManwon,
    godeokXi74PriceManwon,
    godeokXi74Count: godeokXi74Active.length,
    godeokIpark74Count: godeok74Stats.count,
    foreon59BuyManwon: f59.price,
    foreon59SourceLabel: f59.source,
    foreon59KbManwon: f59.kb,
    foreon84BuyManwon: f84.price,
    foreon84SourceLabel: f84.source,
    foreon84KbManwon: f84.kb,
  };
}
