import type { ListingItem } from '../types/domain';

export type ListingSortKey =
  | 'PRICE_ASC'
  | 'PRICE_DESC'
  | 'RECENT'
  | 'PRICE_DROP'
  | 'RATING_DESC'
  | 'AREA_DESC';

export const LISTING_SORT_OPTIONS: ReadonlyArray<{ key: ListingSortKey; label: string }> = [
  { key: 'PRICE_ASC', label: '낮은 가격순' },
  { key: 'PRICE_DESC', label: '높은 가격순' },
  { key: 'RECENT', label: '최신순' },
  { key: 'PRICE_DROP', label: '호가 인하순' },
  { key: 'RATING_DESC', label: '별점 높은순' },
  { key: 'AREA_DESC', label: '넓은 면적순' },
];

export function getListingSortLabel(key: ListingSortKey): string {
  return LISTING_SORT_OPTIONS.find((opt) => opt.key === key)?.label ?? '낮은 가격순';
}

export function getListingPriceDiffManwon(item: ListingItem): number {
  const hist = item.priceHistory;
  if (!hist || hist.length < 2) return 0;
  return hist[hist.length - 1].priceManwon - hist[hist.length - 2].priceManwon;
}

function getEffectiveTimestamp(item: ListingItem): string {
  return item.observedAtKst || item.dealOrAskingDate || item.firstSeenAtKst || '';
}

function comparePositivePriceAsc(a: ListingItem, b: ListingItem): number {
  const pa = a.priceManwon > 0 ? a.priceManwon : Number.MAX_SAFE_INTEGER;
  const pb = b.priceManwon > 0 ? b.priceManwon : Number.MAX_SAFE_INTEGER;
  return pa - pb;
}

export function sortListings(items: readonly ListingItem[], sortKey: ListingSortKey): ListingItem[] {
  return [...items].sort((a, b) => {
    let cmp = 0;
    switch (sortKey) {
      case 'PRICE_ASC':
        cmp = comparePositivePriceAsc(a, b);
        break;
      case 'PRICE_DESC':
        cmp = (b.priceManwon || 0) - (a.priceManwon || 0);
        break;
      case 'RECENT':
        cmp = getEffectiveTimestamp(b).localeCompare(getEffectiveTimestamp(a));
        break;
      case 'PRICE_DROP': {
        const da = getListingPriceDiffManwon(a);
        const db = getListingPriceDiffManwon(b);
        // 하락폭이 큰(음수가 더 작은) 항목을 앞으로 배치
        cmp = da - db;
        break;
      }
      case 'RATING_DESC':
        cmp = (b.rating || 0) - (a.rating || 0);
        break;
      case 'AREA_DESC':
        cmp = (b.areaM2 || 0) - (a.areaM2 || 0);
        break;
    }
    if (cmp !== 0) return cmp;
    const priceTie = comparePositivePriceAsc(a, b);
    if (priceTie !== 0) return priceTie;
    return a.id.localeCompare(b.id);
  });
}
