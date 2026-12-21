import test from 'node:test';
import assert from 'node:assert/strict';
import type { AssetProfile, DeltaBriefingSummary, ListingItem } from '../types/domain';
import {
  computeAllListingsSummaryPrices,
  computeGodeok74SummaryPrices,
  isGodeok74Area,
  isGodeok74Listing,
  resolveBaselinePrices,
} from './baselinePrices';

const baseProfile: AssetProfile = {
  godeokBaselineSellManwon: 0,
  existingMortgageManwon: 0,
  houseAcquisitionManwon: 100000,
  houseHoldYears: 5,
  houseResideYears: 3,
  plannedSellYear: 2027,
  jointOwnershipRatio: [0.5, 0.5],
  cashManwon: 50000,
  overseasStockEvalManwon: 0,
  overseasStockCostManwon: 0,
  overseasStockSplitAccounts: false,
  overseasStockSplitYears: false,
  husbandIncomeManwon: 10000,
  wifeIncomeManwon: 8000,
  husbandPlannedCreditManwon: 0,
  wifePlannedCreditManwon: 0,
  registrationReserveManwon: 200,
  movingAndStorageManwon: 500,
  interiorReserve59Manwon: 3000,
  interiorReserve84Manwon: 4000,
  customSellBrokerageRatePct: null,
  customBuyBrokerageRatePct: null,
  foreon59PublicPriceManwon: 0,
  foreon84PublicPriceManwon: 0,
  holdingTaxCreditRatePct: 0,
  updatedAt: '2026-12-20T09:00:00+09:00',
  updatedByLabel: 'test',
};

const emptyBriefing: DeltaBriefingSummary = {
  sinceKst: '2026-12-20T00:00:00+09:00',
  newListingsCount: 0,
  priceDropCount: 0,
  soldOrRemovedCount: 0,
  newRealDealsCount: 0,
  unreadHighPolicyCount: 0,
  godeok74LatestDealManwon: null,
  godeok74LowestAskingManwon: null,
  foreon59LowestLiveInManwon: null,
  foreon84LowestLiveInManwon: null,
  headlines: [],
};

function makeListing(
  overrides: Partial<ListingItem> & Pick<ListingItem, 'id' | 'complex' | 'areaM2' | 'priceManwon'>
): ListingItem {
  return {
    dataSource: 'NAVER_LOCAL_BRIDGE',
    building: '101동',
    floorInfo: '10층 남향',
    kbAssessedPriceManwon: 0,
    occupancyStatus: 'VACANT',
    isActive: true,
    notes: '',
    rating: 3,
    firstSeenAtKst: '2026-12-20T09:00:00+09:00',
    observedAtKst: '2026-12-20T09:00:00+09:00',
    priceHistory: [],
    ...overrides,
  };
}

test('isGodeok74Area matches unified wide band 72~77m2', () => {
  assert.equal(isGodeok74Area(71.9), false);
  assert.equal(isGodeok74Area(72), true);
  assert.equal(isGodeok74Area(74.9), true);
  assert.equal(isGodeok74Area(77), true);
  assert.equal(isGodeok74Area(77.1), false);
});

test('isGodeok74Listing includes 74A/74B in 73~76.5m2 and Worker-normalized typeLabel=74A while excluding Godeok Xi', () => {
  assert.equal(
    isGodeok74Listing(makeListing({ id: '1', complex: 'GODEOK_CENTRAL_IPARK', areaM2: 74.9, priceManwon: 185000, typeLabel: '74B' })),
    true
  );
  assert.equal(
    isGodeok74Listing(makeListing({ id: '2', complex: 'GODEOK_CENTRAL_IPARK', areaM2: 74.2, priceManwon: 180000, typeLabel: '74A' })),
    true
  );
  assert.equal(
    isGodeok74Listing(makeListing({ id: '3', complex: 'GODEOK_XI_REFERENCE', areaM2: 74.2, priceManwon: 170000, typeLabel: '74A' })),
    false
  );
  assert.equal(
    isGodeok74Listing(makeListing({ id: '4', complex: 'GODEOK_CENTRAL_IPARK', areaM2: 84.9, priceManwon: 210000, typeLabel: '84A' })),
    false
  );
});

