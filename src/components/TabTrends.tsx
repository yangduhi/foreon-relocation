import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Flame,
  Inbox,
  Landmark,
  RefreshCw,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { isActiveFlag, isForeonComplex, isInAreaBand } from '../domain/schema';
import type { ListingItem } from '../types/domain';
import { isGodeok74Listing, isGodeokXiListing } from '../utils/baselinePrices';
import { formatCompactEok, formatKstShort, formatSignedManwon } from '../utils/format';
import { triggerHaptic } from '../utils/haptics';
import {
  computeListingSignals,
  formatExposureDays,
  formatSignalTitle,
  type SignalComplexSegment,
  type SignalTabKey,
  type SignalWindowDays,
  type SignalXiAreaSub,
} from '../utils/listingSignals';

interface TabTrendsProps {
  listings: readonly ListingItem[];
  onApplyToSimulator: (listing: ListingItem) => void;
}

const SEGMENTS: ReadonlyArray<{ id: SignalComplexSegment; label: string }> = [
  { id: 'ALL', label: '전체' },
  { id: 'GODEOK_74', label: '고덕74' },
  { id: 'FOREON_59', label: '포레온59' },
  { id: 'FOREON_84', label: '포레온84' },
  { id: 'GODEOK_XI_REF', label: '자이' },
];

const WINDOW_OPTIONS: ReadonlyArray<{ days: SignalWindowDays; label: string }> = [
  { days: 7, label: '7일' },
  { days: 14, label: '14일' },
  { days: 30, label: '30일' },
];

function matchesTrendSegment(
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
  if (isXi) return false;
  if (segment === 'ALL') return true;
  if (segment === 'GODEOK_74') return isGodeok74Listing(item);
  if (segment === 'FOREON_59') return isForeonComplex(item.complex) && isInAreaBand(item.areaM2, 'A59');
  if (segment === 'FOREON_84') return isForeonComplex(item.complex) && isInAreaBand(item.areaM2, 'A84');
  return true;
}

function getDealSortDate(item: ListingItem): string {
  return item.dealOrAskingDate || item.observedAtKst || item.firstSeenAtKst || '';
}

function formatDealDate(item: ListingItem): string {
  const raw = item.dealOrAskingDate || item.observedAtKst || '';
  if (raw.length >= 10) return raw.slice(0, 10);
  return '-';
}

