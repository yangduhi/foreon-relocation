import test from 'node:test';
import assert from 'node:assert/strict';
import type { ListingItem } from '../types/domain';
import { getListingPriceDiffManwon, sortListings } from './listingSort';

function makeListing(overrides: Partial<ListingItem> & { id: string }): ListingItem {
  return {
    complex: 'OLYMPIC_PARK_FOREON',
    dataSource: 'NAVER_LOCAL_BRIDGE',
    building: '101동',
    areaM2: 59.9,
    floorInfo: '10/35층',
    priceManwon: 220000,
    kbAssessedPriceManwon: 215000,
    occupancyStatus: 'VACANT',
    isActive: true,
    priceHistory: [{ priceManwon: 220000, observedAtKst: '2026-12-01T10:00:00+09:00' }],
    firstSeenAtKst: '2026-12-01T10:00:00+09:00',
    observedAtKst: '2026-12-01T10:00:00+09:00',
    notes: '',
    rating: 3,
    ...overrides,
  };
}

const SAMPLE: ListingItem[] = [
  makeListing({
    id: 'a',
    priceManwon: 240000,
    areaM2: 84.9,
    rating: 5,
    observedAtKst: '2026-12-10T09:00:00+09:00',
    priceHistory: [
      { priceManwon: 245000, observedAtKst: '2026-12-05T09:00:00+09:00' },
      { priceManwon: 240000, observedAtKst: '2026-12-10T09:00:00+09:00' },
    ],
  }),
  makeListing({
    id: 'b',
    priceManwon: 210000,
    areaM2: 59.9,
    rating: 2,
    observedAtKst: '2026-12-18T12:00:00+09:00',
    priceHistory: [
      { priceManwon: 210000, observedAtKst: '2026-12-18T12:00:00+09:00' },
    ],
  }),
  makeListing({
    id: 'c',
    priceManwon: 225000,
    areaM2: 74.9,
    rating: 4,
    observedAtKst: '2026-12-15T08:00:00+09:00',
    priceHistory: [
      { priceManwon: 235000, observedAtKst: '2026-12-10T08:00:00+09:00' },
      { priceManwon: 225000, observedAtKst: '2026-12-15T08:00:00+09:00' },
    ],
  }),
];

test('sortListings supports price asc/desc, recent, price drop, rating, and area without mutating input', () => {
  const beforeIds = SAMPLE.map((i) => i.id);

  assert.deepEqual(
    sortListings(SAMPLE, 'PRICE_ASC').map((i) => i.id),
    ['b', 'c', 'a']
  );
  assert.deepEqual(
    sortListings(SAMPLE, 'PRICE_DESC').map((i) => i.id),
    ['a', 'c', 'b']
  );
  assert.deepEqual(
    sortListings(SAMPLE, 'RECENT').map((i) => i.id),
    ['b', 'c', 'a']
  );
  assert.deepEqual(
    sortListings(SAMPLE, 'PRICE_DROP').map((i) => i.id),
    ['c', 'a', 'b']
  );
  assert.deepEqual(
    sortListings(SAMPLE, 'RATING_DESC').map((i) => i.id),
    ['a', 'c', 'b']
  );
  assert.deepEqual(
    sortListings(SAMPLE, 'AREA_DESC').map((i) => i.id),
    ['a', 'c', 'b']
  );

  // Input array must remain untouched
  assert.deepEqual(
    SAMPLE.map((i) => i.id),
    beforeIds
  );
  assert.equal(getListingPriceDiffManwon(SAMPLE[2]), -10000);
});
