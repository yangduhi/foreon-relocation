import { evaluateUpgradeAffordability } from '../engine/taxAndLoanEngine';
import type {
  AssetProfile,
  ListingItem,
  LoanSimulationConfig,
  RuleConfig,
} from '../types/domain';

export type FloorTier = 'LOW' | 'MID' | 'HIGH' | 'UNKNOWN';

export const LOAN_REGULATION_THRESHOLD_MANWON = 250000;

/**
 * 매물의 층수 문자열을 저·중·고층으로 분류합니다.
 * 네이버 단축 표기("고/35층", "중/35층", "저/35층", "12/35층")와 일반 표기("18층", "고층")를 모두 지원합니다.
 */
export function detectFloorTierStrict(floorInfo: string): FloorTier {
  const s = (floorInfo ?? '').trim();
  if (!s) return 'UNKNOWN';

  if (/고층/.test(s) || /(?:^|[\s·,(])고(?:\s*\/|\s*$|[\s·,)])/.test(s)) return 'HIGH';
  if (/중층/.test(s) || /(?:^|[\s·,(])중(?:\s*\/|\s*$|[\s·,)])/.test(s)) return 'MID';
  if (/저층/.test(s) || /(?:^|[\s·,(])저(?:\s*\/|\s*$|[\s·,)])/.test(s)) return 'LOW';

  const ratioMatch = s.match(/(\d+)\s*\/\s*(\d+)/);
  if (ratioMatch) {
    const floor = Number(ratioMatch[1]);
    const total = Number(ratioMatch[2]);
    if (Number.isFinite(floor) && floor > 0) {
      if (Number.isFinite(total) && total >= 6) {
        const pct = floor / total;
        if (floor <= 5 || pct <= 0.25) return 'LOW';
        if (floor >= 16 || pct >= 0.65) return 'HIGH';
        return 'MID';
      }
      if (floor <= 5) return 'LOW';
      if (floor <= 15) return 'MID';
      return 'HIGH';
    }
  }

  const floorMatch = s.match(/(\d+)\s*층/);
  if (floorMatch) {
    const f = Number(floorMatch[1]);
    if (Number.isFinite(f) && f > 0) {
      if (f <= 5) return 'LOW';
      if (f <= 15) return 'MID';
      return 'HIGH';
    }
  }

  return 'UNKNOWN';
}

/**
 * 포레온 59㎡ / 84㎡ 선택 시 현재 자산·대출 설정으로 과부족 0원 이상이 되는
 * 최대 매수 가능가(내 가용 예산)를 이진 탐색으로 역산합니다.
 */