export const TabTrends: React.FC<TabTrendsProps> = ({ listings, onApplyToSimulator }) => {
  const [segment, setSegment] = useState<SignalComplexSegment>('ALL');
  const [xiAreaSub, setXiAreaSub] = useState<SignalXiAreaSub>('ALL');
  const [windowDays, setWindowDays] = useState<SignalWindowDays>(7);
  const [activeTab, setActiveTab] = useState<SignalTabKey>('PRICE_DROP');
  const [showRelisted, setShowRelisted] = useState(false);
  const [dealsLimit, setDealsLimit] = useState(12);

  const signals = useMemo(
    () =>
      computeListingSignals({
        listings,
        windowDays,
        segment,
        xiAreaSub,
      }),
    [listings, windowDays, segment, xiAreaSub]
  );

  const quickDropSoldCount = useMemo(
    () => signals.suspectedSold.filter((s) => s.isQuickDropSold).length,
    [signals.suspectedSold]
  );

  // 일별 감지 분포 (최근 최대 7개 관측일)
  const dailyTimeline = useMemo(() => {
    const map = new Map<string, { dateKey: string; drop: number; sold: number; rise: number }>();
    const bump = (iso: string, field: 'drop' | 'sold' | 'rise') => {
      if (!iso || iso.length < 10) return;
      const dateKey = iso.slice(5, 10).replace('-', '/');
      const cur = map.get(dateKey) ?? { dateKey, drop: 0, sold: 0, rise: 0 };
      cur[field] += 1;
      map.set(dateKey, cur);
    };
    for (const s of signals.priceDrops) bump(s.changedAtKst, 'drop');
    for (const s of signals.suspectedSold) bump(s.disappearedAtKst, 'sold');
    for (const s of signals.priceRises) bump(s.changedAtKst, 'rise');

    const rows = Array.from(map.values()).sort((a, b) => a.dateKey.localeCompare(b.dateKey));
    return rows.slice(-7);
  }, [signals]);

  const maxDailyTotal = useMemo(
    () => Math.max(1, ...dailyTimeline.map((d) => d.drop + d.sold + d.rise)),
    [dailyTimeline]
  );

  // 국토부 실거래가 리스트
  const realDeals = useMemo(() => {
    return listings
      .filter(
        (item) =>
          item.dataSource === 'MOLIT_OFFICIAL' &&
          item.priceManwon > 0 &&
          matchesTrendSegment(item, segment, xiAreaSub)
      )
      .sort((a, b) => getDealSortDate(b).localeCompare(getDealSortDate(a)));
  }, [listings, segment, xiAreaSub]);

  // 현재 세그먼트 활성 최저 호가 (실거래 갭 비교용)
  const lowestAskingManwon = useMemo(() => {
    const prices = listings
      .filter(
        (item) =>
          item.dataSource !== 'MOLIT_OFFICIAL' &&
          isActiveFlag(item.isActive) &&
          item.priceManwon > 0 &&
          matchesTrendSegment(item, segment, xiAreaSub)
      )
      .map((item) => item.priceManwon);
    return prices.length > 0 ? Math.min(...prices) : 0;
  }, [listings, segment, xiAreaSub]);

  const latestDeal = realDeals[0] ?? null;
  const dealVsAskingGap =
    latestDeal && lowestAskingManwon > 0 ? lowestAskingManwon - latestDeal.priceManwon : null;

  const totalSignals =
    signals.counts.priceDrop + signals.counts.suspectedSold + signals.counts.priceRise;

  const dropPct = totalSignals > 0 ? (signals.counts.priceDrop / totalSignals) * 100 : 0;
  const soldPct = totalSignals > 0 ? (signals.counts.suspectedSold / totalSignals) * 100 : 0;
  const risePct = totalSignals > 0 ? (signals.counts.priceRise / totalSignals) * 100 : 0;

  const activeEmpty =
    (activeTab === 'PRICE_DROP' && signals.priceDrops.length === 0) ||
    (activeTab === 'SUSPECTED_SOLD' && signals.suspectedSold.length === 0) ||
    (activeTab === 'PRICE_RISE' && signals.priceRises.length === 0);

  const emptyMessage =
    activeTab === 'PRICE_DROP'
      ? `최근 ${windowDays}일간 호가가 내려간 매물이 없습니다.`
      : activeTab === 'SUSPECTED_SOLD'
        ? `최근 ${windowDays}일간 매매로 추정되는 소멸 매물이 없습니다.`
        : `최근 ${windowDays}일간 호가가 오른 매물이 없습니다.`;

  const handleWidenWindow = () => {
    triggerHaptic('light');
    if (windowDays === 7) setWindowDays(14);
    else if (windowDays === 14) setWindowDays(30);
  };

  return (
    <div className="flex w-full min-w-0 flex-col gap-4 pb-6" style={{ wordBreak: 'keep-all' }}>
      {/* 1. 5개 단지 한눈에 보이는 iOS 세그먼트 컨트롤 + 기간(7/14/30일) */}
      <section className="flex flex-col gap-2.5" aria-label="동향 필터">
        <div
          className="apple-ios-segmented grid-cols-5"
          role="tablist"
          aria-label="단지 및 평형 선택"
        >
          {SEGMENTS.map((seg) => {
            const active = segment === seg.id;
            return (
              <button
                key={seg.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  triggerHaptic('light');
                  setSegment(seg.id);
                  setDealsLimit(12);
                }}
                className={`apple-pressable apple-ios-segmented-btn px-1 ${active ? 'is-active' : ''}`}
                style={{
                  fontSize: 'var(--text-caption)',
                  fontWeight: active ? 600 : 500,
                  whiteSpace: 'nowrap',
                }}
              >
                {seg.label}
              </button>
            );
          })}
        </div>

        {segment === 'GODEOK_XI_REF' && (
          <div
            className="apple-ios-segmented grid-cols-4"
            role="group"
            aria-label="고덕자이 평형 필터"
          >
            {(
              [
                { id: 'ALL', label: '전체' },
                { id: '59', label: '59㎡' },
                { id: '74', label: '74㎡' },
                { id: '84', label: '84㎡' },
              ] as Array<{ id: SignalXiAreaSub; label: string }>
            ).map((sub) => {
              const active = xiAreaSub === sub.id;
              return (
                <button
                  key={sub.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    triggerHaptic('light');
                    setXiAreaSub(sub.id);
                  }}
                  className={`apple-pressable apple-ios-segmented-btn px-1 ${active ? 'is-active' : ''}`}
                  style={{
                    fontSize: 'var(--text-caption)',
                    fontWeight: active ? 600 : 500,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {sub.label}
                </button>
              );
            })}
          </div>
        )}

        <div className="flex items-center justify-between gap-2 px-1">
          <span
            className="font-semibold"
            style={{ fontSize: 'var(--text-subhead)', color: 'var(--apple-label-secondary)' }}
          >
            시그널 감지 요약
          </span>
          <div
            className="apple-ios-segmented grid-cols-3"
            role="group"
            aria-label="조회 기간"
            style={{ borderRadius: '9999px' }}
          >
            {WINDOW_OPTIONS.map((opt) => {
              const active = windowDays === opt.days;
              return (
                <button
                  key={opt.days}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    triggerHaptic('light');
                    setWindowDays(opt.days);
                  }}
                  className={`apple-pressable apple-ios-segmented-btn numeric px-3 ${active ? 'is-active' : ''}`}
                  style={{
                    minHeight: '2.25rem',
                    borderRadius: '9999px',
                    fontSize: 'var(--text-caption)',
                    fontWeight: 600,
                    color: active ? 'var(--apple-blue-text)' : 'var(--apple-label-secondary)',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 2. 시그널 상세 시각화 카드 (KPI 4종 + 비중 캡슐 바 + 일별 감지 추이) */}
      <section className="card flex flex-col gap-4 p-4" aria-label="시그널 요약 시각화">
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              setActiveTab('PRICE_DROP');
            }}
            className="apple-pressable flex flex-col items-start gap-1 rounded-2xl border-0 p-3 text-left"
            style={{
              background:
                activeTab === 'PRICE_DROP' ? 'var(--apple-green-tint)' : 'var(--apple-bg-elevated-secondary)',
            }}
          >
            <span
              className="inline-flex items-center gap-1 font-medium"
              style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-green-text)' }}
            >
              <TrendingDown size={13} strokeWidth={2} aria-hidden="true" />
              호가 인하
            </span>
            <span
              className="numeric font-bold"
              style={{
                fontSize: '1.375rem',
                letterSpacing: '-0.02em',
                color: 'var(--apple-label-primary)',
              }}
            >
              {signals.counts.priceDrop}건
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              setActiveTab('SUSPECTED_SOLD');
            }}
            className="apple-pressable flex flex-col items-start gap-1 rounded-2xl border-0 p-3 text-left"
            style={{
              background:
                activeTab === 'SUSPECTED_SOLD'
                  ? 'var(--apple-orange-tint)'
                  : 'var(--apple-bg-elevated-secondary)',
            }}
          >
            <span
              className="inline-flex items-center gap-1 font-medium"
              style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-orange-text)' }}
            >
              <Flame size={13} strokeWidth={2} aria-hidden="true" />
              매매 추정
            </span>
            <span
              className="numeric font-bold"
              style={{
                fontSize: '1.375rem',
                letterSpacing: '-0.02em',
                color: 'var(--apple-label-primary)',
              }}
            >
              {signals.counts.suspectedSold}건
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              setActiveTab('SUSPECTED_SOLD');
            }}
            className="apple-pressable flex flex-col items-start gap-1 rounded-2xl border-0 p-3 text-left"
            style={{ background: 'var(--apple-bg-elevated-secondary)' }}
          >
            <span
              className="inline-flex items-center gap-1 font-medium"
              style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-red-text)' }}
            >
              급매 소진
            </span>
            <span
              className="numeric font-bold"
              style={{
                fontSize: '1.375rem',
                letterSpacing: '-0.02em',
                color: 'var(--apple-label-primary)',
              }}
            >
              {quickDropSoldCount}건
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              setActiveTab('PRICE_RISE');
            }}
            className="apple-pressable flex flex-col items-start gap-1 rounded-2xl border-0 p-3 text-left"
            style={{
              background:
                activeTab === 'PRICE_RISE' ? 'var(--apple-blue-tint)' : 'var(--apple-bg-elevated-secondary)',
            }}
          >
            <span
              className="inline-flex items-center gap-1 font-medium"
              style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-blue-text)' }}
            >
              <TrendingUp size={13} strokeWidth={2} aria-hidden="true" />
              호가 인상
            </span>
            <span
              className="numeric font-bold"
              style={{
                fontSize: '1.375rem',
                letterSpacing: '-0.02em',
                color: 'var(--apple-label-primary)',
              }}
            >
              {signals.counts.priceRise}건
            </span>
          </button>
        </div>

        {/* 시그널 비중 캡슐 막대 */}
        {totalSignals > 0 && (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span
                className="font-medium"
                style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}
              >
                최근 {windowDays}일 시그널 비중
              </span>
              <span
                className="numeric font-semibold"
                style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}
              >
                총 {totalSignals}건
              </span>
            </div>
            <div
              className="flex h-3 w-full overflow-hidden rounded-full"
              style={{ background: 'var(--apple-bg-tertiary)' }}
              role="img"
              aria-label={`호가 인하 ${signals.counts.priceDrop}건, 매매 추정 ${signals.counts.suspectedSold}건, 호가 인상 ${signals.counts.priceRise}건`}
            >
              {dropPct > 0 && (
                <div
                  style={{
                    width: `${dropPct}%`,
                    background: 'var(--apple-green-graphic)',
                    transition: 'width 240ms cubic-bezier(0.16, 1, 0.3, 1)',
                  }}
                />
              )}
              {soldPct > 0 && (
                <div
                  style={{
                    width: `${soldPct}%`,
                    background: 'var(--apple-orange-graphic)',
                    transition: 'width 240ms cubic-bezier(0.16, 1, 0.3, 1)',
                  }}
                />
              )}
              {risePct > 0 && (
                <div
                  style={{
                    width: `${risePct}%`,
                    background: 'var(--apple-blue)',
                    transition: 'width 240ms cubic-bezier(0.16, 1, 0.3, 1)',
                  }}
                />
              )}
            </div>
          </div>
        )}

        {/* 일별 감지 추이 미니 캡슐 차트 */}
        {dailyTimeline.length > 0 && (
          <div
            className="flex flex-col gap-2 pt-3"
            style={{ borderTop: '0.5px solid var(--apple-separator)' }}
          >
            <div className="flex items-center justify-between">
              <span
                className="font-medium"
                style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}
              >
                일자별 감지 추이
              </span>
              <span
                style={{ fontSize: '0.6875rem', color: 'var(--apple-label-tertiary)' }}
              >
                09:00 · 20:00 수집 기준
              </span>
            </div>
            <div className="grid gap-2 pt-1" style={{ gridTemplateColumns: `repeat(${dailyTimeline.length}, minmax(0, 1fr))` }}>
              {dailyTimeline.map((day) => {
                const total = day.drop + day.sold + day.rise;
                const heightPct = Math.max(18, Math.round((total / maxDailyTotal) * 100));
                return (
                  <div key={day.dateKey} className="flex flex-col items-center gap-1">
                    <span
                      className="numeric font-semibold"
                      style={{ fontSize: '0.6875rem', color: 'var(--apple-label-secondary)' }}
                    >
                      {total}
                    </span>
                    <div className="flex h-16 w-full max-w-[1.375rem] items-end justify-center">
                      <div
                        className="flex w-full flex-col-reverse overflow-hidden rounded-t-[6px] rounded-b-[2px]"
                        style={{ height: `${heightPct}%` }}
                      >
                        {day.drop > 0 && (
                          <div
                            style={{
                              flexGrow: day.drop,
                              background: 'var(--apple-green-graphic)',
                            }}
                          />
                        )}
                        {day.sold > 0 && (
                          <div
                            style={{
                              flexGrow: day.sold,
                              background: 'var(--apple-orange-graphic)',
                            }}
                          />
                        )}
                        {day.rise > 0 && (
                          <div
                            style={{
                              flexGrow: day.rise,
                              background: 'var(--apple-blue)',
                            }}
                          />
                        )}
                      </div>
                    </div>
                    <span
                      className="numeric"
                      style={{ fontSize: '0.6875rem', color: 'var(--apple-label-tertiary)' }}
                    >
                      {day.dateKey}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* 3. 시그널 상세 목록 (iOS Inset Grouped List) */}
      <section className="flex flex-col gap-2.5" aria-label="시그널 상세 목록">
        <div
          className="apple-ios-segmented grid-cols-3"
          role="tablist"
          aria-label="시그널 세부 분류"
        >
          {(
            [
              { key: 'PRICE_DROP', label: '호가 인하', count: signals.counts.priceDrop },
              { key: 'SUSPECTED_SOLD', label: '매매 추정', count: signals.counts.suspectedSold },
              { key: 'PRICE_RISE', label: '호가 인상', count: signals.counts.priceRise },
            ] as Array<{ key: SignalTabKey; label: string; count: number }>
          ).map((tab) => {
            const selected = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => {
                  triggerHaptic('light');
                  setActiveTab(tab.key);
                }}
                className={`apple-pressable apple-ios-segmented-btn flex-row gap-1 px-2 ${selected ? 'is-active' : ''}`}
                style={{
                  fontSize: 'var(--text-caption)',
                  fontWeight: 600,
                  whiteSpace: 'nowrap',
                }}
              >
                <span>{tab.label}</span>
                <span
                  className="numeric"
                  style={{
                    color: selected ? 'var(--apple-blue-text)' : 'var(--apple-label-tertiary)',
                  }}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="card overflow-hidden">
          {activeEmpty ? (
            <div className="flex flex-col items-center justify-center gap-2 px-4 py-8 text-center">
              <Inbox
                size={22}
                strokeWidth={1.6}
                style={{ color: 'var(--apple-label-tertiary)' }}
                aria-hidden="true"
              />
              <p
                className="m-0"
                style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}
              >
                {emptyMessage}
              </p>
              {windowDays < 30 ? (
                <button
                  type="button"
                  onClick={handleWidenWindow}
                  className="apple-pressable inline-flex items-center rounded-full border-0 px-4 font-semibold"
                  style={{
                    minHeight: 'var(--touch-min)',
                    fontSize: 'var(--text-caption)',
                    background: 'var(--apple-blue-tint)',
                    color: 'var(--apple-blue-text)',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {windowDays === 7 ? '14일로 기간 넓히기' : '30일로 기간 넓히기'}
                </button>
              ) : (
                <p
                  className="m-0"
                  style={{ fontSize: '0.6875rem', color: 'var(--apple-label-tertiary)' }}
                >
                  09:00·20:00 수집이 쌓이면 시그널이 자동으로 표시됩니다.
                </p>
              )}
            </div>
          ) : activeTab === 'PRICE_DROP' || activeTab === 'PRICE_RISE' ? (
            <div className="flex flex-col divide-y" style={{ borderColor: 'var(--apple-separator)' }}>
              {(activeTab === 'PRICE_DROP' ? signals.priceDrops : signals.priceRises).map((sig) => {
                const isDrop = activeTab === 'PRICE_DROP';
                const accentColor = isDrop ? 'var(--apple-green-text)' : 'var(--apple-orange-text)';
                return (
                  <button
                    key={sig.item.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      onApplyToSimulator(sig.item);
                    }}
                    className="apple-pressable flex w-full items-center gap-2 border-0 bg-transparent px-4 py-3 text-left"
                    style={{ minHeight: 'var(--touch-min)' }}
                  >
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <div className="flex w-full items-center justify-between gap-2">
                        <span
                          className="truncate font-semibold"
                          style={{ fontSize: 'var(--text-subhead)', color: 'var(--apple-label-primary)' }}
                        >
                          {formatSignalTitle(sig.item)}
                        </span>
                        <span
                          className="numeric shrink-0 whitespace-nowrap font-semibold"
                          style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-primary)' }}
                        >
                          {formatCompactEok(sig.initialPriceManwon)} → {formatCompactEok(sig.currentPriceManwon)}
                        </span>
                      </div>
                      <div
                        className="flex w-full items-center justify-between gap-2"
                        style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}
                      >
                        <span className="truncate">
                          <span className="numeric whitespace-nowrap font-semibold" style={{ color: accentColor }}>
                            누적 {formatSignedManwon(sig.cumulativeDiffManwon)}
                          </span>
                          <span className="numeric whitespace-nowrap">
                            {' '}· 직전 {formatSignedManwon(sig.stepDiffManwon)}
                          </span>
                        </span>
                        <span
                          className="numeric shrink-0 whitespace-nowrap"
                          style={{ color: 'var(--apple-label-tertiary)' }}
                        >
                          {formatKstShort(sig.changedAtKst)}
                        </span>
                      </div>
                    </div>
                    <ChevronRight
                      size={16}
                      strokeWidth={1.75}
                      className="shrink-0"
                      style={{ color: 'var(--apple-label-tertiary)' }}
                      aria-hidden="true"
                    />
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-col divide-y" style={{ borderColor: 'var(--apple-separator)' }}>
              {signals.suspectedSold.map((sig) => (
                <button
                  key={sig.item.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    onApplyToSimulator(sig.item);
                  }}
                  className="apple-pressable flex w-full items-center gap-2 border-0 bg-transparent px-4 py-3 text-left"
                  style={{ minHeight: 'var(--touch-min)' }}
                >
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <div className="flex w-full items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span
                          className="truncate font-semibold"
                          style={{ fontSize: 'var(--text-subhead)', color: 'var(--apple-label-primary)' }}
                        >
                          {formatSignalTitle(sig.item)}
                        </span>
                        {sig.isQuickDropSold && (
                          <span
                            className="inline-flex shrink-0 items-center gap-0.5 rounded-full px-1.5 py-0.5 font-semibold whitespace-nowrap"
                            style={{
                              fontSize: '0.6875rem',
                              background: 'var(--apple-orange-tint)',
                              color: 'var(--apple-orange-text)',
                            }}
                          >
                            <Flame size={11} strokeWidth={2} aria-hidden="true" />
                            급매 소진
                          </span>
                        )}
                      </div>
                      <span
                        className="numeric shrink-0 whitespace-nowrap font-semibold"
                        style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-primary)' }}
                      >
                        {formatCompactEok(sig.item.priceManwon)}
                      </span>
                    </div>
                    <div
                      className="flex w-full items-center justify-between gap-2"
                      style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}
                    >
                      <span className="truncate">
                        <span className="numeric whitespace-nowrap">{formatExposureDays(sig.exposureDays)}</span>
                        {sig.isQuickDropSold && sig.lastDropManwon < 0 && (
                          <span
                            className="numeric whitespace-nowrap"
                            style={{ color: 'var(--apple-orange-text)' }}
                          >
                            {' '}· 소멸 전 {formatSignedManwon(sig.lastDropManwon)}
                          </span>
                        )}
                      </span>
                      <span
                        className="numeric shrink-0 whitespace-nowrap"
                        style={{ color: 'var(--apple-label-tertiary)' }}
                      >
                        {formatKstShort(sig.disappearedAtKst)} 감지
                      </span>
                    </div>
                  </div>
                  <ChevronRight
                    size={16}
                    strokeWidth={1.75}
                    className="shrink-0"
                    style={{ color: 'var(--apple-label-tertiary)' }}
                    aria-hidden="true"
                  />
                </button>
              ))}
            </div>
          )}

          {/* 재등록 의심 분리 섹션 */}
          {activeTab === 'SUSPECTED_SOLD' && signals.relistedSuspected.length > 0 && (
            <div style={{ borderTop: '0.5px solid var(--apple-separator)' }}>
              <button
                type="button"
                aria-expanded={showRelisted}
                onClick={() => {
                  triggerHaptic('light');
                  setShowRelisted((prev) => !prev);
                }}
                className="apple-pressable flex w-full items-center justify-between gap-2 border-0 bg-transparent px-4 py-2.5 text-left"
                style={{
                  minHeight: 'var(--touch-min)',
                  fontSize: 'var(--text-caption)',
                  color: 'var(--apple-label-secondary)',
                }}
              >
                <span className="inline-flex min-w-0 items-center gap-1.5 truncate font-medium">
                  <RefreshCw size={13} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    재등록·중개사 변경 추정{' '}
                    <span className="numeric whitespace-nowrap font-semibold">
                      {signals.relistedSuspected.length}건
                    </span>
                    {' '}(매매 추정 제외)
                  </span>
                </span>
                {showRelisted ? (
                  <ChevronUp size={15} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
                ) : (
                  <ChevronDown size={15} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
                )}
              </button>
              {showRelisted && (
                <div
                  className="flex flex-col divide-y px-4 pb-2"
                  style={{ borderColor: 'var(--apple-separator)' }}
                >
                  {signals.relistedSuspected.map((sig) => (
                    <button
                      key={sig.item.id}
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        onApplyToSimulator(sig.item);
                      }}
                      className="apple-pressable flex w-full flex-col gap-0.5 border-0 bg-transparent py-2 text-left"
                      style={{ minHeight: 'var(--touch-min)' }}
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span
                          className="truncate font-medium"
                          style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-primary)' }}
                        >
                          {formatSignalTitle(sig.item)}
                        </span>
                        <span
                          className="numeric shrink-0 whitespace-nowrap font-semibold"
                          style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}
                        >
                          {formatCompactEok(sig.item.priceManwon)}
                        </span>
                      </div>
                      <div
                        className="flex w-full items-center justify-between gap-2"
                        style={{ fontSize: '0.6875rem', color: 'var(--apple-label-tertiary)' }}
                      >
                        <span className="truncate">
                          동일 동·면적 활성 매물 존재{sig.floorMatched ? ' (층 일치)' : ''}
                        </span>
                        <span className="numeric shrink-0 whitespace-nowrap">
                          {formatKstShort(sig.disappearedAtKst)} 감지
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* 4. 국토부 실거래가 리스트 (MOLIT_OFFICIAL) */}
      <section className="flex flex-col gap-2.5" aria-label="국토부 실거래가 내역">
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-1.5">
            <Landmark
              size={15}
              strokeWidth={1.75}
              style={{ color: 'var(--apple-orange-text)' }}
              aria-hidden="true"
            />
            <span
              className="font-semibold"
              style={{ fontSize: 'var(--text-subhead)', color: 'var(--apple-label-primary)' }}
            >
              국토부 실거래가
            </span>
            <span
              className="apple-pill-orange numeric rounded-full px-2 py-0.5 font-semibold"
              style={{ fontSize: '0.6875rem' }}
            >
              {realDeals.length}건
            </span>
          </div>
          {dealVsAskingGap !== null && (
            <span
              className="numeric font-medium"
              style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}
            >
              최저 호가와 {formatCompactEok(dealVsAskingGap, true)}
            </span>
          )}
        </div>

        <div className="card overflow-hidden">
          {realDeals.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-1.5 px-4 py-7 text-center">
              <Landmark
                size={20}
                strokeWidth={1.6}
                style={{ color: 'var(--apple-label-tertiary)' }}
                aria-hidden="true"
              />
              <p
                className="m-0"
                style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}
              >
                선택한 조건의 국토부 실거래 내역이 아직 없습니다.
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-col divide-y" style={{ borderColor: 'var(--apple-separator)' }}>
                {realDeals.slice(0, dealsLimit).map((deal) => {
                  const gap =
                    lowestAskingManwon > 0 ? lowestAskingManwon - deal.priceManwon : null;
                  return (
                    <button
                      key={deal.id}
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        onApplyToSimulator(deal);
                      }}
                      className="apple-pressable flex w-full items-center gap-2 border-0 bg-transparent px-4 py-3 text-left"
                      style={{ minHeight: 'var(--touch-min)' }}
                    >
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <div className="flex w-full items-center justify-between gap-2">
                          <span
                            className="truncate font-semibold"
                            style={{ fontSize: 'var(--text-subhead)', color: 'var(--apple-label-primary)' }}
                          >
                            {formatSignalTitle(deal)}
                          </span>
                          <span
                            className="numeric shrink-0 whitespace-nowrap font-bold"
                            style={{ fontSize: 'var(--text-subhead)', color: 'var(--apple-orange-text)' }}
                          >
                            {formatCompactEok(deal.priceManwon)}
                          </span>
                        </div>
                        <div
                          className="flex w-full items-center justify-between gap-2"
                          style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}
                        >
                          <span className="truncate">
                            <span className="numeric whitespace-nowrap">계약 {formatDealDate(deal)}</span>
                            <span className="numeric whitespace-nowrap"> · {deal.areaM2}㎡</span>
                          </span>
                          {gap !== null && (
                            <span
                              className="numeric shrink-0 whitespace-nowrap"
                              style={{ color: 'var(--apple-label-tertiary)' }}
                            >
                              호가 {formatCompactEok(gap, true)}
                            </span>
                          )}
                        </div>
                      </div>
                      <ChevronRight
                        size={16}
                        strokeWidth={1.75}
                        className="shrink-0"
                        style={{ color: 'var(--apple-label-tertiary)' }}
                        aria-hidden="true"
                      />
                    </button>
                  );
                })}
              </div>

              {realDeals.length > dealsLimit && (
                <div style={{ borderTop: '0.5px solid var(--apple-separator)' }}>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      setDealsLimit((prev) => prev + 15);
                    }}
                    className="apple-pressable flex w-full items-center justify-center border-0 bg-transparent py-2.5 font-semibold"
                    style={{
                      minHeight: 'var(--touch-min)',
                      fontSize: 'var(--text-caption)',
                      color: 'var(--apple-blue-text)',
                    }}
                  >
                    실거래 {realDeals.length - dealsLimit}건 더 보기
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </section>
    </div>
  );
};
