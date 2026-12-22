import assert from 'node:assert/strict';
import test from 'node:test';
import type { ListingItem } from '../types/domain';
import { computeListingSignals, formatExposureDays, formatSignalTitle } from './listingSignals';

const NOW_ISO = '2026-12-22T15:00:00+09:00';
const NOW_MS = Date.parse(NOW_ISO);

function makeListing(overrides: Partial<ListingItem>): ListingItem {
  return {
    id: 'l-default',
    complex: 'OLYMPIC_PARK_FOREON',
    dataSource: 'NAVER_LOCAL_BRIDGE',
    building: '101동',
    areaM2: 59.98,
    typeLabel: '59A',
    floorInfo: '15/35층',
    priceManwon: 235000,
    kbAssessedPriceManwon: 230000,
    occupancyStatus: 'MOVE_OUT_AGREED',
    isActive: true,
    priceHistory: [{ priceManwon: 235000, observedAtKst: '2026-12-10T09:00:00+09:00' }],
    firstSeenAtKst: '2026-12-10T09:00:00+09:00',
    observedAtKst: '2026-12-22T09:00:00+09:00',
    notes: '',
    rating: 3,
    ...overrides,
  };
}

test('classifies price drops and price rises with cumulative and step diffs across 7/14/30d windows', () => {
  const listings: ListingItem[] = [
    // 2일 전 인하 (최초 24.5억 -> 24.1억 -> 23.8억)
    makeListing({
      id: 'drop-recent',
      building: '102동',
      priceManwon: 238000,
      priceHistory: [
        { priceManwon: 245000, observedAtKst: '2026-12-01T09:00:00+09:00' },
        { priceManwon: 241000, observedAtKst: '2026-12-10T09:00:00+09:00' },
        { priceManwon: 238000, observedAtKst: '2026-12-20T09:00:00+09:00' },
      ],
    }),
    // 10일 전 인하 (7일 밖, 14일 안)
    makeListing({
      id: 'drop-10d',
      building: '103동',
      priceManwon: 230000,
      priceHistory: [
        { priceManwon: 235000, observedAtKst: '2026-12-01T09:00:00+09:00' },
        { priceManwon: 230000, observedAtKst: '2026-12-12T09:00:00+09:00' },
      ],
    }),
    // 20일 전 인상 (14일 밖, 30일 안)
    makeListing({
      id: 'rise-20d',
      building: '104동',
      priceManwon: 248000,
      priceHistory: [
        { priceManwon: 242000, observedAtKst: '2026-12-01T09:00:00+09:00' },
        { priceManwon: 248000, observedAtKst: '2026-12-02T09:00:00+09:00' },
      ],
    }),
    // 실거래는 제외
    makeListing({
      id: 'molit-ignored',
      dataSource: 'MOLIT_OFFICIAL',
      priceManwon: 225000,
      priceHistory: [
        { priceManwon: 230000, observedAtKst: '2026-12-10T09:00:00+09:00' },
        { priceManwon: 225000, observedAtKst: '2026-12-21T09:00:00+09:00' },
      ],
    }),
  ];

  const r7 = computeListingSignals({ listings, windowDays: 7, segment: 'ALL', nowMs: NOW_MS });
  assert.equal(r7.counts.priceDrop, 1);
  assert.equal(r7.counts.priceRise, 0);
  assert.equal(r7.priceDrops[0].item.id, 'drop-recent');
  assert.equal(r7.priceDrops[0].initialPriceManwon, 245000);
  assert.equal(r7.priceDrops[0].prevPriceManwon, 241000);
  assert.equal(r7.priceDrops[0].currentPriceManwon, 238000);
  assert.equal(r7.priceDrops[0].cumulativeDiffManwon, -7000);
  assert.equal(r7.priceDrops[0].stepDiffManwon, -3000);

  const r14 = computeListingSignals({ listings, windowDays: 14, segment: 'ALL', nowMs: NOW_MS });
  assert.equal(r14.counts.priceDrop, 2);
  assert.equal(r14.counts.priceRise, 0);

  const r30 = computeListingSignals({ listings, windowDays: 30, segment: 'ALL', nowMs: NOW_MS });
  assert.equal(r30.counts.priceDrop, 2);
  assert.equal(r30.counts.priceRise, 1);
  assert.equal(r30.priceRises[0].item.id, 'rise-20d');
  assert.equal(r30.priceRises[0].stepDiffManwon, 6000);
});

