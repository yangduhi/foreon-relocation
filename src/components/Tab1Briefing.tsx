import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
} from 'lucide-react';
import { evaluateUpgradeAffordability } from '../engine/taxAndLoanEngine';
import type {
  AssetProfile,
  DeltaBriefingSummary,
  ListingItem,
  LoanSimulationConfig,
  RuleConfig,
  SyncStatusItem,
} from '../types/domain';
import { resolveBaselinePrices } from '../utils/baselinePrices';
import {
  formatCompactEok,
  formatKstShort,
  formatManwonShort,
  formatSignedManwon,
  getBorrowerShortLabel,
  getSyncSourceLabel,
  getSyncStatusLabel,
  getVerdictMeta,
} from '../utils/format';

interface Tab1BriefingProps {
  assetProfile: AssetProfile;
  loanConfig: LoanSimulationConfig;
  ruleConfig: RuleConfig;
  listings: ListingItem[];
  syncStatus: SyncStatusItem[];
  deltaBriefing: DeltaBriefingSummary;
  manualForeon59Manwon: number;
  manualForeon84Manwon: number;
  isOfflineReadOnly: boolean;
  onAcknowledgeBriefing: () => Promise<void>;
  onGoToSimulator: () => void;
  onGoToListings?: () => void;
  onOpenPolicyRadar: () => void;
}

