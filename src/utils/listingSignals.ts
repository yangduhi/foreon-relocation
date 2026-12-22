import { isForeonComplex, isInAreaBand } from '../domain/schema';
import { isActiveFlag } from '../domain/schema';
import type { ListingItem, PriceHistoryEntry } from '../types/domain';
import { detectFloorTierStrict } from './askingDistribution';
import { isGodeok74Listing, isGodeokXiListing } from './baselinePrices';

export type SignalWindowDays = 7 | 14 | 30;
export type SignalTabKey = 'PRICE_DROP' | 'SUSPECTED_SOLD' | 'PRICE_RISE';
export type SignalComplexSegment = 'ALL' | 'GODEOK_74' | 'FOREON_59' | 'FOREON_84' | 'GODEOK_XI_REF';
export type SignalXiAreaSub = 'ALL' | '59' | '74' | '84';

export interface PriceChangeSignal {
  item: ListingItem;
  initialPriceManwon: number;
  prevPriceManwon: number;
  currentPriceManwon: number;
  cumulativeDiffManwon: number;
  stepDiffManwon: number;
  changedAtKst: string;
}

export interface SuspectedSoldSignal {
  item: ListingItem;
  firstSeenAtKst: string;
  disappearedAtKst: string;
  exposureDays: number;
  isLikelyRelisted: boolean;
  floorMatched: boolean;
  isQuickDropSold: boolean;
  lastDropManwon: number;
}

export interface ListingSignalsResult {
  windowDays: SignalWindowDays;
  priceDrops: PriceChangeSignal[];
  priceRises: PriceChangeSignal[];
  suspectedSold: SuspectedSoldSignal[];
  relistedSuspected: SuspectedSoldSignal[];
  counts: {
    priceDrop: number;
    suspectedSold: number;
    priceRise: number;
    relisted: number;
  };
}