test('excludes likely relisted items from suspectedSold count and flags quick-drop sold within 14d', () => {
  const listings: ListingItem[] = [
    // 활성 매물: 205동 59.95㎡ (재등록 매칭 대상)
    makeListing({
      id: 'active-205',
      building: '205동',
      areaM2: 59.95,
      floorInfo: '고/35층',
      isActive: true,
    }),
    // 비활성 매물 1: 205동 59.80㎡ -> ±0.5㎡ 이내 활성 매물 존재 -> 재등록 의심으로 분리
    makeListing({
      id: 'relisted-205',
      building: '205',
      areaM2: 59.8,
      floorInfo: '고층',
      isActive: false,
      firstSeenAtKst: '2026-12-15T09:00:00+09:00',
      observedAtKst: '2026-12-22T09:00:00+09:00',
    }),
    // 비활성 매물 2: 301동 -> 활성 매물 없음 + 소멸 3일 전 인하 -> 매매 추정 + 급매 소진 추정
    makeListing({
      id: 'quick-drop-sold',
      building: '301동',
      areaM2: 84.9,
      isActive: false,
      priceManwon: 258000,
      firstSeenAtKst: '2026-12-10T09:00:00+09:00',
      observedAtKst: '2026-12-21T20:00:00+09:00',
      priceHistory: [
        { priceManwon: 265000, observedAtKst: '2026-12-10T09:00:00+09:00' },
        { priceManwon: 258000, observedAtKst: '2026-12-18T09:00:00+09:00' },
      ],
    }),
    // 비활성 매물 3: 302동 -> 소멸 20일 전 인하(14일 초과) -> 일반 매매 추정
    makeListing({
      id: 'normal-sold',
      building: '302동',
      areaM2: 84.9,
      isActive: false,
      priceManwon: 262000,
      firstSeenAtKst: '2026-11-25T09:00:00+09:00',
      observedAtKst: '2026-12-22T09:00:00+09:00',
      priceHistory: [
        { priceManwon: 266000, observedAtKst: '2026-11-25T09:00:00+09:00' },
        { priceManwon: 262000, observedAtKst: '2026-12-01T09:00:00+09:00' },
      ],
    }),
  ];

  const res = computeListingSignals({ listings, windowDays: 7, segment: 'ALL', nowMs: NOW_MS });
  assert.equal(res.counts.suspectedSold, 2);
  assert.equal(res.counts.relisted, 1);

  assert.equal(res.relistedSuspected[0].item.id, 'relisted-205');
  assert.equal(res.relistedSuspected[0].isLikelyRelisted, true);
  assert.equal(res.relistedSuspected[0].floorMatched, true);

  // 최근 소멸 순: normal-sold (12/22 09:00) -> quick-drop-sold (12/21 20:00)
  assert.equal(res.suspectedSold[0].item.id, 'normal-sold');
  assert.equal(res.suspectedSold[0].isQuickDropSold, false);
  assert.equal(res.suspectedSold[0].exposureDays, 27);

  assert.equal(res.suspectedSold[1].item.id, 'quick-drop-sold');
  assert.equal(res.suspectedSold[1].isQuickDropSold, true);
  assert.equal(res.suspectedSold[1].lastDropManwon, -7000);
  assert.equal(res.suspectedSold[1].exposureDays, 11);
});

test('excludes GODEOK_XI_REFERENCE from ALL segment and includes it when GODEOK_XI_REF is selected', () => {
  const listings: ListingItem[] = [
    makeListing({
      id: 'xi-drop',
      complex: 'GODEOK_XI_REFERENCE',
      building: '109동',
      areaM2: 74.5,
      isActive: true,
      priceManwon: 155000,
      priceHistory: [
        { priceManwon: 160000, observedAtKst: '2026-12-15T09:00:00+09:00' },
        { priceManwon: 155000, observedAtKst: '2026-12-21T09:00:00+09:00' },
      ],
    }),
  ];

  const allRes = computeListingSignals({ listings, windowDays: 7, segment: 'ALL', nowMs: NOW_MS });
  assert.equal(allRes.counts.priceDrop, 0);

  const xiAll = computeListingSignals({
    listings,
    windowDays: 7,
    segment: 'GODEOK_XI_REF',
    xiAreaSub: 'ALL',
    nowMs: NOW_MS,
  });
  assert.equal(xiAll.counts.priceDrop, 1);

  const xi59 = computeListingSignals({
    listings,
    windowDays: 7,
    segment: 'GODEOK_XI_REF',
    xiAreaSub: '59',
    nowMs: NOW_MS,
  });
  assert.equal(xi59.counts.priceDrop, 0);
});

test('formats signal titles and exposure days cleanly', () => {
  const item = makeListing({ building: '102동', floorInfo: '고/35층', areaM2: 59.9 });
  assert.equal(formatSignalTitle(item), '포레온 59 · 102동 · 고/35층');
  assert.equal(formatExposureDays(0), '1일 미만 노출');
  assert.equal(formatExposureDays(5), '5일 노출');
});
