import {
  isActiveFlag,
  isForeonBandListing,
  isGodeokIparkComplex,
  isGodeokXiComplex,
  isInAreaBand,
  toFiniteNumber,
} from '../domain/schema';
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

export function isGodeokXiListing(
  item: Pick<ListingItem, 'complex' | 'building' | 'typeLabel' | 'notes'>
): boolean {
  return isGodeokXiComplex(item.complex);
}

export function isGodeokIparkListing(
  item: Pick<ListingItem, 'complex' | 'building' | 'typeLabel' | 'notes'>
): boolean {
  return isGodeokIparkComplex(item.complex);
}

/**
 * 단일 선언형 스키마(AREA_BANDS.A74: 72~77㎡) 기준 고덕 74 면적 판별
 */
export function isGodeok74Area(areaM2: number | string): boolean {
  return isInAreaBand(areaM2, 'A74');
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
 * 고덕센트럴아이파크 74 전체 활성 매물 요약 (74A/74B 통합, 72~77㎡ 넓은 기준, 고덕자이 참고 제외).
 */
export function computeGodeok74SummaryPrices(listings: ListingItem[]): {
  count: number;
  normalizedCount: number;
  lowestAskingManwon: number;
  latestDealManwon: number;
} {
  const active = listings.filter((l) => isActiveFlag(l.isActive) && isGodeok74Listing(l));
  const normalized = active.filter((l) => isGodeok74TypeLabel(l.typeLabel));

  return {
    count: active.length,
    normalizedCount: normalized.length,
    lowestAskingManwon: pickLowestAsking(active),
    latestDealManwon: pickLatestDeal(active),
  };
}

/**
 * 매물 탭 상단 요약 전용 최저가 (단일 선언형 스키마 AREA_BANDS 사용, 고덕자이 참고 단지 제외).
 */
export function computeAllListingsSummaryPrices(listings: ListingItem[]): {
  godeok74LowestManwon: number;
  foreon59LowestManwon: number;
  foreon84LowestManwon: number;
} {
  const godeok = computeGodeok74SummaryPrices(listings);
  const foreon59 = listings.filter((l) => isForeonBandListing(l, 'A59'));
  const foreon84 = listings.filter((l) => isForeonBandListing(l, 'A84'));

  return {
    godeok74LowestManwon:
      godeok.lowestAskingManwon > 0 ? godeok.lowestAskingManwon : godeok.latestDealManwon,
    foreon59LowestManwon: pickLowestAsking(foreon59) || pickLatestDeal(foreon59),
    foreon84LowestManwon: pickLowestAsking(foreon84) || pickLatestDeal(foreon84),
  };
}

/**
 * 브리핑 요약(최저 호가/실거주 최저가)을 활성 매물 목록으로부터 단일 스키마 기준으로 재계산한다.
 */
export function recomputeBriefingFromListings(
  prev: DeltaBriefingSummary,
  listings: ListingItem[]
): DeltaBriefingSummary {
  const godeokSummary = computeGodeok74SummaryPrices(listings);
  const foreon59 = listings
    .filter((l) => isForeonBandListing(l, 'A59', { liveInOnly: true }))
    .map((l) => toFiniteNumber(l.priceManwon))
    .filter((p) => p > 0);
  const foreon84 = listings
    .filter((l) => isForeonBandListing(l, 'A84', { liveInOnly: true }))
    .map((l) => toFiniteNumber(l.priceManwon))
    .filter((p) => p > 0);

  return {
    ...prev,
    godeok74LowestAskingManwon:
      godeokSummary.lowestAskingManwon > 0 ? godeokSummary.lowestAskingManwon : null,
    foreon59LowestLiveInManwon: foreon59.length > 0 ? Math.min(...foreon59) : null,
    foreon84LowestLiveInManwon: foreon84.length > 0 ? Math.min(...foreon84) : null,
  };
}

/**
 * 기준가 폴백 우선순위 (v5/04 2-3절, 단일 선언형 면적 기준 57~62 / 72~77 / 82~87㎡ 통일):
 * - 고덕 74: 공유 기준가 -> 최신 실거래 -> 최저 호가 -> 수집 매물 최저 -> 수집 실거래 -> 0
 * - 포레온 59/84: deltaBriefing lowestLiveIn -> 활성 실거주 매물 최저가 -> 시뮬레이터 직접 입력 -> 0
 */
export function resolveBaselinePrices(params: {
  assetProfile: AssetProfile;
  deltaBriefing: DeltaBriefingSummary;
  listings: ListingItem[];
  manualForeon59Manwon?: number;
  manualForeon84Manwon?: number;
}): ResolvedBaselinePrices {
  const {
    assetProfile,
    deltaBriefing,
    listings,
    manualForeon59Manwon = 0,
    manualForeon84Manwon = 0,
  } = params;

  const godeok74Stats = computeGodeok74SummaryPrices(listings);
  const godeokXi74Active = listings.filter(
    (l) => isActiveFlag(l.isActive) && isGodeokXiListing(l) && isInAreaBand(l.areaM2, 'A74')
  );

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
    band: 'A59' | 'A84',
    manualPrice: number
  ): { price: number; kb: number; source: string } => {
    const liveInAskings = listings.filter(
      (l) => l.dataSource !== 'MOLIT_OFFICIAL' && isForeonBandListing(l, band, { liveInOnly: true })
    );

    if (briefingPrice && briefingPrice > 0) {
      const matched = liveInAskings.find((l) => toFiniteNumber(l.priceManwon) === briefingPrice);
      return {
        price: briefingPrice,
        kb:
          matched?.kbAssessedPriceManwon && matched.kbAssessedPriceManwon > 0
            ? matched.kbAssessedPriceManwon
            : briefingPrice,
        source: '실거주 최저가',
      };
    }

    const candidates = liveInAskings
      .filter((l) => toFiniteNumber(l.priceManwon) > 0)
      .sort((a, b) => toFiniteNumber(a.priceManwon) - toFiniteNumber(b.priceManwon));

    if (candidates.length > 0) {
      const first = candidates[0];
      const price = toFiniteNumber(first.priceManwon);
      return {
        price,
        kb: first.kbAssessedPriceManwon > 0 ? first.kbAssessedPriceManwon : price,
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

  const f59 = pickForeon(deltaBriefing.foreon59LowestLiveInManwon, 'A59', manualForeon59Manwon);
  const f84 = pickForeon(deltaBriefing.foreon84LowestLiveInManwon, 'A84', manualForeon84Manwon);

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