export interface ComputeListingSignalsOptions {
  listings: readonly ListingItem[];
  windowDays: SignalWindowDays;
  segment: SignalComplexSegment;
  xiAreaSub?: SignalXiAreaSub;
  nowMs?: number;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const QUICK_DROP_WINDOW_MS = 14 * MS_PER_DAY;
const RELIST_AREA_TOLERANCE_M2 = 0.5;

function parseKstMs(iso: string | undefined | null): number {
  if (!iso) return Number.NaN;
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

function normalizeBuildingKey(building: string | undefined | null): string {
  if (!building) return '';
  return building
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/동$/, '');
}

function extractFloorNumber(floorInfo: string | undefined | null): number | null {
  if (!floorInfo) return null;
  const slashMatch = floorInfo.match(/(\d+)\s*\//);
  if (slashMatch) return Number(slashMatch[1]);
  const floorMatch = floorInfo.match(/(\d+)\s*층/);
  if (floorMatch) return Number(floorMatch[1]);
  return null;
}

function isFloorCompatible(a: string | undefined, b: string | undefined): boolean {
  if (!a || !b) return false;
  const na = a.trim().toLowerCase().replace(/\s+/g, '');
  const nb = b.trim().toLowerCase().replace(/\s+/g, '');
  if (!na || !nb) return false;
  if (na === nb) return true;

  const numA = extractFloorNumber(a);
  const numB = extractFloorNumber(b);
  if (numA !== null && numB !== null) {
    return numA === numB;
  }

  const tierA = detectFloorTierStrict(a);
  const tierB = detectFloorTierStrict(b);
  return tierA !== 'UNKNOWN' && tierA === tierB;
}

function matchesSegment(
  item: ListingItem,
  segment: SignalComplexSegment,
  xiAreaSub: SignalXiAreaSub
): boolean {
  const isXi = isGodeokXiListing(item);
  if (segment === 'GODEOK_XI_REF') {
    if (!isXi) return false;
    if (xiAreaSub === '59') return isInAreaBand(item.areaM2, 'A59');
    if (xiAreaSub === '74') return isInAreaBand(item.areaM2, 'A74');
    if (xiAreaSub === '84') return isInAreaBand(item.areaM2, 'A84');
    return true;
  }
  // 고덕자이(GODEOK_XI_REFERENCE)는 참고 단지이므로 기본 집계에서 제외
  if (isXi) return false;
  if (segment === 'ALL') return true;
  if (segment === 'GODEOK_74') return isGodeok74Listing(item);
  if (segment === 'FOREON_59') return isForeonComplex(item.complex) && isInAreaBand(item.areaM2, 'A59');
  if (segment === 'FOREON_84') return isForeonComplex(item.complex) && isInAreaBand(item.areaM2, 'A84');
  return true;
}

function findLatestInWindowChange(
  history: readonly PriceHistoryEntry[],
  cutoffMs: number
): { index: number; changedMs: number } | null {
  if (!history || history.length < 2) return null;
  for (let i = history.length - 1; i >= 1; i -= 1) {
    const curr = history[i];
    const prev = history[i - 1];
    if (!curr || !prev) continue;
    if (curr.priceManwon === prev.priceManwon) continue;
    const ms = parseKstMs(curr.observedAtKst);
    if (Number.isFinite(ms) && ms >= cutoffMs) {
      return { index: i, changedMs: ms };
    }
  }
  return null;
}

function checkQuickDropBeforeDisappear(
  history: readonly PriceHistoryEntry[],
  disappearedMs: number
): { isQuickDropSold: boolean; lastDropManwon: number } {
  if (!history || history.length < 2 || !Number.isFinite(disappearedMs)) {
    return { isQuickDropSold: false, lastDropManwon: 0 };
  }
  for (let i = history.length - 1; i >= 1; i -= 1) {
    const curr = history[i];
    const prev = history[i - 1];
    if (!curr || !prev) continue;
    const diff = curr.priceManwon - prev.priceManwon;
    if (diff === 0) continue;
    // 마지막 실제 가격 변경이 인하가 아니면 급매 소진 추정 아님
    if (diff > 0) return { isQuickDropSold: false, lastDropManwon: 0 };
    const dropMs = parseKstMs(curr.observedAtKst);
    if (!Number.isFinite(dropMs)) return { isQuickDropSold: false, lastDropManwon: 0 };
    const gapMs = disappearedMs - dropMs;
    if (gapMs >= 0 && gapMs <= QUICK_DROP_WINDOW_MS) {
      return { isQuickDropSold: true, lastDropManwon: diff };
    }
    return { isQuickDropSold: false, lastDropManwon: 0 };
  }
  return { isQuickDropSold: false, lastDropManwon: 0 };
}

export function formatSignalTitle(item: ListingItem): string {
  let complexLabel = '매물';
  if (isForeonComplex(item.complex)) {
    const band = isInAreaBand(item.areaM2, 'A59')
      ? '59'
      : isInAreaBand(item.areaM2, 'A84')
        ? '84'
        : `${Math.round(item.areaM2)}`;
    complexLabel = `포레온 ${band}`;
  } else if (isGodeok74Listing(item)) {
    complexLabel = '고덕 74';
  } else if (isGodeokXiListing(item)) {
    const band = isInAreaBand(item.areaM2, 'A59')
      ? '59'
      : isInAreaBand(item.areaM2, 'A74')
        ? '74'
        : isInAreaBand(item.areaM2, 'A84')
          ? '84'
          : `${Math.round(item.areaM2)}`;
    complexLabel = `자이 ${band}`;
  }

  const parts = [complexLabel];
  if (item.building?.trim()) parts.push(item.building.trim());
  if (item.floorInfo?.trim()) parts.push(item.floorInfo.trim());
  return parts.join(' · ');
}

export function formatExposureDays(days: number): string {
  if (!Number.isFinite(days) || days < 1) return '1일 미만 노출';
  return `${Math.floor(days)}일 노출`;
}

export function computeListingSignals({
  listings,
  windowDays,
  segment,
  xiAreaSub = 'ALL',
  nowMs = Date.now(),
}: ComputeListingSignalsOptions): ListingSignalsResult {
  const cutoffMs = nowMs - windowDays * MS_PER_DAY;

  // 재등록 의심 매칭용 활성 호가 매물 풀 (전체 활성 매물 대상)
  const activeAskingPool = listings.filter(
    (item) => item.dataSource !== 'MOLIT_OFFICIAL' && isActiveFlag(item.isActive)
  );

  const priceDrops: PriceChangeSignal[] = [];
  const priceRises: PriceChangeSignal[] = [];
  const suspectedSold: SuspectedSoldSignal[] = [];
  const relistedSuspected: SuspectedSoldSignal[] = [];

  for (const item of listings) {
    if (item.dataSource === 'MOLIT_OFFICIAL') continue;
    if (!matchesSegment(item, segment, xiAreaSub)) continue;

    const active = isActiveFlag(item.isActive);

    if (active) {
      const latestChange = findLatestInWindowChange(item.priceHistory, cutoffMs);
      if (!latestChange) continue;

      const hist = item.priceHistory;
      const initialPriceManwon = hist[0].priceManwon;
      const prevPriceManwon = hist[latestChange.index - 1].priceManwon;
      const currentPriceManwon = hist[latestChange.index].priceManwon;
      const stepDiffManwon = currentPriceManwon - prevPriceManwon;
      const cumulativeDiffManwon = currentPriceManwon - initialPriceManwon;

      const signal: PriceChangeSignal = {
        item,
        initialPriceManwon,
        prevPriceManwon,
        currentPriceManwon,
        cumulativeDiffManwon,
        stepDiffManwon,
        changedAtKst: hist[latestChange.index].observedAtKst,
      };

      if (stepDiffManwon < 0) {
        priceDrops.push(signal);
      } else if (stepDiffManwon > 0) {
        priceRises.push(signal);
      }
    } else {
      const disappearedMs = parseKstMs(item.observedAtKst);
      if (!Number.isFinite(disappearedMs) || disappearedMs < cutoffMs) continue;

      const firstSeenMs = parseKstMs(item.firstSeenAtKst);
      const exposureDays =
        Number.isFinite(firstSeenMs) && disappearedMs >= firstSeenMs
          ? Math.floor((disappearedMs - firstSeenMs) / MS_PER_DAY)
          : 0;

      const targetBldg = normalizeBuildingKey(item.building);
      let isLikelyRelisted = false;
      let floorMatched = false;

      if (targetBldg) {
        for (const candidate of activeAskingPool) {
          if (candidate.id === item.id) continue;
          if (candidate.complex !== item.complex) continue;
          if (normalizeBuildingKey(candidate.building) !== targetBldg) continue;
          if (Math.abs(candidate.areaM2 - item.areaM2) > RELIST_AREA_TOLERANCE_M2) continue;

          isLikelyRelisted = true;
          if (isFloorCompatible(item.floorInfo, candidate.floorInfo)) {
            floorMatched = true;
            break;
          }
        }
      }

      const { isQuickDropSold, lastDropManwon } = checkQuickDropBeforeDisappear(
        item.priceHistory,
        disappearedMs
      );

      const soldSignal: SuspectedSoldSignal = {
        item,
        firstSeenAtKst: item.firstSeenAtKst,
        disappearedAtKst: item.observedAtKst,
        exposureDays,
        isLikelyRelisted,
        floorMatched,
        isQuickDropSold,
        lastDropManwon,
      };

      if (isLikelyRelisted) {
        relistedSuspected.push(soldSignal);
      } else {
        suspectedSold.push(soldSignal);
      }
    }
  }

  priceDrops.sort((a, b) => {
    const timeDiff = parseKstMs(b.changedAtKst) - parseKstMs(a.changedAtKst);
    if (timeDiff !== 0) return timeDiff;
    return a.stepDiffManwon - b.stepDiffManwon;
  });

  priceRises.sort((a, b) => {
    const timeDiff = parseKstMs(b.changedAtKst) - parseKstMs(a.changedAtKst);
    if (timeDiff !== 0) return timeDiff;
    return b.stepDiffManwon - a.stepDiffManwon;
  });

  const sortSold = (a: SuspectedSoldSignal, b: SuspectedSoldSignal) => {
    const timeDiff = parseKstMs(b.disappearedAtKst) - parseKstMs(a.disappearedAtKst);
    if (timeDiff !== 0) return timeDiff;
    if (a.isQuickDropSold !== b.isQuickDropSold) return a.isQuickDropSold ? -1 : 1;
    if (a.floorMatched !== b.floorMatched) return a.floorMatched ? -1 : 1;
    return a.item.priceManwon - b.item.priceManwon;
  };

  suspectedSold.sort(sortSold);
  relistedSuspected.sort(sortSold);

  return {
    windowDays,
    priceDrops,
    priceRises,
    suspectedSold,
    relistedSuspected,
    counts: {
      priceDrop: priceDrops.length,
      suspectedSold: suspectedSold.length,
      priceRise: priceRises.length,
      relisted: relistedSuspected.length,
    },
  };
}