export function Tab1Briefing({
  assetProfile,
  loanConfig,
  ruleConfig,
  listings,
  syncStatus,
  deltaBriefing,
  manualForeon59Manwon,
  manualForeon84Manwon,
  isOfflineReadOnly,
  onAcknowledgeBriefing,
  onGoToSimulator,
  onGoToListings,
  onOpenPolicyRadar,
}: Tab1BriefingProps) {
  const [syncExpanded, setSyncExpanded] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [showAllDeals, setShowAllDeals] = useState(false);

  const realDeals = useMemo(() => {
    return listings
      .filter((l) => l.dataSource === 'MOLIT_OFFICIAL' && l.priceManwon > 0)
      .sort((a, b) =>
        String(b.dealOrAskingDate ?? b.observedAtKst ?? '').localeCompare(
          String(a.dealOrAskingDate ?? a.observedAtKst ?? '')
        )
      );
  }, [listings]);
  const [detailUnit, setDetailUnit] = useState<'59' | '84'>('59');
  const [briefingSaving, setBriefingSaving] = useState(false);

  const issueItems = useMemo(
    () => syncStatus.filter((s) => s.status !== 'OK'),
    [syncStatus]
  );
  const hasSyncIssues = issueItems.length > 0;
  const isFirstRunEmpty =
    assetProfile.godeokBaselineSellManwon <= 0 &&
    assetProfile.husbandIncomeManwon <= 0 &&
    assetProfile.wifeIncomeManwon <= 0;

  const prices = useMemo(
    () =>
      resolveBaselinePrices({
        assetProfile,
        deltaBriefing,
        listings,
        manualForeon59Manwon,
        manualForeon84Manwon,
      }),
    [assetProfile, deltaBriefing, listings, manualForeon59Manwon, manualForeon84Manwon]
  );

  const eval59 = useMemo(
    () =>
      evaluateUpgradeAffordability({
        godeokSellPriceManwon: prices.godeokSellManwon,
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
        targetBuyPriceManwon: prices.foreon59BuyManwon,
        targetKbAssessedPriceManwon: prices.foreon59KbManwon,
        targetExclusiveAreaM2: 59,
        targetOccupancyStatus: 'VACANT',
        customSellBrokerageRatePct: assetProfile.customSellBrokerageRatePct,
        customBuyBrokerageRatePct: assetProfile.customBuyBrokerageRatePct,
        registrationReserveManwon: assetProfile.registrationReserveManwon,
        movingAndStorageManwon: assetProfile.movingAndStorageManwon,
        interiorReserveManwon: assetProfile.interiorReserve59Manwon,
        husbandIncomeManwon: assetProfile.husbandIncomeManwon,
        wifeIncomeManwon: assetProfile.wifeIncomeManwon,
        husbandPlannedCreditManwon: assetProfile.husbandPlannedCreditManwon,
        wifePlannedCreditManwon: assetProfile.wifePlannedCreditManwon,
        mortgageRatePct: loanConfig.mortgageRatePct,
        interestType: loanConfig.interestType,
        creditRatePct: loanConfig.creditRatePct,
        creditType: loanConfig.creditType,
        config: ruleConfig,
      }),
    [assetProfile, loanConfig, ruleConfig, prices]
  );

  const eval84 = useMemo(
    () =>
      evaluateUpgradeAffordability({
        godeokSellPriceManwon: prices.godeokSellManwon,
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
        targetBuyPriceManwon: prices.foreon84BuyManwon,
        targetKbAssessedPriceManwon: prices.foreon84KbManwon,
        targetExclusiveAreaM2: 84,
        targetOccupancyStatus: 'VACANT',
        customSellBrokerageRatePct: assetProfile.customSellBrokerageRatePct,
        customBuyBrokerageRatePct: assetProfile.customBuyBrokerageRatePct,
        registrationReserveManwon: assetProfile.registrationReserveManwon,
        movingAndStorageManwon: assetProfile.movingAndStorageManwon,
        interiorReserveManwon: assetProfile.interiorReserve84Manwon,
        husbandIncomeManwon: assetProfile.husbandIncomeManwon,
        wifeIncomeManwon: assetProfile.wifeIncomeManwon,
        husbandPlannedCreditManwon: assetProfile.husbandPlannedCreditManwon,
        wifePlannedCreditManwon: assetProfile.wifePlannedCreditManwon,
        mortgageRatePct: loanConfig.mortgageRatePct,
        interestType: loanConfig.interestType,
        creditRatePct: loanConfig.creditRatePct,
        creditType: loanConfig.creditType,
        config: ruleConfig,
      }),
    [assetProfile, loanConfig, ruleConfig, prices]
  );

  const handleAckClick = async () => {
    setBriefingSaving(true);
    try {
      await onAcknowledgeBriefing();
    } finally {
      setBriefingSaving(false);
    }
  };

  const activeEval = detailUnit === '59' ? eval59 : eval84;
  const activePrice = detailUnit === '59' ? prices.foreon59BuyManwon : prices.foreon84BuyManwon;
  const verdict59 = getVerdictMeta(eval59.verdict);
  const verdict84 = getVerdictMeta(eval84.verdict);

  const verdictColor = (v: 'PASS' | 'CONDITIONAL' | 'FAIL') =>
    v === 'PASS'
      ? 'var(--apple-green-text)'
      : v === 'CONDITIONAL'
        ? 'var(--apple-orange-text)'
        : 'var(--apple-red-text)';

  return (
    <div className="flex w-full min-w-0 flex-col gap-5">
      {/* 1. 초슬림 수집 상태 한 줄 (박스 없이 조용히) */}
      <div aria-label="무인 수집 상태">
        <button
          type="button"
          onClick={() => setSyncExpanded((v) => !v)}
          aria-expanded={syncExpanded}
          className="apple-pressable flex w-full items-center justify-between gap-2 border-0 bg-transparent px-1 py-1 text-left"
          style={{ minHeight: 'var(--touch-min)' }}
        >
          <span className="flex min-w-0 items-center gap-1.5">
            {hasSyncIssues ? (
              <AlertCircle
                size={14}
                strokeWidth={1.75}
                className="shrink-0"
                style={{ color: 'var(--apple-orange-graphic)' }}
                aria-hidden="true"
              />
            ) : (
              <CheckCircle2
                size={14}
                strokeWidth={1.75}
                className="shrink-0"
                style={{ color: 'var(--apple-green-graphic)' }}
                aria-hidden="true"
              />
            )}
            <span
              className="truncate font-medium"
              style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}
            >
              {hasSyncIssues
                ? `수집 대기 ${issueItems.length} · ${syncStatus.length - issueItems.length}/${syncStatus.length} 정상`
                : '수집 정상'}
            </span>
          </span>
          {syncExpanded ? (
            <ChevronUp size={14} strokeWidth={1.5} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
          ) : (
            <ChevronDown size={14} strokeWidth={1.5} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
          )}
        </button>

        {syncExpanded && (
          <div className="card mt-1.5 overflow-hidden px-4">
            <ul className="m-0 flex list-none flex-col p-0">
              {syncStatus.map((item, idx) => {
                const isOk = item.status === 'OK';
                return (
                  <li
                    key={item.source}
                    className="flex items-center justify-between gap-3 py-2.5"
                    style={{ borderTop: idx === 0 ? 'none' : '1px solid var(--apple-separator)' }}
                  >
                    <div className="min-w-0">
                      <span className="block font-medium" style={{ fontSize: 'var(--text-subhead)' }}>
                        {getSyncSourceLabel(item.source)}
                      </span>
                      <span
                        className="numeric block"
                        style={{
                          fontSize: 'var(--text-caption)',
                          color: 'var(--apple-label-tertiary)',
                          textAlign: 'left',
                        }}
                      >
                        {formatKstShort(item.lastSyncAtKst)} · {item.itemCount}건
                      </span>
                    </div>
                    <span
                      className="shrink-0 font-medium"
                      style={{
                        fontSize: 'var(--text-caption)',
                        color: isOk ? 'var(--apple-green-text)' : 'var(--apple-orange-text)',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {getSyncStatusLabel(item.status)}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>

      {/* 2. 핵심 포컬 앵커: 59㎡ 대 84㎡ 비교 (또는 초기 온보딩) */}
      {isFirstRunEmpty ? (
        <section className="card flex flex-col gap-4 p-5" aria-label="초기 기준값 입력 안내">
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between" style={{ fontSize: 'var(--text-caption)' }}>
              <span className="font-semibold" style={{ color: 'var(--apple-blue-text)' }}>
                1 / 2 단계
              </span>
              <span style={{ color: 'var(--apple-label-tertiary)' }}>기준값 입력</span>
            </div>
            <div className="apple-progress-track" aria-hidden="true">
              <div
                className="apple-progress-fill"
                style={{
                  transform: 'scaleX(0.5)',
                  background: 'var(--apple-blue-button)',
                }}
              />
            </div>
          </div>
          <div>
            <h2
              className="m-0 font-bold"
              style={{
                fontSize: '1.25rem',
                letterSpacing: '-0.025em',
                lineHeight: 1.3,
              }}
            >
              부부 기준값 입력
            </h2>
            <p
              className="m-0 mt-1"
              style={{ fontSize: 'var(--text-subhead)', color: 'var(--apple-label-secondary)' }}
            >
              자산·소득 입력 시 59㎡ · 84㎡ 판정이 표시됩니다.
            </p>
          </div>
          <button
            type="button"
            onClick={onGoToSimulator}
            className="apple-btn-primary apple-pressable flex w-full items-center justify-center gap-1.5 px-4"
            style={{ fontSize: 'var(--text-body)' }}
          >
            <span>입력 시작</span>
            <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </section>
      ) : (
        <section className="card overflow-hidden" aria-label="포레온 59㎡ 대 84㎡ 핵심 비교">
          <div className="grid grid-cols-2">
            {(
              [
                {
                  unit: '59㎡',
                  price: prices.foreon59BuyManwon,
                  ev: eval59,
                  verdict: verdict59,
                },
                {
                  unit: '84㎡',
                  price: prices.foreon84BuyManwon,
                  ev: eval84,
                  verdict: verdict84,
                },
              ] as const
            ).map((col, idx) => (
              <div
                key={col.unit}
                className="flex flex-col gap-1.5 p-4"
                style={{
                  borderLeft: idx === 1 ? '1px solid var(--apple-separator)' : 'none',
                }}
              >
                <div className="flex items-center justify-between gap-1">
                  <span
                    className="font-semibold"
                    style={{ fontSize: 'var(--text-subhead)', color: 'var(--apple-label-secondary)' }}
                  >
                    포레온 {col.unit}
                  </span>
                  <span
                    className="font-semibold"
                    style={{
                      fontSize: 'var(--text-caption)',
                      color: col.price > 0 ? verdictColor(col.ev.verdict) : 'var(--apple-label-tertiary)',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {col.price > 0 ? col.verdict.label : '대기'}
                  </span>
                </div>

                <span
                  className="numeric font-bold"
                  style={{
                    fontSize: '1.375rem',
                    letterSpacing: '-0.025em',
                    lineHeight: 1.2,
                    textAlign: 'left',
                  }}
                >
                  {col.price > 0 ? formatCompactEok(col.price) : '—'}
                </span>

                <div
                  className="mt-1 flex flex-col gap-1 pt-2"
                  style={{
                    borderTop: '1px solid var(--apple-separator)',
                    fontSize: 'var(--text-caption)',
                  }}
                >
                  <div className="flex items-center justify-between">
                    <span style={{ color: 'var(--apple-label-tertiary)' }}>과부족</span>
                    <span
                      className="numeric text-right font-semibold"
                      style={{
                        color:
                          col.price <= 0
                            ? 'var(--apple-label-tertiary)'
                            : col.ev.surplusOrShortfallManwon >= 0
                              ? 'var(--apple-green-text)'
                              : 'var(--apple-red-text)',
                      }}
                    >
                      {col.price > 0 ? formatCompactEok(col.ev.surplusOrShortfallManwon, true) : '—'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span style={{ color: 'var(--apple-label-tertiary)' }}>월 납입</span>
                    <span className="numeric font-medium">
                      {col.price > 0 ? formatManwonShort(col.ev.actualMonthlyPaymentManwon) : '—'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span style={{ color: 'var(--apple-label-tertiary)' }}>필요 대출</span>
                    <span className="numeric font-medium">
                      {col.price > 0
                        ? formatCompactEok(col.ev.usedMortgageManwon + col.ev.usedCreditManwon)
                        : '—'}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div
            className="flex items-center justify-between gap-2 px-4 py-2.5"
            style={{
              borderTop: '1px solid var(--apple-separator)',
              fontSize: 'var(--text-caption)',
              color: 'var(--apple-label-tertiary)',
            }}
          >
            <span className="truncate">
              고덕 74 {prices.godeokSellManwon > 0 ? formatCompactEok(prices.godeokSellManwon) : '미입력'}
            </span>
            <button
              type="button"
              onClick={onGoToSimulator}
              className="apple-pressable flex items-center gap-0.5 border-0 bg-transparent px-1 font-semibold"
              style={{
                minHeight: 'var(--touch-min)',
                fontSize: 'var(--text-caption)',
                color: 'var(--apple-blue-text)',
              }}
            >
              <span>시뮬레이션</span>
              <ChevronRight size={14} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        </section>
      )}

      {/* 3. 간결한 변동 요약 · 정책 링크 (Apple Grouped List) */}
      <section className="card overflow-hidden" aria-label="변동 브리핑 및 정책">
        <div className="px-4 py-3.5">
          <div className="mb-1.5 flex items-baseline justify-between gap-2">
            <h2 className="m-0 font-semibold" style={{ fontSize: 'var(--text-body)' }}>
              최근 변동
            </h2>
            <span
              className="numeric"
              style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}
            >
              {formatKstShort(deltaBriefing.sinceKst)}
            </span>
          </div>
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {(deltaBriefing.headlines.length > 0
              ? deltaBriefing.headlines.slice(0, 2)
              : ['새 변동 없음']
            ).map((line, i) => (
              <li
                key={i}
                style={{ fontSize: 'var(--text-subhead)', color: 'var(--apple-label-secondary)' }}
              >
                {line}
              </li>
            ))}
          </ul>

          <div
            className="mt-3 pt-2.5"
            style={{ borderTop: '1px solid var(--apple-separator)' }}
          >
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span
                className="font-semibold"
                style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-primary)' }}
              >
                실거래 파싱 결과 ({realDeals.length}건)
              </span>
              {realDeals.length > 5 && (
                <button
                  type="button"
                  onClick={() => setShowAllDeals((v) => !v)}
                  className="apple-pressable flex items-center border-0 bg-transparent px-2 font-medium"
                  style={{
                    minHeight: 'var(--touch-min)',
                    fontSize: 'var(--text-caption)',
                    color: 'var(--apple-blue-text)',
                  }}
                >
                  {showAllDeals ? '실거래 접기' : `실거래 전체 ${realDeals.length}건 보기`}
                </button>
              )}
            </div>
            {realDeals.length === 0 ? (
              <div className="flex items-center justify-between gap-3 py-1">
                <p
                  className="m-0"
                  style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}
                >
                  아직 수집된 실거래 내역이 없습니다. 매물 탭에서 직접 등록할 수 있습니다.
                </p>
                {onGoToListings && (
                  <button
                    type="button"
                    onClick={onGoToListings}
                    className="apple-pressable shrink-0 rounded-lg border-0 px-2.5 font-medium"
                    style={{
                      minHeight: 'var(--touch-min)',
                      fontSize: 'var(--text-caption)',
                      background: 'var(--apple-fill-tertiary)',
                      color: 'var(--apple-blue-text)',
                    }}
                  >
                    매물 탭 이동
                  </button>
                )}
              </div>
            ) : (
              <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                {(showAllDeals ? realDeals : realDeals.slice(0, 5)).map((deal) => {
                  const complexLabel =
                    deal.complex === 'OLYMPIC_PARK_FOREON'
                      ? '포레온'
                      : deal.complex === 'GODEOK_XI_REFERENCE'
                        ? '고덕자이(참고)'
                        : '고덕센트럴';
                  const areaLabel = deal.typeLabel?.trim() || `${Math.round(deal.areaM2)}㎡`;
                  return (
                    <li
                      key={deal.id}
                      className="flex items-center justify-between gap-2 py-0.5"
                      style={{ fontSize: 'var(--text-caption)' }}
                    >
                      <span
                        className="min-w-0 truncate"
                        style={{ color: 'var(--apple-label-secondary)' }}
                      >
                        {complexLabel} {areaLabel} · {deal.building || '-'} {deal.floorInfo ? `(${deal.floorInfo})` : ''}
                      </span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        {deal.dealOrAskingDate && (
                          <span
                            className="numeric"
                            style={{ color: 'var(--apple-label-tertiary)' }}
                          >
                            {deal.dealOrAskingDate.slice(5)}
                          </span>
                        )}
                        <span
                          className="numeric font-semibold"
                          style={{ color: 'var(--apple-label-primary)' }}
                        >
                          {formatManwonShort(deal.priceManwon)}
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        <div
          className="grid grid-cols-2"
          style={{ borderTop: '1px solid var(--apple-separator)' }}
        >
          <button
            type="button"
            onClick={onOpenPolicyRadar}
            className="apple-pressable flex items-center justify-center border-0 bg-transparent px-3 font-medium"
            style={{
              fontSize: 'var(--text-subhead)',
              color: 'var(--apple-blue-text)',
            }}
          >
            {deltaBriefing.unreadHighPolicyCount > 0
              ? `정책 알림 ${deltaBriefing.unreadHighPolicyCount}`
              : '정책·규제'}
          </button>
          <button
            type="button"
            disabled={isOfflineReadOnly || briefingSaving}
            onClick={handleAckClick}
            className="apple-pressable flex items-center justify-center border-0 bg-transparent px-3 font-medium"
            style={{
              borderLeft: '1px solid var(--apple-separator)',
              fontSize: 'var(--text-subhead)',
              color: 'var(--apple-label-primary)',
            }}
          >
            {briefingSaving ? '확인 기록 중...' : '브리핑 확인 완료'}
          </button>
        </div>
      </section>

      {/* 4. 세부 자금 내역 (기본 접힘 — Progressive Disclosure) */}
      <section className="card overflow-hidden" aria-label="세부 자금 내역">
        <button
          type="button"
          onClick={() => setDetailOpen((v) => !v)}
          aria-expanded={detailOpen}
          className="apple-pressable flex w-full items-center justify-between border-0 bg-transparent px-4 py-3 text-left"
          style={{ color: 'var(--apple-label-primary)' }}
        >
          <span className="font-semibold" style={{ fontSize: 'var(--text-subhead)' }}>
            세부 자금 내역
          </span>
          {detailOpen ? (
            <ChevronUp size={16} strokeWidth={1.5} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
          ) : (
            <ChevronDown size={16} strokeWidth={1.5} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
          )}
        </button>

        {detailOpen && (
          <div className="px-4 pb-4 pt-3" style={{ borderTop: '1px solid var(--apple-separator)' }}>
            <div
              role="tablist"
              aria-label="평형 선택"
              className="mb-3 grid grid-cols-2 rounded-[0.625rem] p-0.5"
              style={{ background: 'var(--apple-bg-tertiary)' }}
            >
              {(['59', '84'] as const).map((unit) => {
                const selected = detailUnit === unit;
                return (
                  <button
                    key={unit}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setDetailUnit(unit)}
                    className="apple-pressable rounded-[0.5rem] border-0 font-semibold"
                    style={{
                      minHeight: '2rem',
                      fontSize: 'var(--text-caption)',
                      background: selected ? 'var(--apple-bg-secondary)' : 'transparent',
                      color: selected ? 'var(--apple-label-primary)' : 'var(--apple-label-secondary)',
                      boxShadow: selected ? 'var(--shadow-card)' : 'none',
                    }}
                  >
                    {unit}㎡
                  </button>
                );
              })}
            </div>

            {activePrice <= 0 ? (
              <p className="m-0 py-2" style={{ fontSize: 'var(--text-subhead)', color: 'var(--apple-label-secondary)' }}>
                {detailUnit}㎡ 매수 기준가가 없습니다.
              </p>
            ) : (
              <dl className="m-0 flex flex-col">
                {[
                  { label: '취득세', value: formatManwonShort(activeEval.breakdown.acqTaxManwon) },
                  { label: '중개보수 합계', value: formatManwonShort(activeEval.breakdown.sellBrokerageManwon + activeEval.breakdown.buyBrokerageManwon) },
                  { label: '등기·이사·인테리어', value: formatManwonShort(activeEval.breakdown.registrationFeeManwon + activeEval.breakdown.movingAndStorageManwon + activeEval.breakdown.interiorReserveManwon) },
                  { label: '대출 전략', value: getBorrowerShortLabel(activeEval.optimalBorrowerStrategy.strategy) },
                  { label: '주담대 / 신용', value: `${formatCompactEok(activeEval.usedMortgageManwon)} / ${formatCompactEok(activeEval.usedCreditManwon)}` },
                  { label: '총 소요 / 가용', value: `${formatCompactEok(activeEval.totalRequiredManwon)} / ${formatCompactEok(activeEval.maxAvailableManwon)}` },
                  { label: '양도세 유보', value: formatManwonShort(activeEval.deferredTaxReserveManwon) },
                  {
                    label: '최종 과부족',
                    value: formatSignedManwon(activeEval.surplusOrShortfallManwon),
                    tone: activeEval.surplusOrShortfallManwon >= 0 ? 'green' : 'red',
                  },
                ].map((row, idx) => (
                  <div
                    key={row.label}
                    className="flex items-center justify-between gap-2 py-2"
                    style={{ borderTop: idx === 0 ? 'none' : '1px solid var(--apple-separator)' }}
                  >
                    <dt style={{ fontSize: 'var(--text-subhead)', color: 'var(--apple-label-secondary)' }}>
                      {row.label}
                    </dt>
                    <dd
                      className="numeric m-0 font-semibold"
                      style={{
                        fontSize: 'var(--text-subhead)',
                        color:
                          row.tone === 'green'
                            ? 'var(--apple-green-text)'
                            : row.tone === 'red'
                              ? 'var(--apple-red-text)'
                              : 'var(--apple-label-primary)',
                      }}
                    >
                      {row.value}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