export function computeMaxAffordableBudgetManwon(params: {
  godeokSellPriceManwon: number;
  targetExclusiveAreaM2: 59 | 84;
  assetProfile: AssetProfile;
  loanConfig: LoanSimulationConfig;
  ruleConfig: RuleConfig;
}): number | null {
  const { godeokSellPriceManwon, targetExclusiveAreaM2, assetProfile, loanConfig, ruleConfig } = params;
  if (godeokSellPriceManwon <= 0) return null;

  const interiorReserve =
    targetExclusiveAreaM2 === 59
      ? assetProfile.interiorReserve59Manwon
      : assetProfile.interiorReserve84Manwon;

  const canAfford = (priceManwon: number): boolean => {
    const res = evaluateUpgradeAffordability({
      godeokSellPriceManwon,
      existingMortgageManwon: assetProfile.existingMortgageManwon,
      houseAcquisitionManwon: assetProfile.houseAcquisitionManwon,
      houseHoldYears: assetProfile.houseHoldYears,
      houseResideYears: assetProfile.houseResideYears,
      plannedSellYear: assetProfile.plannedSellYear,
      jointOwnershipRatio: assetProfile.jointOwnershipRatio,
      cashManwon: assetProfile.cashManwon,
      overseasStockEvalManwon: 0,
      overseasStockCostManwon: 0,
      overseasStockSplitAccounts: false,
      overseasStockSplitYears: false,
      targetBuyPriceManwon: priceManwon,
      targetKbAssessedPriceManwon: priceManwon,
      targetExclusiveAreaM2,
      targetOccupancyStatus: 'VACANT',
      customSellBrokerageRatePct: assetProfile.customSellBrokerageRatePct,
      customBuyBrokerageRatePct: assetProfile.customBuyBrokerageRatePct,
      registrationReserveManwon: assetProfile.registrationReserveManwon,
      movingAndStorageManwon: assetProfile.movingAndStorageManwon,
      interiorReserveManwon: interiorReserve,
      husbandIncomeManwon: assetProfile.husbandIncomeManwon,
      wifeIncomeManwon: assetProfile.wifeIncomeManwon,
      husbandPlannedCreditManwon: assetProfile.husbandPlannedCreditManwon,
      wifePlannedCreditManwon: assetProfile.wifePlannedCreditManwon,
      mortgageRatePct: loanConfig.mortgageRatePct,
      interestType: loanConfig.interestType,
      creditRatePct: loanConfig.creditRatePct,
      creditType: loanConfig.creditType,
      config: ruleConfig,
    });
    return res.surplusOrShortfallManwon >= 0;
  };

  let lo = 50000; // 5억
  let hi = 450000; // 45억
  if (!canAfford(lo)) return null;
  if (canAfford(hi)) return hi;

  // 100만원 단위로 수렴
  while (hi - lo > 100) {
    const mid = Math.floor((lo + hi) / 200) * 100;
    if (mid <= lo) break;
    if (canAfford(mid)) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  return lo;
}

export interface DistributionBin {
  idx: number;
  fromManwon: number;
  toManwon: number;
  centerManwon: number;
  count: number;
  sharePct: number;
  highCount: number;
  midCount: number;
  lowCount: number;
  unknownCount: number;
  isPeak: boolean;
  isMedianBin: boolean;
  listingIds: string[];
}

export interface DistributionZone {
  id: 'BUDGET' | 'OVER' | 'REGULATION' | 'ALL';
  label: string;
  fromPct: number;
  widthPct: number;
  count: number;
}

export interface AskingDistributionModel {
  min: number;
  max: number;
  axisMin: number;
  axisMax: number;
  median: number;
  avg: number;
  totalCount: number;
  maxCount: number;
  peakBinIdx: number;
  labelBinIdx: number;
  bins: DistributionBin[];
  recentDealManwon: number | null;
  recentDealDateLabel: string | null;
  maxBudgetManwon: number | null;
  showLoanRegulation: boolean;
  zones: DistributionZone[];
  excludedMolitCount: number;
}

export function findLatestRealDeal(
  segmentListings: ListingItem[]
): { priceManwon: number; dateLabel: string | null } | null {
  const deals = segmentListings.filter(
    (item) => item.dataSource === 'MOLIT_OFFICIAL' && item.priceManwon > 0
  );
  if (deals.length === 0) return null;

  const sorted = [...deals].sort((a, b) => {
    const ka = a.dealOrAskingDate || a.observedAtKst || '';
    const kb = b.dealOrAskingDate || b.observedAtKst || '';
    return kb.localeCompare(ka);
  });

  const latest = sorted[0];
  const rawDate = latest.dealOrAskingDate || latest.observedAtKst || '';
  const m = rawDate.match(/(\d{4})-(\d{2})-(\d{2})/);
  const dateLabel = m ? `${Number(m[2])}.${Number(m[3])}` : null;

  return {
    priceManwon: latest.priceManwon,
    dateLabel,
  };
}

export function buildAskingDistribution(params: {
  filteredListings: ListingItem[];
  segmentListingsForRealDeal: ListingItem[];
  maxBudgetManwon: number | null;
  binCount?: number;
}): AskingDistributionModel | null {
  const { filteredListings, segmentListingsForRealDeal, maxBudgetManwon, binCount = 8 } = params;

  const validAll = filteredListings.filter((l) => l.priceManwon > 0);
  if (validAll.length === 0) return null;

  // 호가 막대는 국토부 실거래를 제외하고 집계하되, 실거래만 필터링된 경우 전체 유지
  const askingOnly = validAll.filter((l) => l.dataSource !== 'MOLIT_OFFICIAL');
  const sourceItems = askingOnly.length > 0 ? askingOnly : validAll;
  const excludedMolitCount = askingOnly.length > 0 ? validAll.length - askingOnly.length : 0;

  const sortedPrices = sourceItems.map((l) => l.priceManwon).sort((a, b) => a - b);
  const min = sortedPrices[0];
  const max = sortedPrices[sortedPrices.length - 1];
  const mid = Math.floor(sortedPrices.length / 2);
  const median =
    sortedPrices.length % 2 === 1
      ? sortedPrices[mid]
      : Math.round((sortedPrices[mid - 1] + sortedPrices[mid]) / 2);
  const avg = Math.round(sortedPrices.reduce((acc, p) => acc + p, 0) / sortedPrices.length);

  const latestDeal = findLatestRealDeal(segmentListingsForRealDeal);
  const recentDealManwon = latestDeal?.priceManwon ?? null;
  const recentDealDateLabel = latestDeal?.dateLabel ?? null;

  // 25억 대출 규제선은 분포 최고가가 24억 이상이거나 내 예산이 25억 이상일 때만 표시
  // (자이 등 23억 이하 단지에서는 불필요한 규제선 노출 방지)
  const showLoanRegulation =
    max >= 240000 || (maxBudgetManwon !== null && maxBudgetManwon >= LOAN_REGULATION_THRESHOLD_MANWON);

  if (sourceItems.length < 3 || max <= min) {
    return {
      min,
      max,
      axisMin: min,
      axisMax: max,
      median,
      avg,
      totalCount: sourceItems.length,
      maxCount: sourceItems.length,
      peakBinIdx: 0,
      labelBinIdx: 0,
      bins: [],
      recentDealManwon,
      recentDealDateLabel,
      maxBudgetManwon,
      showLoanRegulation,
      zones: [],
      excludedMolitCount,
    };
  }

  const axisMin = min;
  const axisMax = max;
  const span = axisMax - axisMin;
  const step = span / binCount;

  const buckets: ListingItem[][] = Array.from({ length: binCount }, () => []);
  for (const item of sourceItems) {
    const idx = Math.min(binCount - 1, Math.max(0, Math.floor((item.priceManwon - axisMin) / step)));
    buckets[idx].push(item);
  }

  const counts = buckets.map((b) => b.length);
  const maxCount = Math.max(1, ...counts);
  const peakBinIdx = counts.indexOf(maxCount);
  const medianBinIdx = Math.min(binCount - 1, Math.max(0, Math.floor((median - axisMin) / step)));

  const bins: DistributionBin[] = buckets.map((items, idx) => {
    let highCount = 0;
    let midCount = 0;
    let lowCount = 0;
    let unknownCount = 0;
    for (const item of items) {
      const tier = detectFloorTierStrict(item.floorInfo);
      if (tier === 'HIGH') highCount += 1;
      else if (tier === 'MID') midCount += 1;
      else if (tier === 'LOW') lowCount += 1;
      else unknownCount += 1;
    }
    const fromManwon = Math.round(axisMin + step * idx);
    const toManwon = idx === binCount - 1 ? axisMax : Math.round(axisMin + step * (idx + 1));
    return {
      idx,
      fromManwon,
      toManwon,
      centerManwon: Math.round((fromManwon + toManwon) / 2),
      count: items.length,
      sharePct: Math.round((items.length / sourceItems.length) * 100),
      highCount,
      midCount,
      lowCount,
      unknownCount,
      isPeak: idx === peakBinIdx && items.length > 0,
      isMedianBin: idx === medianBinIdx,
      listingIds: items.map((i) => i.id),
    };
  });

  // 대표 캡슐 막대 선정: 저·중·고층이 모두 있는 막대 중 최다 건수 우선, 없으면 최다 건수 막대
  let labelBinIdx = peakBinIdx;
  let bestScore = -1;
  for (const b of bins) {
    if (b.count === 0) continue;
    const tierVariety =
      (b.highCount > 0 ? 1 : 0) + (b.midCount > 0 ? 1 : 0) + (b.lowCount > 0 ? 1 : 0);
    // 층수 다양성(3종 모두 존재)을 강하게 우대하되, 너무 작은 막대는 피하도록 가중
    const score = tierVariety * 1000 + b.count * 10;
    if (score > bestScore) {
      bestScore = score;
      labelBinIdx = b.idx;
    }
  }

  // 3존 배경 밴딩 및 존별 매물 수 계산
  const toPct = (price: number) => Math.min(100, Math.max(0, ((price - axisMin) / span) * 100));
  const zones: DistributionZone[] = [];

  const hasBudget = maxBudgetManwon !== null && maxBudgetManwon > 0;
  const regThreshold = LOAN_REGULATION_THRESHOLD_MANWON;

  if (hasBudget && showLoanRegulation) {
    const budget = maxBudgetManwon;
    if (budget < regThreshold) {
      const budgetPct = toPct(budget);
      const regPct = toPct(regThreshold);

      const budgetCount = sourceItems.filter((i) => i.priceManwon <= budget).length;
      const overCount = sourceItems.filter(
        (i) => i.priceManwon > budget && i.priceManwon <= regThreshold
      ).length;
      const regCount = sourceItems.filter((i) => i.priceManwon > regThreshold).length;

      if (budgetPct > 0 || budgetCount > 0) {
        zones.push({
          id: 'BUDGET',
          label: '내 예산 내',
          fromPct: 0,
          widthPct: budgetPct,
          count: budgetCount,
        });
      }
      if (regPct > budgetPct || overCount > 0) {
        zones.push({
          id: 'OVER',
          label: '초과',
          fromPct: budgetPct,
          widthPct: Math.max(0, regPct - budgetPct),
          count: overCount,
        });
      }
      if (regPct < 100 || regCount > 0) {
        zones.push({
          id: 'REGULATION',
          label: '대출 규제',
          fromPct: regPct,
          widthPct: Math.max(0, 100 - regPct),
          count: regCount,
        });
      }
    } else {
      // 내 예산이 25억 이상인 경우: 25억 이하(내 예산 내) / 25억 초과(대출 규제)
      const regPct = toPct(regThreshold);
      const safeCount = sourceItems.filter((i) => i.priceManwon <= regThreshold).length;
      const regCount = sourceItems.filter((i) => i.priceManwon > regThreshold).length;
      if (regPct > 0 || safeCount > 0) {
        zones.push({
          id: 'BUDGET',
          label: '내 예산 내',
          fromPct: 0,
          widthPct: regPct,
          count: safeCount,
        });
      }
      if (regPct < 100 || regCount > 0) {
        zones.push({
          id: 'REGULATION',
          label: '대출 규제',
          fromPct: regPct,
          widthPct: Math.max(0, 100 - regPct),
          count: regCount,
        });
      }
    }
  } else if (hasBudget) {
    const budget = maxBudgetManwon;
    const budgetPct = toPct(budget);
    const budgetCount = sourceItems.filter((i) => i.priceManwon <= budget).length;
    const overCount = sourceItems.filter((i) => i.priceManwon > budget).length;
    if (budgetPct > 0 || budgetCount > 0) {
      zones.push({
        id: 'BUDGET',
        label: '내 예산 내',
        fromPct: 0,
        widthPct: budgetPct,
        count: budgetCount,
      });
    }
    if (budgetPct < 100 || overCount > 0) {
      zones.push({
        id: 'OVER',
        label: '초과',
        fromPct: budgetPct,
        widthPct: Math.max(0, 100 - budgetPct),
        count: overCount,
      });
    }
  } else if (showLoanRegulation) {
    const regPct = toPct(regThreshold);
    const safeCount = sourceItems.filter((i) => i.priceManwon <= regThreshold).length;
    const regCount = sourceItems.filter((i) => i.priceManwon > regThreshold).length;
    if (regPct > 0 || safeCount > 0) {
      zones.push({
        id: 'OVER',
        label: '25억 이하',
        fromPct: 0,
        widthPct: regPct,
        count: safeCount,
      });
    }
    if (regPct < 100 || regCount > 0) {
      zones.push({
        id: 'REGULATION',
        label: '대출 규제',
        fromPct: regPct,
        widthPct: Math.max(0, 100 - regPct),
        count: regCount,
      });
    }
  } else {
    zones.push({
      id: 'ALL',
      label: '전체 호가',
      fromPct: 0,
      widthPct: 100,
      count: sourceItems.length,
    });
  }

  return {
    min,
    max,
    axisMin,
    axisMax,
    median,
    avg,
    totalCount: sourceItems.length,
    maxCount,
    peakBinIdx,
    labelBinIdx,
    bins,
    recentDealManwon,
    recentDealDateLabel,
    maxBudgetManwon,
    showLoanRegulation,
    zones,
    excludedMolitCount,
  };
}
