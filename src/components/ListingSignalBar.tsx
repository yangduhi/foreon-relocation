import React, { useMemo, useState } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronUp,
  Flame,
  Inbox,
  RefreshCw,
} from 'lucide-react';
import type { ListingItem } from '../types/domain';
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

interface ListingSignalBarProps {
  listings: readonly ListingItem[];
  segment: SignalComplexSegment;
  xiAreaSub: SignalXiAreaSub;
  onApplyToSimulator: (listing: ListingItem) => void;
}

const WINDOW_OPTIONS: ReadonlyArray<{ days: SignalWindowDays; label: string }> = [
  { days: 7, label: '7일' },
  { days: 14, label: '14일' },
  { days: 30, label: '30일' },
];

export const ListingSignalBar: React.FC<ListingSignalBarProps> = ({
  listings,
  segment,
  xiAreaSub,
  onApplyToSimulator,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [windowDays, setWindowDays] = useState<SignalWindowDays>(7);
  const [activeTab, setActiveTab] = useState<SignalTabKey>('PRICE_DROP');
  const [showRelisted, setShowRelisted] = useState(false);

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

  const handleSelectWindow = (next: SignalWindowDays) => {
    triggerHaptic('light');
    setWindowDays(next);
  };

  const handleWidenWindow = () => {
    triggerHaptic('light');
    if (windowDays === 7) setWindowDays(14);
    else if (windowDays === 14) setWindowDays(30);
  };

  const subTabs: Array<{ key: SignalTabKey; label: string; count: number }> = [
    { key: 'PRICE_DROP', label: '호가 인하', count: signals.counts.priceDrop },
    { key: 'SUSPECTED_SOLD', label: '매매 추정', count: signals.counts.suspectedSold },
    { key: 'PRICE_RISE', label: '호가 인상', count: signals.counts.priceRise },
  ];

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

  return (
    <section
      className="card w-full overflow-hidden"
      aria-label="호가 변동 및 매매 추정 시그널"
      style={{ wordBreak: 'keep-all' }}
    >
      {/* 1줄 접이식 시그널 바 */}
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => {
          triggerHaptic('light');
          setExpanded((prev) => !prev);
        }}
        className="apple-pressable flex w-full items-center justify-between gap-2 border-0 bg-transparent px-4 py-2 text-left"
        style={{
          minHeight: 'var(--touch-min)',
          color: 'var(--apple-label-primary)',
        }}
      >
        <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
          <Activity
            size={15}
            strokeWidth={1.8}
            className="shrink-0"
            style={{ color: 'var(--apple-blue-text)' }}
            aria-hidden="true"
          />
          <span
            className="truncate font-medium"
            style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}
          >
            <span className="whitespace-nowrap font-semibold" style={{ color: 'var(--apple-label-primary)' }}>
              최근 {windowDays}일
            </span>
            <span> · 호가 인하 </span>
            <span
              className="numeric whitespace-nowrap font-semibold"
              style={{
                color:
                  signals.counts.priceDrop > 0
                    ? 'var(--apple-green-text)'
                    : 'var(--apple-label-primary)',
              }}
            >
              {signals.counts.priceDrop}건
            </span>
            <span> · 매매 추정 </span>
            <span
              className="numeric whitespace-nowrap font-semibold"
              style={{
                color:
                  signals.counts.suspectedSold > 0
                    ? 'var(--apple-orange-text)'
                    : 'var(--apple-label-primary)',
              }}
            >
              {signals.counts.suspectedSold}건
            </span>
          </span>
        </div>

        <span
          className="inline-flex shrink-0 items-center"
          style={{ color: 'var(--apple-label-tertiary)' }}
          aria-hidden="true"
        >
          {expanded ? <ChevronUp size={16} strokeWidth={1.75} /> : <ChevronDown size={16} strokeWidth={1.75} />}
        </span>
      </button>

      {expanded && (
        <div
          className="flex flex-col gap-3 px-4 pt-2.5 pb-3.5"
          style={{ borderTop: '1px solid var(--apple-separator)' }}
        >
          {/* 기간 전환(7/14/30일) + 3개 서브탭 */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              className="flex flex-1 items-center gap-1 rounded-[0.5625rem] p-[3px]"
              role="tablist"
              aria-label="시그널 유형"
              style={{ background: 'var(--apple-bg-tertiary)' }}
            >
              {subTabs.map((tab) => {
                const isSelected = activeTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => {
                      triggerHaptic('light');
                      setActiveTab(tab.key);
                    }}
                    className="apple-pressable flex flex-1 items-center justify-center gap-1 rounded-[0.4375rem] border-0 px-2 font-semibold"
                    style={{
                      minHeight: 'var(--touch-min)',
                      fontSize: 'var(--text-caption)',
                      whiteSpace: 'nowrap',
                      background: isSelected ? 'var(--apple-bg-secondary)' : 'transparent',
                      color: isSelected ? 'var(--apple-label-primary)' : 'var(--apple-label-secondary)',
                      boxShadow: isSelected ? 'var(--shadow-card)' : 'none',
                    }}
                  >
                    <span>{tab.label}</span>
                    <span
                      className="numeric"
                      style={{
                        color: isSelected ? 'var(--apple-blue-text)' : 'var(--apple-label-tertiary)',
                      }}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div
              className="flex shrink-0 items-center gap-0.5 rounded-[0.5625rem] p-[3px]"
              role="group"
              aria-label="조회 기간"
              style={{ background: 'var(--apple-bg-tertiary)' }}
            >
              {WINDOW_OPTIONS.map((opt) => {
                const active = windowDays === opt.days;
                return (
                  <button
                    key={opt.days}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleSelectWindow(opt.days)}
                    className="apple-pressable numeric rounded-[0.4375rem] border-0 px-2.5 font-semibold"
                    style={{
                      minHeight: 'var(--touch-min)',
                      fontSize: 'var(--text-caption)',
                      whiteSpace: 'nowrap',
                      background: active ? 'var(--apple-bg-secondary)' : 'transparent',
                      color: active ? 'var(--apple-blue-text)' : 'var(--apple-label-secondary)',
                      boxShadow: active ? 'var(--shadow-card)' : 'none',
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 빈 상태 */}
          {activeEmpty && (
            <div
              className="flex flex-col items-center justify-center gap-2 rounded-xl px-4 py-5 text-center"
              style={{ background: 'var(--apple-bg-tertiary)' }}
            >
              <Inbox
                size={20}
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
                  className="apple-pressable inline-flex items-center gap-1 rounded-full border-0 px-3.5 font-semibold"
                  style={{
                    minHeight: 'var(--touch-min)',
                    fontSize: 'var(--text-caption)',
                    background: 'var(--apple-blue-tint)',
                    color: 'var(--apple-blue-text)',
                    whiteSpace: 'nowrap',
                  }}
                >
                  <span>{windowDays === 7 ? '14일로 기간 넓히기' : '30일로 기간 넓히기'}</span>
                </button>
              ) : (
                <p
                  className="m-0"
                  style={{ fontSize: '0.6875rem', color: 'var(--apple-label-tertiary)' }}
                >
                  매일 09:00·20:00 수집이 쌓이면 변동 시그널이 자동으로 표시됩니다.
                </p>
              )}
            </div>
          )}

          {/* 호가 인하 / 호가 인상 목록 (행당 제목 + 한 줄 요약) */}
          {!activeEmpty && (activeTab === 'PRICE_DROP' || activeTab === 'PRICE_RISE') && (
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
                    className="apple-pressable flex w-full flex-col gap-0.5 border-0 bg-transparent py-2.5 text-left"
                    style={{ minHeight: 'var(--touch-min)' }}
                  >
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
                      className="flex w-full items-center justify-between gap-2 truncate"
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
                  </button>
                );
              })}
            </div>
          )}

          {/* 매매 추정 목록 (행당 제목 + 한 줄 요약) */}
          {!activeEmpty && activeTab === 'SUSPECTED_SOLD' && (
            <div className="flex flex-col divide-y" style={{ borderColor: 'var(--apple-separator)' }}>
              {signals.suspectedSold.map((sig) => (
                <button
                  key={sig.item.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    onApplyToSimulator(sig.item);
                  }}
                  className="apple-pressable flex w-full flex-col gap-0.5 border-0 bg-transparent py-2.5 text-left"
                  style={{ minHeight: 'var(--touch-min)' }}
                >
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
                          급매 소진 추정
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
                </button>
              ))}
            </div>
          )}

          {/* 재등록/중개사 변경 추정 분리 섹션 (매매 추정 건수에서 제외) */}
          {activeTab === 'SUSPECTED_SOLD' && signals.relistedSuspected.length > 0 && (
            <div
              className="rounded-xl px-3 py-1.5"
              style={{ background: 'var(--apple-bg-tertiary)' }}
            >
              <button
                type="button"
                aria-expanded={showRelisted}
                onClick={() => {
                  triggerHaptic('light');
                  setShowRelisted((prev) => !prev);
                }}
                className="apple-pressable flex w-full items-center justify-between gap-2 border-0 bg-transparent py-1 text-left"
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
                  className="flex flex-col divide-y pt-1"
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
      )}
    </section>
  );
};
