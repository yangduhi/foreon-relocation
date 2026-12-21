import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ExternalLink,
  X,
} from 'lucide-react';
import {
  RULE_SOURCE_MATRIX,
  calcAcquisitionTax,
  calcComprehensiveHoldingTax2027,
  calcOneHouseJointCgt,
  calcOverseasStockCgt,
  compareCoupleLoanStrategies,
  evaluateUpgradeAffordability,
} from '../engine/taxAndLoanEngine';
import type {
  AppStateRecord,
  AssetProfile,
  CreditRepaymentType,
  DeltaBriefingSummary,
  InterestType,
  ListingItem,
  LoanSimulationConfig,
  RuleConfig,
} from '../types/domain';
import { resolveBaselinePrices } from '../utils/baselinePrices';
import {
  formatCompactEok,
  formatKoreanManwon,
  formatManwonShort,
  formatSignedManwon,
  getCreditTypeLabel,
  getInterestTypeLabel,
  getVerdictMeta,
  sanitizeExternalUrl,
} from '../utils/format';
import { NumericManwonInput } from './shared/NumericManwonInput';
import { SheetDialog } from './shared/SheetDialog';

export type SimulatorTargetMode = 'FOREON_59' | 'FOREON_84' | 'APPLIED_LISTING';

export interface RevisionConflictState {
  currentRevision: number;
  latestAppState: AppStateRecord;
}

interface Tab3SimulatorProps {
  draftProfile: AssetProfile;
  draftLoanConfig: LoanSimulationConfig;
  ruleConfig: RuleConfig;
  listings: ListingItem[];
  deltaBriefing: DeltaBriefingSummary;
  appliedListing: ListingItem | null;
  manualForeon59Manwon: number;
  manualForeon84Manwon: number;
  isDirty: boolean;
  isSaving: boolean;
  isOfflineReadOnly: boolean;
  revisionConflict: RevisionConflictState | null;
  onChangeProfile: (patch: Partial<AssetProfile>) => void;
  onChangeLoanConfig: (patch: Partial<LoanSimulationConfig>) => void;
  onChangeManualForeon59: (val: number) => void;
  onChangeManualForeon84: (val: number) => void;
  onClearAppliedListing: () => void;
  onDiscardChanges: () => void;
  onSaveSharedState: () => Promise<void>;
  onResolveConflictLoadLatest: () => void;
  onResolveConflictOverwrite: () => Promise<void>;
  onDismissConflict: () => void;
  onOpenPolicyRadar: () => void;
}

const STEPS_LARGE = [-5000, -1000, 1000, 5000];
const STEPS_SMALL = [-1000, -500, 500, 1000];

