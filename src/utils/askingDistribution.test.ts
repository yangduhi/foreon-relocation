import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_RULE_CONFIG } from '../engine/taxAndLoanEngine';
import type { AssetProfile, ListingItem, LoanSimulationConfig } from '../types/domain';
import {
  buildAskingDistribution,
  computeMaxAffordableBudgetManwon,
  detectFloorTierStrict,
  findLatestRealDeal,
} from './askingDistribution';

function makeListing(overrides: Partial<ListingItem> & { id: string; priceManwon: number }): ListingItem {
  return {
    complex: 'OLYMPIC_PARK_FOREON',
    dataSource: 'NAVER_LOCAL_BRIDGE',
    building: '101동',
    areaM2: 59,
    floorInfo: '15층',
    kbAssessedPriceManwon: 0,
    occupancyStatus: 'VACANT',
    isActive: true,
    priceHistory: [],
    firstSeenAtKst: '2026-12-01T09:00:00+09:00',
    observedAtKst: '2026-12-21T09:00:00+09:00',
    notes: '',
    rating: 3,
    ...overrides,
  };
}

test('detectFloorTierStrict parses Korean labels and Naver slash formats', () => {
  assert.equal(detectFloorTierStrict('고층 · 남향'), 'HIGH');
  assert.equal(detectFloorTierStrict('중층'), 'MID');
  assert.equal(detectFloorTierStrict('저층'), 'LOW');
  assert.equal(detectFloorTierStrict('고/35층'), 'HIGH');
  assert.equal(detectFloorTierStrict('중/35층'), 'MID');
  assert.equal(detectFloorTierStrict('저/35층'), 'LOW');
  assert.equal(detectFloorTierStrict('3/35층'), 'LOW');
  assert.equal(detectFloorTierStrict('12/35층'), 'MID');
  assert.equal(detectFloorTierStrict('28/35층'), 'HIGH');
  assert.equal(detectFloorTierStrict('18층 남향'), 'HIGH');
  assert.equal(detectFloorTierStrict('층 미기재'), 'UNKNOWN');
});

test('findLatestRealDeal picks the most recent MOLIT_OFFICIAL transaction', () => {
  const listings: ListingItem[] = [
    makeListing({ id: 'a', priceManwon: 235000, dataSource: 'NAVER_LOCAL_BRIDGE' }),
    makeListing({
      id: 'd1',
      priceManwon: 221000,
      dataSource: 'MOLIT_OFFICIAL',
      dealOrAskingDate: '2026-11-10',
    }),
    makeListing({
      id: 'd2',
      priceManwon: 228000,
      dataSource: 'MOLIT_OFFICIAL',
      dealOrAskingDate: '2026-12-15',
    }),
  ];

  const deal = findLatestRealDeal(listings);
  assert.deepEqual(deal, { priceManwon: 228000, dateLabel: '12.15' });
});

test('buildAskingDistribution builds 3 zones, stacked floor counts, and excludes MOLIT from asking bars', () => {
  const listings: ListingItem[] = [
    makeListing({ id: '1', priceManwon: 220000, floorInfo: '저/35층' }),
    makeListing({ id: '2', priceManwon: 225000, floorInfo: '중/35층' }),
    makeListing({ id: '3', priceManwon: 236500, floorInfo: '고/35층' }),
    makeListing({ id: '4', priceManwon: 236000, floorInfo: '중/35층' }),
    makeListing({ id: '5', priceManwon: 237000, floorInfo: '저/35층' }),
    makeListing({ id: '6', priceManwon: 245000, floorInfo: '고/35층' }),
    makeListing({ id: '7', priceManwon: 255000, floorInfo: '고/35층' }),
    makeListing({ id: '8', priceManwon: 262000, floorInfo: '28/35층' }),
    makeListing({
      id: 'molit',
      priceManwon: 228000,
      dataSource: 'MOLIT_OFFICIAL',
      dealOrAskingDate: '2026-12-18',
    }),
  ];

  const dist = buildAskingDistribution({
    filteredListings: listings,
    segmentListingsForRealDeal: listings,
    maxBudgetManwon: 240000,
  });

  assert.ok(dist);
  assert.equal(dist.totalCount, 8);
  assert.equal(dist.excludedMolitCount, 1);
  assert.equal(dist.recentDealManwon, 228000);
  assert.equal(dist.showLoanRegulation, true);
  assert.equal(dist.zones.length, 3);
  assert.deepEqual(
    dist.zones.map((z) => ({ id: z.id, label: z.label, count: z.count })),
    [
      { id: 'BUDGET', label: '내 예산 내', count: 5 },
      { id: 'OVER', label: '초과', count: 1 },
      { id: 'REGULATION', label: '대출 규제', count: 2 },
    ]
  );

  // 모든 막대 건수 합이 totalCount와 정확히 일치해야 함
  const sumCounts = dist.bins.reduce((acc, b) => acc + b.count, 0);
  assert.equal(sumCounts, dist.totalCount);

  // 대표 캡슐은 저·중·고층이 모두 포함된 막대여야 함
  const labelBin = dist.bins[dist.labelBinIdx];
  assert.ok(labelBin);
  assert.ok(labelBin.highCount > 0 && labelBin.midCount > 0 && labelBin.lowCount > 0);
});

test('computeMaxAffordableBudgetManwon returns a realistic positive budget for Foreon 59', () => {
  const profile: AssetProfile = {
    godeokBaselineSellManwon: 170000,
    existingMortgageManwon: 20000,
    houseAcquisitionManwon: 90000,
    houseHoldYears: 6,
    houseResideYears: 6,
    plannedSellYear: 2027,
    jointOwnershipRatio: [0.5, 0.5],
    cashManwon: 50000,
    overseasStockEvalManwon: 0,
    overseasStockCostManwon: 0,
    overseasStockSplitAccounts: false,
    overseasStockSplitYears: false,
    husbandIncomeManwon: 12000,
    wifeIncomeManwon: 9000,
    husbandPlannedCreditManwon: 5000,
    wifePlannedCreditManwon: 5000,
    customSellBrokerageRatePct: null,
    customBuyBrokerageRatePct: null,
    registrationReserveManwon: null,
    movingAndStorageManwon: 1500,
    interiorReserve59Manwon: 5000,
    interiorReserve84Manwon: 7000,
    foreon59PublicPriceManwon: 140000,
    foreon84PublicPriceManwon: 180000,
    holdingTaxCreditRatePct: 0,
    updatedAt: '2026-12-21T00:00:00+09:00',
    updatedByLabel: 'test',
  };
  const loan: LoanSimulationConfig = {
    mortgageRatePct: 4.0,
    interestType: 'PERIODIC_5Y',
    creditRatePct: 5.0,
    creditType: 'AMORTIZED_5Y',
  };

  const budget = computeMaxAffordableBudgetManwon({
    godeokSellPriceManwon: 170000,
    targetExclusiveAreaM2: 59,
    assetProfile: profile,
    loanConfig: loan,
    ruleConfig: DEFAULT_RULE_CONFIG,
  });

  assert.ok(budget !== null);
  assert.ok(budget >= 180000 && budget <= 260000, `Expected reasonable budget, got ${budget}`);
});