test('computeGodeok74SummaryPrices pools 74A/74B together, ignores TENANT_BLOCKED, and excludes Godeok Xi', () => {
  const listings: ListingItem[] = [
    makeListing({
      id: 'ipark-74a-tenant',
      complex: 'GODEOK_CENTRAL_IPARK',
      areaM2: 74.4,
      priceManwon: 185000,
      typeLabel: '74A',
      occupancyStatus: 'TENANT_BLOCKED',
    }),
    makeListing({
      id: 'ipark-74b-lower',
      complex: 'GODEOK_CENTRAL_IPARK',
      areaM2: 74.9,
      priceManwon: 182000,
      typeLabel: '74B',
      occupancyStatus: 'VACANT',
    }),
    makeListing({
      id: 'xi-74-lower',
      complex: 'GODEOK_XI_REFERENCE',
      areaM2: 74.2,
      priceManwon: 165000,
      typeLabel: '74A',
      occupancyStatus: 'VACANT',
    }),
  ];

  const stats = computeGodeok74SummaryPrices(listings);
  assert.equal(stats.count, 2);
  assert.equal(stats.normalizedCount, 2);
  assert.equal(stats.lowestAskingManwon, 182000);
});

test('resolveBaselinePrices and computeAllListingsSummaryPrices never leave Godeok 74 blank when active listings exist', () => {
  const listings: ListingItem[] = [
    makeListing({
      id: 'ipark-74a-tenant',
      complex: 'GODEOK_CENTRAL_IPARK',
      areaM2: 74.4,
      priceManwon: 185000,
      typeLabel: '74A',
      occupancyStatus: 'TENANT_BLOCKED',
    }),
    makeListing({
      id: 'foreon-59-tenant',
      complex: 'OLYMPIC_PARK_FOREON',
      areaM2: 59.9,
      priceManwon: 225000,
      occupancyStatus: 'TENANT_BLOCKED',
    }),
    makeListing({
      id: 'foreon-84-vacant',
      complex: 'OLYMPIC_PARK_FOREON',
      areaM2: 84.9,
      priceManwon: 265000,
      occupancyStatus: 'VACANT',
    }),
    makeListing({
      id: 'xi-74',
      complex: 'GODEOK_XI_REFERENCE',
      areaM2: 74.1,
      priceManwon: 171000,
      typeLabel: '74A',
    }),
  ];

  const resolved = resolveBaselinePrices({
    assetProfile: baseProfile,
    deltaBriefing: emptyBriefing,
    listings,
  });
  assert.equal(resolved.godeokSellManwon, 185000);
  assert.equal(resolved.godeokSourceLabel, '수집 매물 최저');
  assert.equal(resolved.godeokXi74PriceManwon, 171000);

  const tab2Summary = computeAllListingsSummaryPrices(listings);
  assert.equal(tab2Summary.godeok74LowestManwon, 185000);
  assert.equal(tab2Summary.foreon59LowestManwon, 225000);
  assert.equal(tab2Summary.foreon84LowestManwon, 265000);
});

test('computeGodeok74SummaryPrices handles string numeric fields and SQLite boolean isActive=1', () => {
  const rawLike = makeListing({
    id: 'raw-1',
    complex: 'GODEOK_CENTRAL_IPARK',
    areaM2: '74.99' as unknown as number,
    priceManwon: '183500' as unknown as number,
    typeLabel: '74B',
    isActive: 1 as unknown as boolean,
  });
  const stats = computeGodeok74SummaryPrices([rawLike]);
  assert.equal(stats.count, 1);
  assert.equal(stats.lowestAskingManwon, 183500);
});

test('computeGodeok74SummaryPrices falls back to all 72~77m2 when typeLabel is omitted', () => {
  const listings: ListingItem[] = [
    makeListing({ id: 'b1', complex: 'GODEOK_CENTRAL_IPARK', areaM2: 72.0, priceManwon: 183000 }),
    makeListing({ id: 'b2', complex: 'GODEOK_CENTRAL_IPARK', areaM2: 77.0, priceManwon: 187000 }),
    makeListing({ id: 'out', complex: 'GODEOK_CENTRAL_IPARK', areaM2: 71.5, priceManwon: 160000 }),
  ];

  const stats = computeGodeok74SummaryPrices(listings);
  assert.equal(stats.count, 2);
  assert.equal(stats.normalizedCount, 0);
  assert.equal(stats.lowestAskingManwon, 183000);
});