export function Tab3Simulator({
  draftProfile,
  draftLoanConfig,
  ruleConfig,
  listings,
  deltaBriefing,
  appliedListing,
  manualForeon59Manwon,
  manualForeon84Manwon,
  isDirty,
  isSaving,
  isOfflineReadOnly,
  revisionConflict,
  onChangeProfile,
  onChangeLoanConfig,
  onChangeManualForeon59,
  onChangeManualForeon84,
  onClearAppliedListing,
  onDiscardChanges,
  onSaveSharedState,
  onResolveConflictLoadLatest,
  onResolveConflictOverwrite,
  onDismissConflict,
  onOpenPolicyRadar,
}: Tab3SimulatorProps) {
  const [targetMode, setTargetMode] = useState<SimulatorTargetMode>(
    appliedListing ? 'APPLIED_LISTING' : 'FOREON_59'
  );

  useEffect(() => {
    if (appliedListing) {
      setTargetMode('APPLIED_LISTING');
    }
  }, [appliedListing]);

  // Progressive disclosure: all input groups collapsed by default (Hick's Law)
  const [openGroup, setOpenGroup] = useState<'asset' | 'income' | 'rate' | null>(null);
  const [openTaxKey, setOpenTaxKey] = useState<'cgt' | 'holding' | 'acq' | 'stock' | null>(null);
  const [openFormulaDetail, setOpenFormulaDetail] = useState(false);
  const [openMatrix, setOpenMatrix] = useState(false);
  const [matrixRateDelta, setMatrixRateDelta] = useState<-0.5 | 0 | 0.5>(0);

  const resolvedPrices = useMemo(
    () =>
      resolveBaselinePrices({
        assetProfile: draftProfile,
        deltaBriefing,
        listings,
        manualForeon59Manwon,
        manualForeon84Manwon,
      }),
    [draftProfile, deltaBriefing, listings, manualForeon59Manwon, manualForeon84Manwon]
  );

  const targetContext = useMemo(() => {
    if (targetMode === 'APPLIED_LISTING' && appliedListing) {
      return {
        label: `${appliedListing.building} ${appliedListing.areaM2}㎡`,
        price: appliedListing.priceManwon,
        kb:
          appliedListing.kbAssessedPriceManwon > 0
            ? appliedListing.kbAssessedPriceManwon
            : appliedListing.priceManwon,
        areaM2: appliedListing.areaM2,
        occupancy: appliedListing.occupancyStatus,
        interior:
          appliedListing.areaM2 > 75
            ? draftProfile.interiorReserve84Manwon
            : draftProfile.interiorReserve59Manwon,
        publicPrice:
          appliedListing.areaM2 > 75
            ? draftProfile.foreon84PublicPriceManwon
            : draftProfile.foreon59PublicPriceManwon,
      };
    }
    if (targetMode === 'FOREON_84') {
      return {
        label: '포레온 84㎡',
        price: resolvedPrices.foreon84BuyManwon,
        kb: resolvedPrices.foreon84KbManwon,
        areaM2: 84,
        occupancy: 'VACANT' as const,
        interior: draftProfile.interiorReserve84Manwon,
        publicPrice: draftProfile.foreon84PublicPriceManwon,
      };
    }
    return {
      label: '포레온 59㎡',
      price: resolvedPrices.foreon59BuyManwon,
      kb: resolvedPrices.foreon59KbManwon,
      areaM2: 59,
      occupancy: 'VACANT' as const,
      interior: draftProfile.interiorReserve59Manwon,
      publicPrice: draftProfile.foreon59PublicPriceManwon,
    };
  }, [targetMode, appliedListing, resolvedPrices, draftProfile]);

  const evaluation = useMemo(
    () =>
      evaluateUpgradeAffordability({
        godeokSellPriceManwon: draftProfile.godeokBaselineSellManwon,
        existingMortgageManwon: draftProfile.existingMortgageManwon,
        houseAcquisitionManwon: draftProfile.houseAcquisitionManwon,
        houseHoldYears: draftProfile.houseHoldYears,
        houseResideYears: draftProfile.houseResideYears,
        plannedSellYear: draftProfile.plannedSellYear,
        jointOwnershipRatio: draftProfile.jointOwnershipRatio,
        cashManwon: draftProfile.cashManwon,
        overseasStockEvalManwon: draftProfile.overseasStockEvalManwon,
        overseasStockCostManwon: draftProfile.overseasStockCostManwon,
        overseasStockSplitAccounts: draftProfile.overseasStockSplitAccounts,
        overseasStockSplitYears: draftProfile.overseasStockSplitYears,
        targetBuyPriceManwon: targetContext.price,
        targetKbAssessedPriceManwon: targetContext.kb,
        targetExclusiveAreaM2: targetContext.areaM2,
        targetOccupancyStatus: targetContext.occupancy,
        customSellBrokerageRatePct: draftProfile.customSellBrokerageRatePct,
        customBuyBrokerageRatePct: draftProfile.customBuyBrokerageRatePct,
        registrationReserveManwon: draftProfile.registrationReserveManwon,
        movingAndStorageManwon: draftProfile.movingAndStorageManwon,
        interiorReserveManwon: targetContext.interior,
        husbandIncomeManwon: draftProfile.husbandIncomeManwon,
        wifeIncomeManwon: draftProfile.wifeIncomeManwon,
        husbandPlannedCreditManwon: draftProfile.husbandPlannedCreditManwon,
        wifePlannedCreditManwon: draftProfile.wifePlannedCreditManwon,
        mortgageRatePct: draftLoanConfig.mortgageRatePct,
        interestType: draftLoanConfig.interestType,
        creditRatePct: draftLoanConfig.creditRatePct,
        creditType: draftLoanConfig.creditType,
        config: ruleConfig,
      }),
    [draftProfile, draftLoanConfig, ruleConfig, targetContext]
  );

  const loanComparison = useMemo(
    () =>
      compareCoupleLoanStrategies({
        kbAssessedPriceManwon: targetContext.kb > 0 ? targetContext.kb : targetContext.price,
        husbandIncomeManwon: draftProfile.husbandIncomeManwon,
        wifeIncomeManwon: draftProfile.wifeIncomeManwon,
        husbandPlannedCreditManwon: draftProfile.husbandPlannedCreditManwon,
        wifePlannedCreditManwon: draftProfile.wifePlannedCreditManwon,
        mortgageRatePct: draftLoanConfig.mortgageRatePct,
        interestType: draftLoanConfig.interestType,
        creditRatePct: draftLoanConfig.creditRatePct,
        creditType: draftLoanConfig.creditType,
        config: ruleConfig,
      }),
    [targetContext, draftProfile, draftLoanConfig, ruleConfig]
  );

  const sortedStrategies = useMemo(() => {
    return [...loanComparison.strategies].sort((a, b) => {
      if (a.strategy === loanComparison.recommended.strategy) return -1;
      if (b.strategy === loanComparison.recommended.strategy) return 1;
      return b.totalLoanCapacityManwon - a.totalLoanCapacityManwon;
    });
  }, [loanComparison]);

  const runnerUpCapacity = sortedStrategies[1]?.totalLoanCapacityManwon ?? 0;

  const acqDetail = useMemo(
    () => calcAcquisitionTax(targetContext.price, targetContext.areaM2),
    [targetContext.price, targetContext.areaM2]
  );

  const cgtByYear = useMemo(() => {
    const years: Array<2027 | 2028 | 2029> = [2027, 2028, 2029];
    return years.map((sellYear) => ({
      sellYear,
      ...calcOneHouseJointCgt({
        sellPriceManwon: draftProfile.godeokBaselineSellManwon,
        acquisitionCostManwon: draftProfile.houseAcquisitionManwon,
        holdYears: draftProfile.houseHoldYears,
        resideYears: draftProfile.houseResideYears,
        sellYear,
        ratios: draftProfile.jointOwnershipRatio,
        config: ruleConfig,
      }),
    }));
  }, [draftProfile, ruleConfig]);

  const selectedCgt =
    cgtByYear.find((c) => c.sellYear === draftProfile.plannedSellYear) ?? cgtByYear[0];

  const holdingTaxReside = useMemo(
    () =>
      calcComprehensiveHoldingTax2027({
        publicPriceManwon: targetContext.publicPrice,
        ratios: draftProfile.jointOwnershipRatio,
        isResiding: true,
        creditRatePct: draftProfile.holdingTaxCreditRatePct,
        config: ruleConfig,
      }),
    [
      targetContext.publicPrice,
      draftProfile.jointOwnershipRatio,
      draftProfile.holdingTaxCreditRatePct,
      ruleConfig,
    ]
  );

  const stockTax = useMemo(
    () =>
      calcOverseasStockCgt(
        draftProfile.overseasStockEvalManwon,
        draftProfile.overseasStockCostManwon,
        draftProfile.overseasStockSplitAccounts ? 2 : 1,
        draftProfile.overseasStockSplitYears
      ),
    [draftProfile]
  );

  const sensitivityGrid = useMemo(() => {
    if (!openMatrix || draftProfile.godeokBaselineSellManwon <= 0 || targetContext.price <= 0) {
      return null;
    }
    const sellDeltas = [-5000, 0, 5000];
    const buyDeltas = [-5000, 0, 5000];
    return {
      sellPrices: sellDeltas.map((d) => Math.max(0, draftProfile.godeokBaselineSellManwon + d)),
      buyPrices: buyDeltas.map((d) => Math.max(0, targetContext.price + d)),
      rows: sellDeltas.map((sd) =>
        buyDeltas.map((bd) => {
          const sell = Math.max(0, draftProfile.godeokBaselineSellManwon + sd);
          const buy = Math.max(0, targetContext.price + bd);
          const res = evaluateUpgradeAffordability({
            godeokSellPriceManwon: sell,
            existingMortgageManwon: draftProfile.existingMortgageManwon,
            houseAcquisitionManwon: draftProfile.houseAcquisitionManwon,
            houseHoldYears: draftProfile.houseHoldYears,
            houseResideYears: draftProfile.houseResideYears,
            plannedSellYear: draftProfile.plannedSellYear,
            jointOwnershipRatio: draftProfile.jointOwnershipRatio,
            cashManwon: draftProfile.cashManwon,
            overseasStockEvalManwon: draftProfile.overseasStockEvalManwon,
            overseasStockCostManwon: draftProfile.overseasStockCostManwon,
            overseasStockSplitAccounts: draftProfile.overseasStockSplitAccounts,
            overseasStockSplitYears: draftProfile.overseasStockSplitYears,
            targetBuyPriceManwon: buy,
            targetKbAssessedPriceManwon: buy,
            targetExclusiveAreaM2: targetContext.areaM2,
            targetOccupancyStatus: targetContext.occupancy,
            customSellBrokerageRatePct: draftProfile.customSellBrokerageRatePct,
            customBuyBrokerageRatePct: draftProfile.customBuyBrokerageRatePct,
            registrationReserveManwon: draftProfile.registrationReserveManwon,
            movingAndStorageManwon: draftProfile.movingAndStorageManwon,
            interiorReserveManwon: targetContext.interior,
            husbandIncomeManwon: draftProfile.husbandIncomeManwon,
            wifeIncomeManwon: draftProfile.wifeIncomeManwon,
            husbandPlannedCreditManwon: draftProfile.husbandPlannedCreditManwon,
            wifePlannedCreditManwon: draftProfile.wifePlannedCreditManwon,
            mortgageRatePct: Math.max(0.5, draftLoanConfig.mortgageRatePct + matrixRateDelta),
            interestType: draftLoanConfig.interestType,
            creditRatePct: draftLoanConfig.creditRatePct,
            creditType: draftLoanConfig.creditType,
            config: ruleConfig,
          });
          return {
            sell,
            buy,
            surplus: res.surplusOrShortfallManwon,
            monthlyPayment: res.actualMonthlyPaymentManwon,
            verdict: res.verdict,
          };
        })
      ),
    };
  }, [openMatrix, matrixRateDelta, draftProfile, draftLoanConfig, targetContext, ruleConfig]);

  const verdictMeta = getVerdictMeta(evaluation.verdict);
  const verdictColor =
    evaluation.verdict === 'PASS'
      ? 'var(--apple-green-text)'
      : evaluation.verdict === 'CONDITIONAL'
        ? 'var(--apple-orange-text)'
        : 'var(--apple-red-text)';
  const ratioAPct = Math.round(draftProfile.jointOwnershipRatio[0] * 100);
  const totalIncome = draftProfile.husbandIncomeManwon + draftProfile.wifeIncomeManwon;

  return (
    <div className={`flex w-full min-w-0 flex-col gap-5 ${isDirty ? 'pb-28' : 'pb-6'}`}>
      {/* 1. Segmented Target + Quiet Policy Version Link */}
      <section className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <h2
            className="m-0 font-semibold"
            style={{
              fontSize: 'var(--text-title)',
              letterSpacing: 'var(--tracking-title)',
            }}
          >
            시뮬레이터
          </h2>
          <button
            type="button"
            onClick={onOpenPolicyRadar}
            className="apple-pressable inline-flex items-center gap-0.5 border-0 bg-transparent px-2 font-medium"
            style={{
              minHeight: 'var(--touch-min)',
              fontSize: 'var(--text-caption)',
              color: 'var(--apple-blue-text)',
              whiteSpace: 'nowrap',
            }}
          >
            <span>기준 {ruleConfig.version}</span>
            <ChevronRight size={14} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        <div
          role="tablist"
          aria-label="시뮬레이션 대상"
          className="grid grid-cols-3 gap-1 rounded-[0.6875rem] p-[3px]"
          style={{ background: 'var(--apple-bg-tertiary)' }}
        >
          {(
            [
              { id: 'FOREON_59', label: '59㎡' },
              { id: 'FOREON_84', label: '84㎡' },
              { id: 'APPLIED_LISTING', label: appliedListing ? '대입 매물' : '대입' },
            ] as Array<{ id: SimulatorTargetMode; label: string }>
          ).map((item) => {
            const active = targetMode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTargetMode(item.id)}
                className="apple-pressable rounded-[0.5rem] border-0 px-2 font-semibold"
                style={{
                  minHeight: '2.125rem',
                  fontSize: 'var(--text-subhead)',
                  background: active ? 'var(--apple-bg-secondary)' : 'transparent',
                  color: active ? 'var(--apple-label-primary)' : 'var(--apple-label-secondary)',
                  boxShadow: active ? 'var(--shadow-card)' : 'none',
                  whiteSpace: 'nowrap',
                }}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {targetMode === 'APPLIED_LISTING' && (
          <div
            className="flex items-center justify-between gap-2 px-1"
            style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}
          >
            {appliedListing ? (
              <>
                <span className="truncate">
                  대입 중: {appliedListing.building} {appliedListing.areaM2}㎡ ·{' '}
                  {formatCompactEok(appliedListing.priceManwon)}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onClearAppliedListing();
                    setTargetMode('FOREON_59');
                  }}
                  className="apple-pressable inline-flex shrink-0 items-center gap-0.5 border-0 bg-transparent px-2 font-medium"
                  style={{ color: 'var(--apple-blue-text)', minHeight: 'var(--touch-min)' }}
                >
                  <X size={13} strokeWidth={1.75} aria-hidden="true" />
                  해제
                </button>
              </>
            ) : (
              <span>매물 선택 후 대입</span>
            )}
          </div>
        )}
      </section>

      {/* 2. Single Focal Hero Verdict Card */}
      <section className="card p-5" aria-label="진입 판정 요약">
        <div className="flex items-baseline justify-between gap-3">
          <div className="min-w-0">
            <span
              className="block"
              style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}
            >
              {targetContext.label}
            </span>
            <p
              className="numeric m-0 mt-0.5 font-bold"
              style={{
                fontSize: 'var(--text-kpi)',
                letterSpacing: 'var(--tracking-kpi)',
                lineHeight: 1.15,
                textAlign: 'left',
              }}
            >
              {targetContext.price > 0 ? formatKoreanManwon(targetContext.price) : '미입력'}
            </p>
          </div>
          <span
            className="shrink-0 font-semibold"
            style={{
              fontSize: 'var(--text-subhead)',
              color: targetContext.price > 0 ? verdictColor : 'var(--apple-label-tertiary)',
              whiteSpace: 'nowrap',
            }}
          >
            {targetContext.price > 0 ? `${verdictMeta.symbol} ${verdictMeta.label}` : '대기'}
          </span>
        </div>

        {targetContext.price > 0 && (
          <div
            className="mt-4 grid grid-cols-3 gap-3 pt-4"
            style={{ borderTop: '1px solid var(--apple-separator)' }}
          >
            <div>
              <span
                className="block"
                style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}
              >
                과부족
              </span>
              <span
                className="numeric mt-0.5 block font-semibold"
                style={{
                  fontSize: 'var(--text-subhead)',
                  textAlign: 'left',
                  color:
                    evaluation.surplusOrShortfallManwon >= 0
                      ? 'var(--apple-green-text)'
                      : 'var(--apple-red-text)',
                }}
              >
                {formatSignedManwon(evaluation.surplusOrShortfallManwon)}
              </span>
            </div>
            <div>
              <span
                className="block"
                style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}
              >
                월 납입
              </span>
              <span
                className="numeric mt-0.5 block font-semibold"
                style={{ fontSize: 'var(--text-subhead)', textAlign: 'left' }}
              >
                {formatManwonShort(evaluation.actualMonthlyPaymentManwon)}
              </span>
            </div>
            <div>
              <span
                className="block"
                style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}
              >
                양도세
              </span>
              <span
                className="numeric mt-0.5 block font-semibold"
                style={{ fontSize: 'var(--text-subhead)', textAlign: 'left' }}
              >
                {formatManwonShort(evaluation.deferredTaxReserveManwon)}
              </span>
            </div>
          </div>
        )}
      </section>

      {/* 3. Loan 3-Option Comparison — single Inset Grouped List */}
      <section className="flex flex-col gap-1.5" aria-label="대출 3안 비교">
        <div className="flex items-baseline justify-between px-1">
          <h3
            className="m-0 font-semibold"
            style={{ fontSize: 'var(--text-subhead)', color: 'var(--apple-label-secondary)' }}
          >
            대출 전략
          </h3>
          <span
            className="numeric"
            style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}
          >
            시가 상한 {formatCompactEok(loanComparison.assessedPriceCapManwon)}
          </span>
        </div>

        <ul className="card m-0 flex list-none flex-col overflow-hidden p-0">
          {sortedStrategies.map((st, idx) => {
            const isRecommended = idx === 0 && st.totalLoanCapacityManwon > 0;
            const diffFromRunnerUp = st.totalLoanCapacityManwon - runnerUpCapacity;
            const creditSum = st.usableHusbandCreditManwon + st.usableWifeCreditManwon;
            const warnings: string[] = [];
            if (st.highRiskWeightTriggered) warnings.push('고위험');
            if (st.creditOver100mWarning) warnings.push('신용 1억 초과');

            return (
              <li
                key={st.strategy}
                className="flex items-center justify-between gap-3 px-4 py-3.5"
                style={{ borderTop: idx === 0 ? 'none' : '1px solid var(--apple-separator)' }}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className="truncate font-semibold"
                      style={{ fontSize: 'var(--text-subhead)' }}
                    >
                      {st.label}
                    </span>
                    {isRecommended && (
                      <span
                        className="shrink-0 font-semibold"
                        style={{
                          fontSize: 'var(--text-caption)',
                          color: 'var(--apple-blue-text)',
                        }}
                      >
                        추천
                      </span>
                    )}
                  </div>
                  <p
                    className="numeric m-0 mt-0.5 truncate"
                    style={{
                      fontSize: 'var(--text-caption)',
                      color: 'var(--apple-label-tertiary)',
                      textAlign: 'left',
                    }}
                  >
                    주담대 {st.maxMortgageManwon.toLocaleString()}만 · 신용{' '}
                    {creditSum.toLocaleString()}만 · DSR {st.mortgageBorrowerDsrPct}%
                    {warnings.length > 0 ? ` · ${warnings.join(' · ')}` : ''}
                  </p>
                </div>

                <div className="shrink-0 text-right">
                  <span
                    className="numeric block font-semibold"
                    style={{ fontSize: 'var(--text-body)' }}
                  >
                    {formatCompactEok(st.totalLoanCapacityManwon)}
                  </span>
                  <span
                    className="numeric block"
                    style={{
                      fontSize: 'var(--text-caption)',
                      color: isRecommended && diffFromRunnerUp > 0
                        ? 'var(--apple-blue-text)'
                        : 'var(--apple-label-tertiary)',
                    }}
                  >
                    {isRecommended && diffFromRunnerUp > 0
                      ? `+${diffFromRunnerUp.toLocaleString()}만`
                      : `월 ${st.actualMonthlyTotalManwon.toLocaleString()}만`}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {/* 4. Inputs — 3 collapsed-by-default Inset Grouped disclosures */}
      <section className="flex flex-col gap-1.5" aria-label="기준값 입력">
        <div className="flex items-baseline justify-between px-1">
          <h3
            className="m-0 font-semibold"
            style={{ fontSize: 'var(--text-subhead)', color: 'var(--apple-label-secondary)' }}
          >
            기준값 편집
          </h3>
          <span
            className="numeric"
            style={{
              fontSize: 'var(--text-caption)',
              color:
                draftProfile.godeokBaselineSellManwon > 0 && totalIncome > 0
                  ? 'var(--apple-green-text)'
                  : 'var(--apple-blue-text)',
            }}
          >
            {(draftProfile.godeokBaselineSellManwon > 0 ? 1 : 0) + (totalIncome > 0 ? 1 : 0) + 1} / 3 입력
          </span>
        </div>

        <div className="card overflow-hidden">
          {/* Group 1: 자산·매도 */}
          <button
            type="button"
            onClick={() => setOpenGroup((g) => (g === 'asset' ? null : 'asset'))}
            aria-expanded={openGroup === 'asset'}
            className="apple-pressable flex w-full items-center justify-between gap-2 border-0 bg-transparent px-4 py-3.5 text-left"
            style={{ color: 'var(--apple-label-primary)' }}
          >
            <span className="font-medium" style={{ fontSize: 'var(--text-body)' }}>
              자산 · 매도
            </span>
            <span className="flex items-center gap-1.5">
              <span
                className="numeric"
                style={{ fontSize: 'var(--text-subhead)', color: 'var(--apple-label-secondary)' }}
              >
                {draftProfile.godeokBaselineSellManwon > 0
                  ? `${formatCompactEok(draftProfile.godeokBaselineSellManwon)} · ${draftProfile.plannedSellYear}`
                  : '미입력'}
              </span>
              {openGroup === 'asset' ? (
                <ChevronUp size={16} strokeWidth={1.75} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
              ) : (
                <ChevronDown size={16} strokeWidth={1.75} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
              )}
            </span>
          </button>

          {openGroup === 'asset' && (
            <div
              className="flex flex-col gap-4 px-4 pb-5 pt-4"
              style={{ borderTop: '1px solid var(--apple-separator)' }}
            >
              <NumericManwonInput
                label="고덕 74 매도 기준가"
                value={draftProfile.godeokBaselineSellManwon}
                onChange={(v) => onChangeProfile({ godeokBaselineSellManwon: v })}
                quickSteps={STEPS_LARGE}
                disabled={isOfflineReadOnly}
              />
              <NumericManwonInput
                label="기존 주담대 잔액"
                value={draftProfile.existingMortgageManwon}
                onChange={(v) => onChangeProfile({ existingMortgageManwon: v })}
                quickSteps={STEPS_SMALL}
                disabled={isOfflineReadOnly}
              />
              <NumericManwonInput
                label="당초 취득가"
                value={draftProfile.houseAcquisitionManwon}
                onChange={(v) => onChangeProfile({ houseAcquisitionManwon: v })}
                quickSteps={STEPS_LARGE}
                disabled={isOfflineReadOnly}
              />
              <div className="grid grid-cols-3 gap-2">
                <label className="flex flex-col gap-1">
                  <span style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}>보유(년)</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={40}
                    disabled={isOfflineReadOnly}
                    value={draftProfile.houseHoldYears}
                    onChange={(e) => onChangeProfile({ houseHoldYears: Math.max(0, Math.min(40, Number(e.target.value) || 0)) })}
                    className="apple-input w-full px-2 text-right font-semibold"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}>거주(년)</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={40}
                    disabled={isOfflineReadOnly}
                    value={draftProfile.houseResideYears}
                    onChange={(e) => onChangeProfile({ houseResideYears: Math.max(0, Math.min(40, Number(e.target.value) || 0)) })}
                    className="apple-input w-full px-2 text-right font-semibold"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}>매도연도</span>
                  <select
                    disabled={isOfflineReadOnly}
                    value={draftProfile.plannedSellYear}
                    onChange={(e) => onChangeProfile({ plannedSellYear: Number(e.target.value) as 2027 | 2028 | 2029 })}
                    className="apple-input w-full px-2 font-semibold"
                  >
                    <option value={2027}>2027</option>
                    <option value={2028}>2028</option>
                    <option value={2029}>2029</option>
                  </select>
                </label>
              </div>

              <div className="flex flex-col gap-1 pt-2" style={{ borderTop: '1px solid var(--apple-separator)' }}>
                <div className="flex justify-between" style={{ fontSize: 'var(--text-subhead)' }}>
                  <span className="font-medium">공동명의 지분</span>
                  <span className="numeric font-semibold" style={{ color: 'var(--apple-blue-text)' }}>
                    {ratioAPct}:{100 - ratioAPct}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={10}
                  disabled={isOfflineReadOnly}
                  aria-label="양두희 공동명의 지분율"
                  value={ratioAPct}
                  onChange={(e) => {
                    const a = Number(e.target.value) / 100;
                    onChangeProfile({ jointOwnershipRatio: [a, Number((1 - a).toFixed(2))] });
                  }}
                  className="w-full"
                  style={{ accentColor: 'var(--apple-blue-button)', minHeight: '2rem' }}
                />
              </div>

              <NumericManwonInput
                label="가용 현금"
                value={draftProfile.cashManwon}
                onChange={(v) => onChangeProfile({ cashManwon: v })}
                quickSteps={STEPS_LARGE}
                disabled={isOfflineReadOnly}
              />
              <NumericManwonInput
                label="해외주식 평가액"
                value={draftProfile.overseasStockEvalManwon}
                onChange={(v) => onChangeProfile({ overseasStockEvalManwon: v })}
                quickSteps={STEPS_SMALL}
                disabled={isOfflineReadOnly}
              />
              <NumericManwonInput
                label="해외주식 취득원가"
                value={draftProfile.overseasStockCostManwon}
                onChange={(v) => onChangeProfile({ overseasStockCostManwon: v })}
                quickSteps={STEPS_SMALL}
                disabled={isOfflineReadOnly}
              />
              <div className="grid grid-cols-2 gap-3 pt-1">
                <label className="flex items-center gap-2" style={{ fontSize: 'var(--text-caption)' }}>
                  <input
                    type="checkbox"
                    disabled={isOfflineReadOnly}
                    checked={draftProfile.overseasStockSplitAccounts}
                    onChange={(e) => onChangeProfile({ overseasStockSplitAccounts: e.target.checked })}
                  />
                  각자 계좌 공제
                </label>
                <label className="flex items-center gap-2" style={{ fontSize: 'var(--text-caption)' }}>
                  <input
                    type="checkbox"
                    disabled={isOfflineReadOnly}
                    checked={draftProfile.overseasStockSplitYears}
                    onChange={(e) => onChangeProfile({ overseasStockSplitYears: e.target.checked })}
                  />
                  해넘김 분할 매도
                </label>
              </div>
            </div>
          )}

          {/* Group 2: 소득·신용·가정가 */}
          <button
            type="button"
            onClick={() => setOpenGroup((g) => (g === 'income' ? null : 'income'))}
            aria-expanded={openGroup === 'income'}
            className="apple-pressable flex w-full items-center justify-between gap-2 border-0 bg-transparent px-4 py-3.5 text-left"
            style={{
              borderTop: '1px solid var(--apple-separator)',
              color: 'var(--apple-label-primary)',
            }}
          >
            <span className="font-medium" style={{ fontSize: 'var(--text-body)' }}>
              소득 · 신용 · 가정가
            </span>
            <span className="flex items-center gap-1.5">
              <span
                className="numeric"
                style={{ fontSize: 'var(--text-subhead)', color: 'var(--apple-label-secondary)' }}
              >
                {totalIncome > 0 ? `합산 ${formatManwonShort(totalIncome)}` : '미입력'}
              </span>
              {openGroup === 'income' ? (
                <ChevronUp size={16} strokeWidth={1.75} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
              ) : (
                <ChevronDown size={16} strokeWidth={1.75} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
              )}
            </span>
          </button>

          {openGroup === 'income' && (
            <div
              className="flex flex-col gap-4 px-4 pb-5 pt-4"
              style={{ borderTop: '1px solid var(--apple-separator)' }}
            >
              <NumericManwonInput
                label="양두희 연소득"
                value={draftProfile.husbandIncomeManwon}
                onChange={(v) => onChangeProfile({ husbandIncomeManwon: v })}
                quickSteps={STEPS_SMALL}
                disabled={isOfflineReadOnly}
              />
              <NumericManwonInput
                label="최수인 연소득"
                value={draftProfile.wifeIncomeManwon}
                onChange={(v) => onChangeProfile({ wifeIncomeManwon: v })}
                quickSteps={STEPS_SMALL}
                disabled={isOfflineReadOnly}
              />
              <NumericManwonInput
                label="양두희 계획 신용대출"
                value={draftProfile.husbandPlannedCreditManwon}
                onChange={(v) => onChangeProfile({ husbandPlannedCreditManwon: v })}
                quickSteps={STEPS_SMALL}
                disabled={isOfflineReadOnly}
              />
              <NumericManwonInput
                label="최수인 계획 신용대출"
                value={draftProfile.wifePlannedCreditManwon}
                onChange={(v) => onChangeProfile({ wifePlannedCreditManwon: v })}
                quickSteps={STEPS_SMALL}
                disabled={isOfflineReadOnly}
              />
              <div className="flex flex-col gap-4 pt-3" style={{ borderTop: '1px solid var(--apple-separator)' }}>
                <NumericManwonInput
                  label="포레온 59㎡ 가정가"
                  value={manualForeon59Manwon}
                  onChange={onChangeManualForeon59}
                  quickSteps={STEPS_LARGE}
                  disabled={isOfflineReadOnly}
                />
                <NumericManwonInput
                  label="포레온 84㎡ 가정가"
                  value={manualForeon84Manwon}
                  onChange={onChangeManualForeon84}
                  quickSteps={STEPS_LARGE}
                  disabled={isOfflineReadOnly}
                />
                <NumericManwonInput
                  label="59㎡ 예상 공시가격"
                  value={draftProfile.foreon59PublicPriceManwon}
                  onChange={(v) => onChangeProfile({ foreon59PublicPriceManwon: v })}
                  quickSteps={STEPS_LARGE}
                  disabled={isOfflineReadOnly}
                />
                <NumericManwonInput
                  label="84㎡ 예상 공시가격"
                  value={draftProfile.foreon84PublicPriceManwon}
                  onChange={(v) => onChangeProfile({ foreon84PublicPriceManwon: v })}
                  quickSteps={STEPS_LARGE}
                  disabled={isOfflineReadOnly}
                />
              </div>
            </div>
          )}

          {/* Group 3: 금리·비용 */}
          <button
            type="button"
            onClick={() => setOpenGroup((g) => (g === 'rate' ? null : 'rate'))}
            aria-expanded={openGroup === 'rate'}
            className="apple-pressable flex w-full items-center justify-between gap-2 border-0 bg-transparent px-4 py-3.5 text-left"
            style={{
              borderTop: '1px solid var(--apple-separator)',
              color: 'var(--apple-label-primary)',
            }}
          >
            <span className="font-medium" style={{ fontSize: 'var(--text-body)' }}>
              금리 · 비용
            </span>
            <span className="flex items-center gap-1.5">
              <span
                className="numeric"
                style={{ fontSize: 'var(--text-subhead)', color: 'var(--apple-label-secondary)' }}
              >
                {draftLoanConfig.mortgageRatePct}% · {getInterestTypeLabel(draftLoanConfig.interestType).replace('5년 ', '')}
              </span>
              {openGroup === 'rate' ? (
                <ChevronUp size={16} strokeWidth={1.75} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
              ) : (
                <ChevronDown size={16} strokeWidth={1.75} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
              )}
            </span>
          </button>

          {openGroup === 'rate' && (
            <div
              className="flex flex-col gap-4 px-4 pb-5 pt-4"
              style={{ borderTop: '1px solid var(--apple-separator)' }}
            >
              <div className="grid grid-cols-2 gap-2.5">
                <label className="flex flex-col gap-1">
                  <span style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}>주담대 금리(%)</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.1"
                    min={0}
                    max={15}
                    disabled={isOfflineReadOnly}
                    value={draftLoanConfig.mortgageRatePct}
                    onChange={(e) => onChangeLoanConfig({ mortgageRatePct: Math.max(0, Math.min(15, Number(e.target.value) || 0)) })}
                    className="apple-input w-full px-3 text-right font-semibold"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}>주담대 유형</span>
                  <select
                    disabled={isOfflineReadOnly}
                    value={draftLoanConfig.interestType}
                    onChange={(e) => onChangeLoanConfig({ interestType: e.target.value as InterestType })}
                    className="apple-input w-full px-2 font-semibold"
                  >
                    <option value="PERIODIC_5Y">{getInterestTypeLabel('PERIODIC_5Y')}</option>
                    <option value="MIXED_5Y">{getInterestTypeLabel('MIXED_5Y')}</option>
                    <option value="VARIABLE">{getInterestTypeLabel('VARIABLE')}</option>
                  </select>
                </label>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <label className="flex flex-col gap-1">
                  <span style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}>신용 금리(%)</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.1"
                    min={0}
                    max={20}
                    disabled={isOfflineReadOnly}
                    value={draftLoanConfig.creditRatePct}
                    onChange={(e) => onChangeLoanConfig({ creditRatePct: Math.max(0, Math.min(20, Number(e.target.value) || 0)) })}
                    className="apple-input w-full px-3 text-right font-semibold"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}>신용 상환</span>
                  <select
                    disabled={isOfflineReadOnly}
                    value={draftLoanConfig.creditType}
                    onChange={(e) => onChangeLoanConfig({ creditType: e.target.value as CreditRepaymentType })}
                    className="apple-input w-full px-2 font-semibold"
                  >
                    <option value="INTEREST_ONLY">{getCreditTypeLabel('INTEREST_ONLY')}</option>
                    <option value="AMORTIZED_5Y">{getCreditTypeLabel('AMORTIZED_5Y')}</option>
                  </select>
                </label>
              </div>

              <div className="flex flex-col gap-4 pt-3" style={{ borderTop: '1px solid var(--apple-separator)' }}>
                <NumericManwonInput
                  label="이사·보관이사"
                  value={draftProfile.movingAndStorageManwon}
                  onChange={(v) => onChangeProfile({ movingAndStorageManwon: v })}
                  quickSteps={STEPS_SMALL}
                  disabled={isOfflineReadOnly}
                />
                <NumericManwonInput
                  label="인테리어 (59㎡)"
                  value={draftProfile.interiorReserve59Manwon}
                  onChange={(v) => onChangeProfile({ interiorReserve59Manwon: v })}
                  quickSteps={STEPS_SMALL}
                  disabled={isOfflineReadOnly}
                />
                <NumericManwonInput
                  label="인테리어 (84㎡)"
                  value={draftProfile.interiorReserve84Manwon}
                  onChange={(v) => onChangeProfile({ interiorReserve84Manwon: v })}
                  quickSteps={STEPS_SMALL}
                  disabled={isOfflineReadOnly}
                />
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="flex flex-col gap-1">
                    <span style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}>매도 복비(%)</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.05"
                      min={0}
                      max={1}
                      disabled={isOfflineReadOnly}
                      placeholder="법정상한"
                      value={draftProfile.customSellBrokerageRatePct ?? ''}
                      onChange={(e) =>
                        onChangeProfile({
                          customSellBrokerageRatePct: e.target.value === '' ? null : Number(e.target.value),
                        })
                      }
                      className="apple-input w-full px-3 text-right font-semibold"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}>매수 복비(%)</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.05"
                      min={0}
                      max={1}
                      disabled={isOfflineReadOnly}
                      placeholder="법정상한"
                      value={draftProfile.customBuyBrokerageRatePct ?? ''}
                      onChange={(e) =>
                        onChangeProfile({
                          customBuyBrokerageRatePct: e.target.value === '' ? null : Number(e.target.value),
                        })
                      }
                      className="apple-input w-full px-3 text-right font-semibold"
                    />
                  </label>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 5. Tax Summary — single Inset Grouped List with tap-to-expand */}
      <section className="flex flex-col gap-1.5" aria-label="세금 요약">
        <h3
          className="m-0 px-1 font-semibold"
          style={{ fontSize: 'var(--text-subhead)', color: 'var(--apple-label-secondary)' }}
        >
          세금 요약
        </h3>

        <div className="card overflow-hidden">
          {/* 취득세 */}
          <button
            type="button"
            onClick={() => setOpenTaxKey((k) => (k === 'acq' ? null : 'acq'))}
            aria-expanded={openTaxKey === 'acq'}
            className="apple-pressable flex w-full items-center justify-between gap-3 border-0 bg-transparent px-4 py-3.5 text-left"
            style={{ color: 'var(--apple-label-primary)' }}
          >
            <div className="min-w-0">
              <span className="block font-medium" style={{ fontSize: 'var(--text-subhead)' }}>
                취득세 ({targetContext.areaM2}㎡)
              </span>
              <span className="block" style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}>
                세율 {acqDetail.ratePct}% · 공식
              </span>
            </div>
            <span className="flex shrink-0 items-center gap-1.5">
              <span className="numeric font-semibold" style={{ fontSize: 'var(--text-body)' }}>
                {formatManwonShort(acqDetail.totalManwon)}
              </span>
              {openTaxKey === 'acq' ? (
                <ChevronUp size={15} strokeWidth={1.75} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
              ) : (
                <ChevronDown size={15} strokeWidth={1.75} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
              )}
            </span>
          </button>
          {openTaxKey === 'acq' && (
            <div
              className="px-4 pb-3.5 pt-2.5"
              style={{
                borderTop: '1px solid var(--apple-separator)',
                fontSize: 'var(--text-caption)',
                color: 'var(--apple-label-secondary)',
              }}
            >
              {acqDetail.basis}
            </div>
          )}

          {/* 양도세 */}
          <button
            type="button"
            onClick={() => setOpenTaxKey((k) => (k === 'cgt' ? null : 'cgt'))}
            aria-expanded={openTaxKey === 'cgt'}
            className="apple-pressable flex w-full items-center justify-between gap-3 border-0 bg-transparent px-4 py-3.5 text-left"
            style={{
              borderTop: '1px solid var(--apple-separator)',
              color: 'var(--apple-label-primary)',
            }}
          >
            <div className="min-w-0">
              <span className="block font-medium" style={{ fontSize: 'var(--text-subhead)' }}>
                고덕 양도세 ({draftProfile.plannedSellYear})
              </span>
              <span className="block" style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}>
                지분 {ratioAPct}:{100 - ratioAPct} · <span style={{ color: 'var(--apple-green-text)' }}>공식 확인</span>
              </span>
            </div>
            <span className="flex shrink-0 items-center gap-1.5">
              <span className="numeric font-semibold" style={{ fontSize: 'var(--text-body)' }}>
                {formatManwonShort(selectedCgt.totalTaxManwon)}
              </span>
              {openTaxKey === 'cgt' ? (
                <ChevronUp size={15} strokeWidth={1.75} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
              ) : (
                <ChevronDown size={15} strokeWidth={1.75} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
              )}
            </span>
          </button>
          {openTaxKey === 'cgt' && (
            <div
              className="flex flex-col gap-1.5 px-4 pb-3.5 pt-2.5"
              style={{ borderTop: '1px solid var(--apple-separator)' }}
            >
              {cgtByYear.map((row) => {
                const selected = row.sellYear === draftProfile.plannedSellYear;
                return (
                  <div
                    key={row.sellYear}
                    className="flex items-center justify-between py-1"
                    style={{
                      fontSize: 'var(--text-caption)',
                      color: selected ? 'var(--apple-blue-text)' : 'var(--apple-label-secondary)',
                      fontWeight: selected ? 600 : 400,
                    }}
                  >
                    <span>
                      {row.sellYear}년 매도 · 공제 {row.deductionRatePct}%
                    </span>
                    <span className="numeric">{row.totalTaxManwon.toLocaleString()}만</span>
                  </div>
                );
              })}
            </div>
          )}

          {/* 종부세 */}
          <button
            type="button"
            onClick={() => setOpenTaxKey((k) => (k === 'holding' ? null : 'holding'))}
            aria-expanded={openTaxKey === 'holding'}
            className="apple-pressable flex w-full items-center justify-between gap-3 border-0 bg-transparent px-4 py-3.5 text-left"
            style={{
              borderTop: '1px solid var(--apple-separator)',
              color: 'var(--apple-label-primary)',
            }}
          >
            <div className="min-w-0">
              <span className="block font-medium" style={{ fontSize: 'var(--text-subhead)' }}>
                2027 종부세 (실거주)
              </span>
              <span className="block" style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}>
                공시가 {formatManwonShort(targetContext.publicPrice)} · <span style={{ color: 'var(--apple-green-text)' }}>공식 확인 (실거주 14억)</span>
              </span>
            </div>
            <span className="flex shrink-0 items-center gap-1.5">
              <span className="numeric font-semibold" style={{ fontSize: 'var(--text-body)' }}>
                {formatManwonShort(holdingTaxReside.singleSpecialManwon)}
              </span>
              {openTaxKey === 'holding' ? (
                <ChevronUp size={15} strokeWidth={1.75} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
              ) : (
                <ChevronDown size={15} strokeWidth={1.75} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
              )}
            </span>
          </button>
          {openTaxKey === 'holding' && (
            <div
              className="flex flex-col gap-1 px-4 pb-3.5 pt-2.5"
              style={{
                borderTop: '1px solid var(--apple-separator)',
                fontSize: 'var(--text-caption)',
                color: 'var(--apple-label-secondary)',
              }}
            >
              <div className="flex justify-between">
                <span>부부 각자 (인별 9억)</span>
                <span className="numeric font-medium" style={{ color: 'var(--apple-label-primary)' }}>
                  {holdingTaxReside.jointSeparateManwon.toLocaleString()}만
                </span>
              </div>
              <div className="flex justify-between">
                <span>1주택 특례 (실거주 14억)</span>
                <span className="numeric font-medium" style={{ color: 'var(--apple-label-primary)' }}>
                  {holdingTaxReside.singleSpecialManwon.toLocaleString()}만
                </span>
              </div>
            </div>
          )}

          {/* 해외주식 양도세 */}
          <button
            type="button"
            onClick={() => setOpenTaxKey((k) => (k === 'stock' ? null : 'stock'))}
            aria-expanded={openTaxKey === 'stock'}
            className="apple-pressable flex w-full items-center justify-between gap-3 border-0 bg-transparent px-4 py-3.5 text-left"
            style={{
              borderTop: '1px solid var(--apple-separator)',
              color: 'var(--apple-label-primary)',
            }}
          >
            <div className="min-w-0">
              <span className="block font-medium" style={{ fontSize: 'var(--text-subhead)' }}>
                해외주식 양도세
              </span>
              <span className="block" style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}>
                22% 분리과세 · 공식
              </span>
            </div>
            <span className="flex shrink-0 items-center gap-1.5">
              <span className="numeric font-semibold" style={{ fontSize: 'var(--text-body)' }}>
                {formatManwonShort(stockTax.totalTaxManwon)}
              </span>
              {openTaxKey === 'stock' ? (
                <ChevronUp size={15} strokeWidth={1.75} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
              ) : (
                <ChevronDown size={15} strokeWidth={1.75} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
              )}
            </span>
          </button>
          {openTaxKey === 'stock' && (
            <div
              className="flex flex-col gap-1 px-4 pb-3.5 pt-2.5"
              style={{
                borderTop: '1px solid var(--apple-separator)',
                fontSize: 'var(--text-caption)',
                color: 'var(--apple-label-secondary)',
              }}
            >
              <span>{stockTax.basis}</span>
              <div className="flex justify-between pt-0.5">
                <span>세후 순매도 가용액</span>
                <span className="numeric font-semibold" style={{ color: 'var(--apple-green-text)' }}>
                  {stockTax.netProceedsManwon.toLocaleString()}만
                </span>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 6. Advanced Disclosures — Formula & Sensitivity Matrix */}
      <div className="card overflow-hidden">
        <button
          type="button"
          onClick={() => setOpenMatrix((v) => !v)}
          aria-expanded={openMatrix}
          className="apple-pressable flex w-full items-center justify-between border-0 bg-transparent px-4 py-3.5 text-left"
          style={{ color: 'var(--apple-label-primary)' }}
        >
          <span className="font-medium" style={{ fontSize: 'var(--text-subhead)' }}>
            민감도 매트릭스
          </span>
          {openMatrix ? (
            <ChevronUp size={16} strokeWidth={1.75} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
          ) : (
            <ChevronDown size={16} strokeWidth={1.75} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
          )}
        </button>

        {openMatrix && (
          <div className="px-4 pb-4 pt-3" style={{ borderTop: '1px solid var(--apple-separator)' }}>
            <div
              role="tablist"
              aria-label="민감도 금리 변동"
              className="mb-3 grid grid-cols-3 gap-1 rounded-[0.625rem] p-[3px]"
              style={{ background: 'var(--apple-bg-tertiary)' }}
            >
              {([-0.5, 0, 0.5] as const).map((delta) => {
                const selected = matrixRateDelta === delta;
                return (
                  <button
                    key={delta}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setMatrixRateDelta(delta)}
                    className="apple-pressable rounded-[0.4375rem] border-0 font-semibold"
                    style={{
                      minHeight: '2rem',
                      fontSize: 'var(--text-caption)',
                      background: selected ? 'var(--apple-bg-secondary)' : 'transparent',
                      color: selected ? 'var(--apple-label-primary)' : 'var(--apple-label-secondary)',
                    }}
                  >
                    {delta === 0 ? '기준' : delta > 0 ? '+0.5%p' : '\u22120.5%p'}
                  </button>
                );
              })}
            </div>

            {!sensitivityGrid ? (
              <p className="m-0" style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}>
                매도·매수가 입력 시 표시됩니다.
              </p>
            ) : (
              <table className="apple-table" aria-label="매도가 매수가 교차 과부족 표">
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--apple-separator)' }}>
                    <th scope="col" className="py-1.5 text-left" style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}>
                      매도 \ 매수
                    </th>
                    {sensitivityGrid.buyPrices.map((bp) => (
                      <th key={bp} scope="col" className="numeric py-1.5 font-semibold" style={{ fontSize: 'var(--text-caption)' }}>
                        {formatCompactEok(bp)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {sensitivityGrid.rows.map((cells, rIdx) => (
                    <tr key={rIdx} style={{ borderBottom: rIdx === 2 ? 'none' : '1px solid var(--apple-separator)' }}>
                      <th scope="row" className="numeric py-2 text-left font-semibold" style={{ fontSize: 'var(--text-caption)', textAlign: 'left' }}>
                        {formatCompactEok(sensitivityGrid.sellPrices[rIdx])}
                      </th>
                      {cells.map((cell, cIdx) => (
                        <td
                          key={cIdx}
                          className="numeric py-2 align-top font-semibold"
                          style={{
                            fontSize: 'var(--text-caption)',
                            color:
                              cell.verdict === 'PASS'
                                ? 'var(--apple-green-text)'
                                : cell.verdict === 'CONDITIONAL'
                                  ? 'var(--apple-orange-text)'
                                  : 'var(--apple-red-text)',
                          }}
                        >
                          <div className="flex flex-col items-end leading-tight">
                            <span>{formatCompactEok(cell.surplus, true)}</span>
                            <span
                              style={{
                                fontSize: '0.6875rem',
                                fontWeight: 400,
                                color: 'var(--apple-label-tertiary)',
                              }}
                            >
                              월 {Math.round(cell.monthlyPayment).toLocaleString()}만
                            </span>
                          </div>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={() => setOpenFormulaDetail((v) => !v)}
          aria-expanded={openFormulaDetail}
          className="apple-pressable flex w-full items-center justify-between border-0 bg-transparent px-4 py-3.5 text-left"
          style={{
            borderTop: '1px solid var(--apple-separator)',
            color: 'var(--apple-label-primary)',
          }}
        >
          <span className="font-medium" style={{ fontSize: 'var(--text-subhead)' }}>
            수식 · 출처
          </span>
          {openFormulaDetail ? (
            <ChevronUp size={16} strokeWidth={1.75} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
          ) : (
            <ChevronDown size={16} strokeWidth={1.75} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
          )}
        </button>

        {openFormulaDetail && (
          <div className="px-4 pb-4 pt-3" style={{ borderTop: '1px solid var(--apple-separator)' }}>
            <ul className="m-0 mb-3 flex list-none flex-col gap-1 p-0" style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-primary)' }}>
              {selectedCgt.steps.map((step, i) => (
                <li key={i} className="numeric" style={{ textAlign: 'left' }}>
                  · {step}
                </li>
              ))}
            </ul>
            <ul
              className="m-0 flex list-none flex-col gap-2 pt-3"
              style={{ borderTop: '1px solid var(--apple-separator)' }}
            >
              {RULE_SOURCE_MATRIX.map((meta) => {
                const safeHref = sanitizeExternalUrl(meta.officialUrl);
                const statusColor =
                  meta.status === 'OFFICIAL'
                    ? 'var(--apple-green-text)'
                    : meta.status === 'LOCKED_OFF'
                      ? 'var(--apple-red-text)'
                      : 'var(--apple-orange-text)';
                return (
                  <li key={meta.key} className="flex items-center justify-between gap-2" style={{ fontSize: 'var(--text-caption)' }}>
                    <span className="min-w-0 truncate" style={{ color: 'var(--apple-label-secondary)' }}>
                      {meta.label}
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      <span className="font-medium" style={{ color: statusColor }}>
                        {meta.statusLabel}
                      </span>
                      {safeHref && (
                        <a href={safeHref} target="_blank" rel="noopener noreferrer" aria-label={`${meta.label} 원문`}>
                          <ExternalLink size={12} strokeWidth={1.5} aria-hidden="true" />
                        </a>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>

      {/* Dirty Sticky Save / Discard Bar */}
      {isDirty && !isOfflineReadOnly && (
        <div
          className="no-print fixed left-0 right-0 z-20 px-4 py-2.5"
          style={{
            bottom: 'calc(3.8125rem + env(safe-area-inset-bottom))',
            background: 'var(--apple-bg-elevated)',
            borderTop: '1px solid var(--apple-separator)',
          }}
        >
          <div className="mx-auto grid w-full max-w-[680px] grid-cols-2 gap-3">
            <button
              type="button"
              disabled={isSaving}
              onClick={onDiscardChanges}
              className="apple-btn-secondary apple-pressable px-3"
              style={{ fontSize: 'var(--text-subhead)' }}
            >
              취소
            </button>
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void onSaveSharedState()}
              className="apple-btn-primary apple-pressable px-3"
              style={{ fontSize: 'var(--text-subhead)' }}
            >
              {isSaving ? '저장 중...' : '저장'}
            </button>
          </div>
        </div>
      )}

      {/* HTTP 409 REVISION_CONFLICT Sheet */}
      <SheetDialog
        open={Boolean(revisionConflict)}
        title="동시 수정 충돌"
        onClose={onDismissConflict}
      >
        {revisionConflict && (
          <div className="card flex flex-col gap-3 p-4">
            <div className="flex items-start gap-2.5">
              <AlertTriangle
                size={18}
                strokeWidth={1.75}
                className="mt-0.5 shrink-0"
                style={{ color: 'var(--apple-orange-graphic)' }}
                aria-hidden="true"
              />
              <p className="m-0" style={{ fontSize: 'var(--text-subhead)', color: 'var(--apple-label-primary)' }}>
                다른 기기에서 v{revisionConflict.currentRevision}로 저장되었습니다.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-2">
              <button
                type="button"
                onClick={onResolveConflictLoadLatest}
                className="apple-btn-primary apple-pressable w-full px-4"
                style={{ fontSize: 'var(--text-subhead)' }}
              >
                최신값 불러오기 (v{revisionConflict.currentRevision})
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => void onResolveConflictOverwrite()}
                className="apple-btn-secondary apple-pressable w-full px-4"
                style={{ fontSize: 'var(--text-subhead)' }}
              >
                내 값으로 덮어쓰기
              </button>
            </div>
          </div>
        )}
      </SheetDialog>
    </div>
  );
}
