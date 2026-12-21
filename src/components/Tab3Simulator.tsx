import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  ExternalLink,
  RotateCcw,
  Sliders,
  Trash2,
  X,
} from 'lucide-react';
import {
  RULE_SOURCE_MATRIX,
  calcAcquisitionTax,
  calcComprehensiveHoldingTax2027,
  calcOneHouseJointCgt,
  compareCoupleLoanStrategies,
  evaluateUpgradeAffordability,
  normalizeRatios,
} from '../engine/taxAndLoanEngine';
import type {
  AppStateRecord,
  AssetProfile,
  BorrowerStrategyType,
  CreditRepaymentType,
  DeltaBriefingSummary,
  InterestType,
  ListingItem,
  LoanSimulationConfig,
  RuleConfig,
} from '../types/domain';
import { resolveBaselinePrices } from '../utils/baselinePrices';
import {
  copyTextToClipboard,
  formatCompactEok,
  formatKoreanManwon,
  formatManwonShort,
  formatSignedManwon,
  getCreditTypeLabel,
  getInterestTypeLabel,
  getVerdictMeta,
  sanitizeExternalUrl,
} from '../utils/format';
import { triggerHaptic } from '../utils/haptics';
import type { ViewDensity } from '../utils/userComfort';
import { AppleSelectMenu } from './shared/AppleSelectMenu';
import { NumericManwonInput } from './shared/NumericManwonInput';
import { SheetDialog } from './shared/SheetDialog';
import { TermTooltip } from './shared/TermTooltip';

export type SimulatorTargetMode = 'FOREON_59' | 'FOREON_84' | 'APPLIED_LISTING';

export interface RevisionConflictState {
  currentRevision: number;
  latestAppState: AppStateRecord;
}

interface ScenarioSnapshot {
  id: string;
  name: string;
  savedAt: string;
  targetLabel: string;
  sellManwon: number;
  buyManwon: number;
  mortgageRatePct: number;
  surplusManwon: number;
  monthlyPaymentManwon: number;
  verdict: 'PASS' | 'CONDITIONAL' | 'FAIL';
}

const SNAPSHOT_STORAGE_KEY = 'foreon_simulator_snapshots_v1';

function loadSnapshots(): ScenarioSnapshot[] {
  try {
    const raw = localStorage.getItem(SNAPSHOT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 3) : [];
  } catch {
    return [];
  }
}

interface Tab3SimulatorProps {
  draftProfile: AssetProfile;
  draftLoanConfig: LoanSimulationConfig;
  savedProfile: AssetProfile;
  savedLoanConfig: LoanSimulationConfig;
  ruleConfig: RuleConfig;
  listings: ListingItem[];
  deltaBriefing: DeltaBriefingSummary;
  appliedListing: ListingItem | null;
  initialUnit?: 'FOREON_59' | 'FOREON_84';
  viewDensity?: ViewDensity;
  onChangeViewDensity?: (density: ViewDensity) => void;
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
  onNotifyToast?: (msg: string, severity?: 'success' | 'info' | 'warning') => void;
}

const STEPS_LARGE = [-5000, -1000, 1000, 5000];
const STEPS_SMALL = [-1000, -500, 500, 1000];

const SELL_YEAR_OPTIONS = [
  { value: '2027' as const, label: '2027년' },
  { value: '2028' as const, label: '2028년' },
  { value: '2029' as const, label: '2029년' },
];

const INTEREST_TYPE_OPTIONS = [
  { value: 'PERIODIC_5Y' as const, label: getInterestTypeLabel('PERIODIC_5Y') },
  { value: 'MIXED_5Y' as const, label: getInterestTypeLabel('MIXED_5Y') },
  { value: 'VARIABLE' as const, label: getInterestTypeLabel('VARIABLE') },
];

const CREDIT_TYPE_OPTIONS = [
  { value: 'INTEREST_ONLY' as const, label: getCreditTypeLabel('INTEREST_ONLY') },
  { value: 'AMORTIZED_5Y' as const, label: getCreditTypeLabel('AMORTIZED_5Y') },
];

export function Tab3Simulator({
  draftProfile,
  draftLoanConfig,
  savedProfile,
  savedLoanConfig,
  ruleConfig,
  listings,
  deltaBriefing,
  appliedListing,
  initialUnit = 'FOREON_59',
  viewDensity = 'detailed',
  onChangeViewDensity,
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
  onNotifyToast,
}: Tab3SimulatorProps) {
  const [targetMode, setTargetMode] = useState<SimulatorTargetMode>(
    appliedListing ? 'APPLIED_LISTING' : initialUnit
  );

  useEffect(() => {
    if (appliedListing) {
      setTargetMode('APPLIED_LISTING');
    } else if (initialUnit) {
      setTargetMode(initialUnit);
    }
  }, [appliedListing, initialUnit]);

  // #49 다중 확장 가능한 입력 아코디언
  const [openGroups, setOpenGroups] = useState<Set<'asset' | 'income' | 'rate'>>(() => new Set());
  const toggleGroup = (key: 'asset' | 'income' | 'rate') => {
    setOpenGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const [openTaxKey, setOpenTaxKey] = useState<'cgt' | 'holding' | 'acq' | null>(null);
  const [openFormulaDetail, setOpenFormulaDetail] = useState(false);
  const [openMatrix, setOpenMatrix] = useState(false);
  const [matrixRateDelta, setMatrixRateDelta] = useState<-0.5 | 0 | 0.5>(0);
  // #45 민감도 매트릭스 간격 선택
  const [matrixStepManwon, setMatrixStepManwon] = useState<3000 | 5000 | 10000>(5000);
  // #50 히어로 금리 스트레스 테스트 임시 슬라이더
  const [stressRateDelta, setStressRateDelta] = useState(0);
  // #44 대출 3안 확장 & 핀 선택
  const [expandedStrategy, setExpandedStrategy] = useState<BorrowerStrategyType | null>(null);
  const [pinnedStrategy, setPinnedStrategy] = useState<BorrowerStrategyType | null>(null);
  // #52 실주거 월비용 토글 (원리금 + 관리비 추정 35만 + 월할 종부세)
  const [includeHousingCost, setIncludeHousingCost] = useState(false);
  // #42 변경 Diff 요약 토글
  const [showDiffSummary, setShowDiffSummary] = useState(false);
  // #48 시나리오 스냅샷
  const [snapshots, setSnapshots] = useState<ScenarioSnapshot[]>(() => loadSnapshots());
  const [snapshotSheetOpen, setSnapshotSheetOpen] = useState(false);
  // #41 매수가 인라인 편집 토글
  const [editingTargetPrice, setEditingTargetPrice] = useState(false);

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

  const effectiveMortgageRate = Math.max(0.5, Number((draftLoanConfig.mortgageRatePct + stressRateDelta).toFixed(2)));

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
        overseasStockEvalManwon: 0,
        overseasStockCostManwon: 0,
        overseasStockSplitAccounts: false,
        overseasStockSplitYears: false,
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
        mortgageRatePct: effectiveMortgageRate,
        interestType: draftLoanConfig.interestType,
        creditRatePct: draftLoanConfig.creditRatePct,
        creditType: draftLoanConfig.creditType,
        config: ruleConfig,
      }),
    [draftProfile, draftLoanConfig, effectiveMortgageRate, ruleConfig, targetContext]
  );

  const loanComparison = useMemo(
    () =>
      compareCoupleLoanStrategies({
        kbAssessedPriceManwon: targetContext.kb > 0 ? targetContext.kb : targetContext.price,
        husbandIncomeManwon: draftProfile.husbandIncomeManwon,
        wifeIncomeManwon: draftProfile.wifeIncomeManwon,
        husbandPlannedCreditManwon: draftProfile.husbandPlannedCreditManwon,
        wifePlannedCreditManwon: draftProfile.wifePlannedCreditManwon,
        mortgageRatePct: effectiveMortgageRate,
        interestType: draftLoanConfig.interestType,
        creditRatePct: draftLoanConfig.creditRatePct,
        creditType: draftLoanConfig.creditType,
        config: ruleConfig,
      }),
    [targetContext, draftProfile, draftLoanConfig, effectiveMortgageRate, ruleConfig]
  );

  const sortedStrategies = useMemo(() => {
    return [...loanComparison.strategies].sort((a, b) => {
      if (a.strategy === loanComparison.recommended.strategy) return -1;
      if (b.strategy === loanComparison.recommended.strategy) return 1;
      return b.totalLoanCapacityManwon - a.totalLoanCapacityManwon;
    });
  }, [loanComparison]);

  const activeStrategyObj = useMemo(() => {
    if (!pinnedStrategy) return loanComparison.recommended;
    return loanComparison.strategies.find((s) => s.strategy === pinnedStrategy) ?? loanComparison.recommended;
  }, [loanComparison, pinnedStrategy]);

  const runnerUpCapacity = sortedStrategies[1]?.totalLoanCapacityManwon ?? 0;

  // #44 핀 고정 시 과부족/월납입 실시간 재산정
  const displaySurplusManwon = useMemo(() => {
    if (!pinnedStrategy || pinnedStrategy === evaluation.optimalBorrowerStrategy.strategy) {
      return evaluation.surplusOrShortfallManwon;
    }
    const deltaLoan = activeStrategyObj.totalLoanCapacityManwon - evaluation.optimalBorrowerStrategy.totalLoanCapacityManwon;
    return evaluation.surplusOrShortfallManwon + deltaLoan;
  }, [pinnedStrategy, evaluation, activeStrategyObj]);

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

  // #46 50:50 대비 양도세 차이
  const cgtAt5050 = useMemo(
    () =>
      calcOneHouseJointCgt({
        sellPriceManwon: draftProfile.godeokBaselineSellManwon,
        acquisitionCostManwon: draftProfile.houseAcquisitionManwon,
        holdYears: draftProfile.houseHoldYears,
        resideYears: draftProfile.houseResideYears,
        sellYear: draftProfile.plannedSellYear,
        ratios: [0.5, 0.5],
        config: ruleConfig,
      }).totalTaxManwon,
    [draftProfile, ruleConfig]
  );

  const selectedCgt = cgtByYear.find((c) => c.sellYear === draftProfile.plannedSellYear) ?? cgtByYear[0];
  const cgtDeltaVs5050 = selectedCgt.totalTaxManwon - cgtAt5050;

  const holdingTaxReside = useMemo(
    () =>
      calcComprehensiveHoldingTax2027({
        publicPriceManwon: targetContext.publicPrice,
        ratios: draftProfile.jointOwnershipRatio,
        isResiding: true,
        creditRatePct: draftProfile.holdingTaxCreditRatePct,
        config: ruleConfig,
      }),
    [targetContext.publicPrice, draftProfile.jointOwnershipRatio, draftProfile.holdingTaxCreditRatePct, ruleConfig]
  );

  // #52 실주거 월비용 계산 (원리금 + 관리비 35만 + 월할 종부세)
  const monthlyHoldingTax = Math.round(holdingTaxReside.singleSpecialManwon / 12);
  const estimatedMaintenanceManwon = targetContext.areaM2 > 75 ? 38 : 30;
  const displayMonthlyPayment = includeHousingCost
    ? evaluation.actualMonthlyPaymentManwon + estimatedMaintenanceManwon + monthlyHoldingTax
    : evaluation.actualMonthlyPaymentManwon;

  // #47 15억/25억 대출 절벽 근접 경보
  const cliffWarning = useMemo(() => {
    const assessed = targetContext.kb > 0 ? targetContext.kb : targetContext.price;
    if (assessed <= 0) return null;
    const dist15 = assessed - 150000;
    const dist25 = assessed - 250000;
    if (Math.abs(dist25) <= 5000) {
      return {
        threshold: '25억',
        dist: dist25,
        text:
          dist25 > 0
            ? `25억 절벽 ${formatManwonShort(dist25)} 초과 (주담대 한도 2억 적용 중)`
            : `25억 절벽까지 ${formatManwonShort(Math.abs(dist25))} 여유 (초과 시 한도 4억→2억 급감)`,
        isOver: dist25 > 0,
      };
    }
    if (Math.abs(dist15) <= 5000) {
      return {
        threshold: '15억',
        dist: dist15,
        text:
          dist15 > 0
            ? `15억 구간 ${formatManwonShort(dist15)} 초과 (주담대 한도 4억 적용 중)`
            : `15억 구간까지 ${formatManwonShort(Math.abs(dist15))} 여유 (초과 시 한도 6억→4억 감소)`,
        isOver: dist15 > 0,
      };
    }
    return null;
  }, [targetContext]);

  // #42 변경된 필드 Diff 목록
  const diffItems = useMemo(() => {
    const diffs: string[] = [];
    if (draftProfile.godeokBaselineSellManwon !== savedProfile.godeokBaselineSellManwon) {
      diffs.push(`고덕 매도가 ${formatCompactEok(savedProfile.godeokBaselineSellManwon)} → ${formatCompactEok(draftProfile.godeokBaselineSellManwon)}`);
    }
    if (draftProfile.existingMortgageManwon !== savedProfile.existingMortgageManwon) {
      diffs.push(`기존 주담대 ${formatManwonShort(savedProfile.existingMortgageManwon)} → ${formatManwonShort(draftProfile.existingMortgageManwon)}`);
    }
    if (draftProfile.cashManwon !== savedProfile.cashManwon) {
      diffs.push(`가용 자금 ${formatCompactEok(savedProfile.cashManwon)} → ${formatCompactEok(draftProfile.cashManwon)}`);
    }
    if (draftProfile.plannedSellYear !== savedProfile.plannedSellYear) {
      diffs.push(`매도연도 ${savedProfile.plannedSellYear} → ${draftProfile.plannedSellYear}`);
    }
    if (
      draftProfile.husbandIncomeManwon !== savedProfile.husbandIncomeManwon ||
      draftProfile.wifeIncomeManwon !== savedProfile.wifeIncomeManwon
    ) {
      diffs.push(`부부 연소득 변경`);
    }
    if (
      draftLoanConfig.mortgageRatePct !== savedLoanConfig.mortgageRatePct ||
      draftLoanConfig.interestType !== savedLoanConfig.interestType
    ) {
      diffs.push(`주담대 금리 ${savedLoanConfig.mortgageRatePct}% → ${draftLoanConfig.mortgageRatePct}%`);
    }
    if (diffs.length === 0 && isDirty) {
      diffs.push('세부 비용·지분·신용 조건 변경됨');
    }
    return diffs;
  }, [draftProfile, savedProfile, draftLoanConfig, savedLoanConfig, isDirty]);

  const sensitivityGrid = useMemo(() => {
    if (!openMatrix || draftProfile.godeokBaselineSellManwon <= 0 || targetContext.price <= 0) {
      return null;
    }
    const sellDeltas = [-matrixStepManwon, 0, matrixStepManwon];
    const buyDeltas = [-matrixStepManwon, 0, matrixStepManwon];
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
            overseasStockEvalManwon: 0,
            overseasStockCostManwon: 0,
            overseasStockSplitAccounts: false,
            overseasStockSplitYears: false,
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
            mortgageRatePct: Math.max(0.5, effectiveMortgageRate + matrixRateDelta),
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
  }, [openMatrix, matrixStepManwon, matrixRateDelta, draftProfile, draftLoanConfig, effectiveMortgageRate, targetContext, ruleConfig]);

  // #48 스냅샷 저장
  const handleSaveSnapshot = () => {
    const snap: ScenarioSnapshot = {
      id: `snap-${Date.now()}`,
      name: `${targetContext.label} (${snapshots.length + 1})`,
      savedAt: new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }),
      targetLabel: targetContext.label,
      sellManwon: draftProfile.godeokBaselineSellManwon,
      buyManwon: targetContext.price,
      mortgageRatePct: effectiveMortgageRate,
      surplusManwon: displaySurplusManwon,
      monthlyPaymentManwon: evaluation.actualMonthlyPaymentManwon,
      verdict: evaluation.verdict,
    };
    const next = [snap, ...snapshots].slice(0, 3);
    setSnapshots(next);
    try {
      localStorage.setItem(SNAPSHOT_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota
    }
    triggerHaptic('success');
    onNotifyToast?.(`시나리오 "${snap.name}" 저장됨 (최대 3개 비교 가능)`, 'success');
  };

  // #68 카카오톡 시뮬레이션 요약 복사
  const handleCopySimSummary = async () => {
    const lines = [
      `[포레온 시뮬레이션 결과 — ${targetContext.label}]`,
      `• 매수 가정가: ${formatKoreanManwon(targetContext.price)} / 고덕 매도가: ${formatKoreanManwon(draftProfile.godeokBaselineSellManwon)}`,
      `• 판정: ${getVerdictMeta(evaluation.verdict).label} (과부족 ${formatSignedManwon(displaySurplusManwon)})`,
      `• 월 원리금: ${formatManwonShort(evaluation.actualMonthlyPaymentManwon)} (금리 ${effectiveMortgageRate}%)`,
      `• 추천 대출: ${activeStrategyObj.label} (한도 ${formatCompactEok(activeStrategyObj.totalLoanCapacityManwon)})`,
      `• 예상 양도세(${draftProfile.plannedSellYear}): ${formatManwonShort(selectedCgt.totalTaxManwon)} / 취득세: ${formatManwonShort(acqDetail.totalManwon)}`,
    ];
    const ok = await copyTextToClipboard(lines.join('\n'));
    triggerHaptic(ok ? 'success' : 'warning');
    onNotifyToast?.(
      ok ? '시뮬레이션 요약을 클립보드에 복사했습니다.' : '복사에 실패했습니다.',
      ok ? 'success' : 'warning'
    );
  };

  const verdictMeta = getVerdictMeta(evaluation.verdict);
  const verdictColor =
    evaluation.verdict === 'PASS'
      ? 'var(--apple-green-text)'
      : evaluation.verdict === 'CONDITIONAL'
        ? 'var(--apple-orange-text)'
        : 'var(--apple-red-text)';
  const [normalizedRatioA] = normalizeRatios(draftProfile.jointOwnershipRatio);
  const ratioAPct = Math.round(normalizedRatioA * 100);
  const totalIncome = draftProfile.husbandIncomeManwon + draftProfile.wifeIncomeManwon;

  const targetModeIndex = targetMode === 'FOREON_59' ? 0 : targetMode === 'FOREON_84' ? 1 : 2;
  const currentManualPrice = targetMode === 'FOREON_59' ? manualForeon59Manwon : manualForeon84Manwon;

  // #43 자금 흐름 워터폴 데이터
  const waterfallSteps = useMemo(() => {
    const sellBrokerage = evaluation.breakdown.sellBrokerageManwon;
    const buyCosts =
      evaluation.breakdown.acqTaxManwon +
      evaluation.breakdown.buyBrokerageManwon +
      evaluation.breakdown.registrationFeeManwon +
      evaluation.breakdown.movingAndStorageManwon +
      evaluation.breakdown.interiorReserveManwon;
    const totalLoan = evaluation.usedMortgageManwon + evaluation.usedCreditManwon;
    return [
      { label: '고덕 매도가', amount: draftProfile.godeokBaselineSellManwon, tone: 'blue' as const },
      { label: '기존 주담대 상환', amount: -draftProfile.existingMortgageManwon, tone: 'red' as const },
      { label: '양도세·매도복비', amount: -(evaluation.deferredTaxReserveManwon + sellBrokerage), tone: 'red' as const },
      { label: '보유 현금', amount: draftProfile.cashManwon, tone: 'green' as const },
      { label: '신규 대출 활용', amount: totalLoan, tone: 'green' as const },
      { label: '포레온 매수·부대비', amount: -(targetContext.price + buyCosts), tone: 'red' as const },
      {
        label: '최종 과부족',
        amount: displaySurplusManwon,
        tone: displaySurplusManwon >= 0 ? ('green' as const) : ('red' as const),
      },
    ];
  }, [evaluation, draftProfile, targetContext.price, displaySurplusManwon]);

  const maxWaterfallAbs = useMemo(
    () => Math.max(1, ...waterfallSteps.map((s) => Math.abs(s.amount))),
    [waterfallSteps]
  );

  return (
    <div className={`flex w-full min-w-0 flex-col gap-5 ${isDirty ? 'pb-32' : 'pb-6'}`}>
      {/* 1. Segmented Target (#14 슬라이딩 필) + Snapshot & Policy Buttons */}
      <section className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <h2
            className="m-0 font-semibold"
            style={{ fontSize: 'var(--text-title)', letterSpacing: 'var(--tracking-title)' }}
          >
            시뮬레이터
          </h2>
          <div className="flex items-center gap-1">
            {onChangeViewDensity && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onChangeViewDensity(viewDensity === 'simple' ? 'detailed' : 'simple');
                }}
                aria-pressed={viewDensity === 'simple'}
                className="apple-pressable inline-flex items-center rounded-full border-0 px-2.5 font-medium"
                style={{
                  minHeight: 'var(--touch-min)',
                  fontSize: 'var(--text-caption)',
                  background:
                    viewDensity === 'simple' ? 'var(--apple-blue-tint)' : 'var(--apple-bg-secondary)',
                  color:
                    viewDensity === 'simple' ? 'var(--apple-blue-text)' : 'var(--apple-label-primary)',
                  boxShadow: 'var(--shadow-card)',
                }}
              >
                {viewDensity === 'simple' ? '간단히' : '자세히'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setSnapshotSheetOpen(true)}
              className="apple-pressable inline-flex items-center gap-1 rounded-full border-0 px-2.5 font-medium"
              style={{
                minHeight: 'var(--touch-min)',
                fontSize: 'var(--text-caption)',
                background: 'var(--apple-bg-secondary)',
                color: 'var(--apple-label-primary)',
                boxShadow: 'var(--shadow-card)',
              }}
            >
              <Bookmark size={13} aria-hidden="true" />
              <span>비교 {snapshots.length}</span>
            </button>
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
        </div>

        <div role="tablist" aria-label="시뮬레이션 대상" className="apple-segmented grid-cols-3">
          <span
            className="apple-segmented-thumb"
            style={{
              width: 'calc(33.333% - 0.166rem)',
              transform: `translateX(${targetModeIndex * 100}%)`,
            }}
            aria-hidden="true"
          />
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
                onClick={() => {
                  triggerHaptic('light');
                  setTargetMode(item.id);
                }}
                className="relative z-10 rounded-[0.5rem] border-0 bg-transparent px-2 font-semibold"
                style={{
                  minHeight: 'var(--touch-min)',
                  fontSize: 'var(--text-subhead)',
                  color: active ? 'var(--apple-label-primary)' : 'var(--apple-label-secondary)',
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
                  대입 중: {appliedListing.building} {appliedListing.areaM2}㎡ · {formatCompactEok(appliedListing.priceManwon)}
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
              <span>매물 탭에서 매물을 선택해 대입해 주세요.</span>
            )}
          </div>
        )}
      </section>

      {/* 데스크톱 2컬럼 레이아웃 (#17) */}
      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-12 lg:items-start lg:gap-5">
        {/* 좌측(데스크톱에서 sticky 요약 + 스트레스 테스트 + 워터폴) */}
        <div className="flex flex-col gap-4 lg:col-span-5 lg:sticky lg:top-16">
          {/* 2. Single Focal Hero Verdict Card (#15 KPI flash, #41 인라인 매수가 편집, #50 금리 스트레스 테스트, #52 실주거 월비용 토글, #68 공유 복사) */}
          <section className="card p-5" aria-label="진입 판정 요약">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}>
                    {targetContext.label}
                  </span>
                  {targetMode !== 'APPLIED_LISTING' && (
                    <button
                      type="button"
                      onClick={() => setEditingTargetPrice((v) => !v)}
                      className="border-0 bg-transparent p-0 font-semibold"
                      style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-blue-text)' }}
                    >
                      {editingTargetPrice ? '닫기' : '가정가 변경'}
                    </button>
                  )}
                </div>
                <p
                  key={`${targetContext.price}-${effectiveMortgageRate}`}
                  className="numeric kpi-flash m-0 mt-0.5 font-bold"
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

            {/* #41 인라인 매수가 편집기 */}
            {editingTargetPrice && targetMode !== 'APPLIED_LISTING' && (
              <div className="mt-3 flex flex-col gap-2 pt-3" style={{ borderTop: '1px solid var(--apple-separator)' }}>
                <NumericManwonInput
                  label={`${targetContext.label} 매수 가정가`}
                  value={targetContext.price}
                  onChange={(val) =>
                    targetMode === 'FOREON_59' ? onChangeManualForeon59(val) : onChangeManualForeon84(val)
                  }
                  quickSteps={STEPS_LARGE}
                />
                {currentManualPrice > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      targetMode === 'FOREON_59' ? onChangeManualForeon59(0) : onChangeManualForeon84(0)
                    }
                    className="apple-pressable inline-flex items-center justify-center gap-1 rounded-lg border-0 py-1.5 font-semibold"
                    style={{
                      minHeight: 'var(--touch-min)',
                      background: 'var(--apple-bg-tertiary)',
                      color: 'var(--apple-label-primary)',
                      fontSize: 'var(--text-caption)',
                    }}
                  >
                    <RotateCcw size={13} aria-hidden="true" />
                    <span>자동 기준가로 복원</span>
                  </button>
                )}
              </div>
            )}

            {/* #47 15억/25억 대출 절벽 근접 경보 */}
            {cliffWarning && (
              <div
                className="mt-3 flex items-start gap-2 rounded-xl px-3 py-2"
                style={{
                  background: cliffWarning.isOver ? 'var(--apple-red-tint)' : 'var(--apple-orange-tint)',
                  color: cliffWarning.isOver ? 'var(--apple-red-text)' : 'var(--apple-orange-text)',
                  fontSize: 'var(--text-caption)',
                }}
              >
                <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span>{cliffWarning.text}</span>
              </div>
            )}

            {targetContext.price > 0 && (
              <>
                <div
                  className="mt-4 grid grid-cols-3 gap-3 pt-4"
                  style={{ borderTop: '1px solid var(--apple-separator)' }}
                >
                  <div>
                    <span className="block" style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}>
                      과부족
                    </span>
                    <span
                      key={`surplus-${displaySurplusManwon}`}
                      className="numeric kpi-flash mt-0.5 block font-semibold"
                      style={{
                        fontSize: 'var(--text-subhead)',
                        textAlign: 'left',
                        color: displaySurplusManwon >= 0 ? 'var(--apple-green-text)' : 'var(--apple-red-text)',
                      }}
                    >
                      {formatSignedManwon(displaySurplusManwon)}
                    </span>
                  </div>
                  <div>
                    <span className="block" style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}>
                      {includeHousingCost ? '실주거 월비용' : '월 원리금'}
                    </span>
                    <span
                      key={`monthly-${displayMonthlyPayment}`}
                      className="numeric kpi-flash mt-0.5 block font-semibold"
                      style={{ fontSize: 'var(--text-subhead)', textAlign: 'left' }}
                    >
                      {formatManwonShort(displayMonthlyPayment)}
                    </span>
                  </div>
                  <div>
                    <span className="block" style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}>
                      양도세
                    </span>
                    <span className="numeric mt-0.5 block font-semibold" style={{ fontSize: 'var(--text-subhead)', textAlign: 'left' }}>
                      {formatManwonShort(evaluation.deferredTaxReserveManwon)}
                    </span>
                  </div>
                </div>

                {/* #50 금리 스트레스 테스트 슬라이더 + #52 실주거 월비용 토글 */}
                <div className="mt-3 flex flex-col gap-2.5 pt-3" style={{ borderTop: '1px solid var(--apple-separator)' }}>
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between" style={{ fontSize: 'var(--text-caption)' }}>
                      <span className="inline-flex items-center gap-1" style={{ color: 'var(--apple-label-secondary)' }}>
                        <Sliders size={12} aria-hidden="true" />
                        금리 스트레스 테스트
                      </span>
                      <span className="numeric font-semibold" style={{ color: stressRateDelta !== 0 ? 'var(--apple-blue-text)' : 'var(--apple-label-primary)' }}>
                        {effectiveMortgageRate.toFixed(2)}% ({stressRateDelta === 0 ? '기준' : `${stressRateDelta > 0 ? '+' : ''}${stressRateDelta.toFixed(2)}%p`})
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-0.5}
                      max={1.0}
                      step={0.25}
                      value={stressRateDelta}
                      aria-label="금리 스트레스 테스트 변동폭"
                      onChange={(e) => setStressRateDelta(Number(e.target.value))}
                      className="w-full"
                      style={{ accentColor: 'var(--apple-blue-button)', minHeight: 'var(--touch-min)' }}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex items-center gap-1.5" style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}>
                      <input
                        type="checkbox"
                        checked={includeHousingCost}
                        onChange={(e) => setIncludeHousingCost(e.target.checked)}
                        style={{ accentColor: 'var(--apple-blue-button)' }}
                      />
                      관리비({estimatedMaintenanceManwon}만)+종부세({monthlyHoldingTax}만) 포함
                    </label>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={handleSaveSnapshot}
                        className="apple-pressable rounded-full border-0 px-2.5 font-semibold"
                        style={{
                          minHeight: '2rem',
                          fontSize: 'var(--text-caption)',
                          background: 'var(--apple-bg-tertiary)',
                          color: 'var(--apple-label-primary)',
                        }}
                      >
                        스냅샷 저장
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopySimSummary()}
                        aria-label="시뮬레이션 결과 복사"
                        className="apple-pressable inline-flex items-center gap-1 rounded-full border-0 px-2.5 font-semibold"
                        style={{
                          minHeight: 'var(--touch-min)',
                          fontSize: 'var(--text-caption)',
                          background: 'var(--apple-blue-tint)',
                          color: 'var(--apple-blue-text)',
                        }}
                      >
                        <Copy size={12} aria-hidden="true" />
                        복사
                      </button>
                    </div>
                  </div>
                </div>
              </>
            )}
          </section>

          {/* #43 자금 흐름 워터폴 차트 (#3 간단히 보기에서는 숨김) */}
          {targetContext.price > 0 && viewDensity !== 'simple' && (
            <section className="card p-4" aria-label="자금 흐름 워터폴">
              <h3
                className="m-0 mb-2.5 font-semibold"
                style={{ fontSize: 'var(--text-subhead)', color: 'var(--apple-label-secondary)' }}
              >
                자금 흐름 요약
              </h3>
              <div className="flex flex-col gap-2">
                {waterfallSteps.map((step) => {
                  const pct = Math.min(100, Math.max(4, Math.round((Math.abs(step.amount) / maxWaterfallAbs) * 100)));
                  const barColor =
                    step.tone === 'blue'
                      ? 'var(--apple-blue)'
                      : step.tone === 'green'
                        ? 'var(--apple-green-graphic)'
                        : 'var(--apple-red-graphic)';
                  return (
                    <div key={step.label} className="flex flex-col gap-0.5">
                      <div className="flex items-center justify-between" style={{ fontSize: 'var(--text-caption)' }}>
                        <span style={{ color: 'var(--apple-label-secondary)' }}>{step.label}</span>
                        <span
                          className="numeric font-semibold"
                          style={{
                            color:
                              step.label === '최종 과부족'
                                ? step.amount >= 0
                                  ? 'var(--apple-green-text)'
                                  : 'var(--apple-red-text)'
                                : 'var(--apple-label-primary)',
                          }}
                        >
                          {formatCompactEok(step.amount, true)}
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full" style={{ background: 'var(--apple-bg-tertiary)' }}>
                        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: barColor }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>

        {/* 우측(대출 3안, 기준값 편집, 세금 요약, 민감도 매트릭스) */}
        <div className="flex flex-col gap-5 lg:col-span-7">
          {/* 3. Loan 3-Option Comparison (#44 탭 확장 + 전략 핀 고정) */}
          <section className="flex flex-col gap-1.5" aria-label="대출 3안 비교">
            <div className="flex items-center justify-between gap-2 px-1">
              <h3
                className="m-0 inline-flex items-center gap-1 font-semibold"
                style={{ fontSize: 'var(--text-subhead)', color: 'var(--apple-label-secondary)' }}
              >
                대출 전략 {pinnedStrategy ? '(고정 적용 중)' : ''}
                <TermTooltip termKey="STRESS_DSR" />
                <TermTooltip termKey="HIGH_RISK_MORTGAGE" />
              </h3>
              <span
                className="numeric inline-flex items-center gap-0.5"
                style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}
              >
                시가 상한 {formatCompactEok(loanComparison.assessedPriceCapManwon)}
                <TermTooltip termKey="PRICE_CAP" />
              </span>
            </div>

            <ul className="card m-0 flex list-none flex-col overflow-hidden p-0">
              {sortedStrategies.map((st, idx) => {
                const isRecommended = idx === 0 && st.totalLoanCapacityManwon > 0;
                const isPinned = pinnedStrategy === st.strategy;
                const isExpanded = expandedStrategy === st.strategy;
                const diffFromRunnerUp = st.totalLoanCapacityManwon - runnerUpCapacity;
                const creditSum = st.usableHusbandCreditManwon + st.usableWifeCreditManwon;
                const warnings: string[] = [];
                if (st.highRiskWeightTriggered) warnings.push('고위험');
                if (st.creditOver100mWarning) warnings.push('신용 1억 초과');

                return (
                  <li
                    key={st.strategy}
                    style={{
                      borderTop: idx === 0 ? 'none' : '1px solid var(--apple-separator)',
                      background: isPinned ? 'var(--apple-blue-tint)' : undefined,
                    }}
                  >
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() => setExpandedStrategy(isExpanded ? null : st.strategy)}
                      className="apple-pressable flex w-full items-center justify-between gap-3 border-0 bg-transparent px-4 py-3.5 text-left"
                      style={{ color: 'var(--apple-label-primary)' }}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate font-semibold" style={{ fontSize: 'var(--text-subhead)' }}>
                            {st.label}
                          </span>
                          {isRecommended && (
                            <span className="shrink-0 font-semibold" style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-blue-text)' }}>
                              추천
                            </span>
                          )}
                          {isPinned && (
                            <span className="apple-pill-blue shrink-0 rounded-full px-1.5 py-0.5 font-semibold" style={{ fontSize: '0.6875rem' }}>
                              선택됨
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
                          주담대 {st.maxMortgageManwon.toLocaleString()}만 · 신용 {creditSum.toLocaleString()}만 · DSR{' '}
                          {st.mortgageBorrowerDsrPct}%
                          {warnings.length > 0 ? ` · ${warnings.join(' · ')}` : ''}
                        </p>
                      </div>

                      <div className="shrink-0 text-right">
                        <span className="numeric block font-semibold" style={{ fontSize: 'var(--text-body)' }}>
                          {formatCompactEok(st.totalLoanCapacityManwon)}
                        </span>
                        <span
                          className="numeric block"
                          style={{
                            fontSize: 'var(--text-caption)',
                            color:
                              isRecommended && diffFromRunnerUp > 0
                                ? 'var(--apple-blue-text)'
                                : 'var(--apple-label-tertiary)',
                          }}
                        >
                          {isRecommended && diffFromRunnerUp > 0
                            ? `+${diffFromRunnerUp.toLocaleString()}만`
                            : `월 ${st.actualMonthlyTotalManwon.toLocaleString()}만`}
                        </span>
                      </div>
                    </button>

                    {isExpanded && (
                      <div
                        className="flex flex-col gap-2 px-4 pb-3.5 pt-2.5"
                        style={{
                          borderTop: '1px solid var(--apple-separator)',
                          background: 'var(--apple-bg-elevated-secondary)',
                          fontSize: 'var(--text-caption)',
                        }}
                      >
                        <div className="grid grid-cols-2 gap-2">
                          <span>주담대 한도: {formatKoreanManwon(st.maxMortgageManwon)}</span>
                          <span>실제 월 원리금: {formatManwonShort(st.actualMonthlyTotalManwon)}</span>
                          <span>양두희 신용: {formatManwonShort(st.usableHusbandCreditManwon)}</span>
                          <span>최수인 신용: {formatManwonShort(st.usableWifeCreditManwon)}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            triggerHaptic('light');
                            setPinnedStrategy(isPinned ? null : st.strategy);
                          }}
                          className="apple-btn-secondary apple-pressable w-full"
                          style={{ fontSize: 'var(--text-caption)' }}
                        >
                          {isPinned ? '자동 추천 전략으로 복원' : '이 대출 전략으로 과부족 미리보기'}
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>

          {/* 4. Inputs — #49 다중 확장 가능한 아코디언 + 필수 미입력 강조 + #13 AppleSelectMenu + #46 공동명의 프리셋 */}
          <section className="flex flex-col gap-1.5" aria-label="기준값 입력">
            <div className="flex items-baseline justify-between px-1">
              <h3 className="m-0 font-semibold" style={{ fontSize: 'var(--text-subhead)', color: 'var(--apple-label-secondary)' }}>
                기준값 편집
              </h3>
              <span
                className="numeric"
                style={{
                  fontSize: 'var(--text-caption)',
                  color:
                    draftProfile.godeokBaselineSellManwon > 0 && totalIncome > 0
                      ? 'var(--apple-green-text)'
                      : 'var(--apple-orange-text)',
                }}
              >
                {(draftProfile.godeokBaselineSellManwon > 0 ? 1 : 0) + (totalIncome > 0 ? 1 : 0) + 1} / 3 입력
              </span>
            </div>

            <div className="card overflow-hidden">
              {/* Group 1: 자산·매도 */}
              <button
                type="button"
                onClick={() => toggleGroup('asset')}
                aria-expanded={openGroups.has('asset')}
                className="apple-pressable flex w-full items-center justify-between gap-2 border-0 bg-transparent px-4 py-3.5 text-left"
                style={{ color: 'var(--apple-label-primary)' }}
              >
                <span className="flex items-center gap-1.5 font-medium" style={{ fontSize: 'var(--text-body)' }}>
                  자산 · 매도
                  {draftProfile.godeokBaselineSellManwon <= 0 && (
                    <span className="apple-pill-orange rounded-full px-1.5 py-0.5 font-semibold" style={{ fontSize: '0.6875rem' }}>
                      필수
                    </span>
                  )}
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="numeric" style={{ fontSize: 'var(--text-subhead)', color: 'var(--apple-label-secondary)' }}>
                    {draftProfile.godeokBaselineSellManwon > 0
                      ? `${formatCompactEok(draftProfile.godeokBaselineSellManwon)} · ${draftProfile.plannedSellYear}`
                      : '미입력'}
                  </span>
                  {openGroups.has('asset') ? (
                    <ChevronUp size={16} strokeWidth={1.75} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
                  ) : (
                    <ChevronDown size={16} strokeWidth={1.75} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
                  )}
                </span>
              </button>

              {openGroups.has('asset') && (
                <div className="flex flex-col gap-4 px-4 pb-5 pt-4" style={{ borderTop: '1px solid var(--apple-separator)' }}>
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
                        placeholder="0"
                        disabled={isOfflineReadOnly}
                        value={draftProfile.houseHoldYears === 0 ? '' : draftProfile.houseHoldYears}
                        onChange={(e) =>
                          onChangeProfile({
                            houseHoldYears: e.target.value === '' ? 0 : Math.max(0, Math.min(40, Number(e.target.value) || 0)),
                          })
                        }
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
                        placeholder="0"
                        disabled={isOfflineReadOnly}
                        value={draftProfile.houseResideYears === 0 ? '' : draftProfile.houseResideYears}
                        onChange={(e) =>
                          onChangeProfile({
                            houseResideYears: e.target.value === '' ? 0 : Math.max(0, Math.min(40, Number(e.target.value) || 0)),
                          })
                        }
                        className="apple-input w-full px-2 text-right font-semibold"
                      />
                    </label>
                    <div className="flex flex-col gap-1">
                      <span style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}>매도연도</span>
                      <AppleSelectMenu
                        ariaLabel="매도연도"
                        disabled={isOfflineReadOnly}
                        value={String(draftProfile.plannedSellYear) as '2027' | '2028' | '2029'}
                        options={SELL_YEAR_OPTIONS}
                        onChange={(v) => onChangeProfile({ plannedSellYear: Number(v) as 2027 | 2028 | 2029 })}
                      />
                    </div>
                  </div>

                  {/* #46 공동명의 지분 프리셋 + 50:50 대비 절세 힌트 */}
                  <div className="flex flex-col gap-2 pt-2" style={{ borderTop: '1px solid var(--apple-separator)' }}>
                    <div className="flex items-center justify-between" style={{ fontSize: 'var(--text-subhead)' }}>
                      <span className="font-medium">공동명의 지분</span>
                      <span className="numeric font-semibold" style={{ color: 'var(--apple-blue-text)' }}>
                        {ratioAPct}:{100 - ratioAPct}
                      </span>
                    </div>
                    <div className="grid grid-cols-4 gap-1.5">
                      {(
                        [
                          { label: '50:50', ratio: [0.5, 0.5] as [number, number] },
                          { label: '60:40', ratio: [0.6, 0.4] as [number, number] },
                          { label: '70:30', ratio: [0.7, 0.3] as [number, number] },
                          { label: '100:0', ratio: [1, 0] as [number, number] },
                        ] as const
                      ).map((preset) => {
                        const active = ratioAPct === Math.round(preset.ratio[0] * 100);
                        return (
                          <button
                            key={preset.label}
                            type="button"
                            disabled={isOfflineReadOnly}
                            onClick={() => onChangeProfile({ jointOwnershipRatio: [preset.ratio[0], preset.ratio[1]] })}
                            className="apple-pressable rounded-lg border-0 font-semibold"
                            style={{
                              minHeight: 'var(--touch-min)',
                              fontSize: 'var(--text-caption)',
                              background: active ? 'var(--apple-blue-button)' : 'var(--apple-bg-tertiary)',
                              color: active ? 'var(--apple-on-accent)' : 'var(--apple-label-primary)',
                            }}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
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
                    {cgtDeltaVs5050 !== 0 && (
                      <p
                        className="m-0"
                        style={{
                          fontSize: 'var(--text-caption)',
                          color: cgtDeltaVs5050 > 0 ? 'var(--apple-orange-text)' : 'var(--apple-green-text)',
                        }}
                      >
                        50:50 대비 양도세 {formatSignedManwon(cgtDeltaVs5050)} 차이
                      </p>
                    )}
                  </div>

                  <NumericManwonInput
                    label="가용 자금"
                    value={draftProfile.cashManwon}
                    onChange={(v) => onChangeProfile({ cashManwon: v })}
                    quickSteps={STEPS_LARGE}
                    disabled={isOfflineReadOnly}
                  />
                </div>
              )}

              {/* Group 2: 소득·신용 */}
              <button
                type="button"
                onClick={() => toggleGroup('income')}
                aria-expanded={openGroups.has('income')}
                className="apple-pressable flex w-full items-center justify-between gap-2 border-0 bg-transparent px-4 py-3.5 text-left"
                style={{
                  borderTop: '1px solid var(--apple-separator)',
                  color: 'var(--apple-label-primary)',
                }}
              >
                <span className="flex items-center gap-1.5 font-medium" style={{ fontSize: 'var(--text-body)' }}>
                  소득 · 신용
                  {totalIncome <= 0 && (
                    <span className="apple-pill-orange rounded-full px-1.5 py-0.5 font-semibold" style={{ fontSize: '0.6875rem' }}>
                      필수
                    </span>
                  )}
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="numeric" style={{ fontSize: 'var(--text-subhead)', color: 'var(--apple-label-secondary)' }}>
                    {totalIncome > 0 ? `합산 ${formatManwonShort(totalIncome)}` : '미입력'}
                  </span>
                  {openGroups.has('income') ? (
                    <ChevronUp size={16} strokeWidth={1.75} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
                  ) : (
                    <ChevronDown size={16} strokeWidth={1.75} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
                  )}
                </span>
              </button>

              {openGroups.has('income') && (
                <div className="flex flex-col gap-4 px-4 pb-5 pt-4" style={{ borderTop: '1px solid var(--apple-separator)' }}>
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
                </div>
              )}

              {/* Group 3: 금리·비용 */}
              <button
                type="button"
                onClick={() => toggleGroup('rate')}
                aria-expanded={openGroups.has('rate')}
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
                  <span className="numeric" style={{ fontSize: 'var(--text-subhead)', color: 'var(--apple-label-secondary)' }}>
                    {draftLoanConfig.mortgageRatePct}% · {getInterestTypeLabel(draftLoanConfig.interestType).replace('5년 ', '')}
                  </span>
                  {openGroups.has('rate') ? (
                    <ChevronUp size={16} strokeWidth={1.75} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
                  ) : (
                    <ChevronDown size={16} strokeWidth={1.75} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
                  )}
                </span>
              </button>

              {openGroups.has('rate') && (
                <div className="flex flex-col gap-4 px-4 pb-5 pt-4" style={{ borderTop: '1px solid var(--apple-separator)' }}>
                  <div className="grid grid-cols-2 gap-2.5">
                    <label className="flex flex-col gap-1">
                      <span style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}>주담대 금리(%)</span>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.1"
                        min={0}
                        max={15}
                        placeholder="0"
                        disabled={isOfflineReadOnly}
                        value={draftLoanConfig.mortgageRatePct === 0 ? '' : draftLoanConfig.mortgageRatePct}
                        onChange={(e) =>
                          onChangeLoanConfig({
                            mortgageRatePct: e.target.value === '' ? 0 : Math.max(0, Math.min(15, Number(e.target.value) || 0)),
                          })
                        }
                        className="apple-input w-full px-3 text-right font-semibold"
                      />
                    </label>
                    <div className="flex flex-col gap-1">
                      <span style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}>주담대 유형</span>
                      <AppleSelectMenu
                        ariaLabel="주담대 유형"
                        disabled={isOfflineReadOnly}
                        value={draftLoanConfig.interestType}
                        options={INTEREST_TYPE_OPTIONS}
                        onChange={(v) => onChangeLoanConfig({ interestType: v as InterestType })}
                      />
                    </div>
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
                        placeholder="0"
                        disabled={isOfflineReadOnly}
                        value={draftLoanConfig.creditRatePct === 0 ? '' : draftLoanConfig.creditRatePct}
                        onChange={(e) =>
                          onChangeLoanConfig({
                            creditRatePct: e.target.value === '' ? 0 : Math.max(0, Math.min(20, Number(e.target.value) || 0)),
                          })
                        }
                        className="apple-input w-full px-3 text-right font-semibold"
                      />
                    </label>
                    <div className="flex flex-col gap-1">
                      <span style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}>신용 상환</span>
                      <AppleSelectMenu
                        ariaLabel="신용 상환 방식"
                        disabled={isOfflineReadOnly}
                        value={draftLoanConfig.creditType}
                        options={CREDIT_TYPE_OPTIONS}
                        onChange={(v) => onChangeLoanConfig({ creditType: v as CreditRepaymentType })}
                      />
                    </div>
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

          {/* 5. Tax Summary (#51 연도별 양도세 원탭 전환) */}
          <section className="flex flex-col gap-1.5" aria-label="세금 요약">
            <h3
              className="m-0 inline-flex items-center gap-1 px-1 font-semibold"
              style={{ fontSize: 'var(--text-subhead)', color: 'var(--apple-label-secondary)' }}
            >
              세금 요약
              <TermTooltip termKey="LTHD" />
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

              {/* 양도세 (#51 클릭하여 매도연도 전환) */}
              <button
                type="button"
                onClick={() => setOpenTaxKey((k) => (k === 'cgt' ? null : 'cgt'))}
                aria-expanded={openTaxKey === 'cgt'}
                className="apple-pressable flex w-full items-center justify-between gap-3 border-0 bg-transparent px-4 py-3.5 text-left"
                style={{ borderTop: '1px solid var(--apple-separator)', color: 'var(--apple-label-primary)' }}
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
                <div className="flex flex-col gap-1 px-4 pb-3.5 pt-2.5" style={{ borderTop: '1px solid var(--apple-separator)' }}>
                  {cgtByYear.map((row) => {
                    const selected = row.sellYear === draftProfile.plannedSellYear;
                    return (
                      <button
                        key={row.sellYear}
                        type="button"
                        disabled={isOfflineReadOnly}
                        onClick={() => {
                          triggerHaptic('light');
                          onChangeProfile({ plannedSellYear: row.sellYear });
                        }}
                        className="apple-pressable flex w-full items-center justify-between rounded-lg border-0 px-2.5 py-2 text-left"
                        style={{
                          minHeight: '2.5rem',
                          fontSize: 'var(--text-caption)',
                          background: selected ? 'var(--apple-blue-tint)' : 'transparent',
                          color: selected ? 'var(--apple-blue-text)' : 'var(--apple-label-secondary)',
                          fontWeight: selected ? 600 : 400,
                        }}
                      >
                        <span>
                          {row.sellYear}년 매도 · 공제 {row.deductionRatePct}% {selected ? '(적용 중)' : '· 탭해 전환'}
                        </span>
                        <span className="numeric">{row.totalTaxManwon.toLocaleString()}만</span>
                      </button>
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
                style={{ borderTop: '1px solid var(--apple-separator)', color: 'var(--apple-label-primary)' }}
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
            </div>
          </section>

          {/* 6. Advanced Disclosures — #45 히트맵 민감도 매트릭스 (셀 탭 즉시 적용 + 간격 선택) & 수식 */}
          <div className="card overflow-hidden">
            <button
              type="button"
              onClick={() => setOpenMatrix((v) => !v)}
              aria-expanded={openMatrix}
              className="apple-pressable flex w-full items-center justify-between border-0 bg-transparent px-4 py-3.5 text-left"
              style={{ color: 'var(--apple-label-primary)' }}
            >
              <span className="font-medium" style={{ fontSize: 'var(--text-subhead)' }}>
                민감도 매트릭스 (셀 탭 시 즉시 대입)
              </span>
              {openMatrix ? (
                <ChevronUp size={16} strokeWidth={1.75} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
              ) : (
                <ChevronDown size={16} strokeWidth={1.75} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
              )}
            </button>

            {openMatrix && (
              <div className="px-4 pb-4 pt-3" style={{ borderTop: '1px solid var(--apple-separator)' }}>
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div
                    role="tablist"
                    aria-label="민감도 금리 변동"
                    className="grid flex-1 grid-cols-3 gap-1 rounded-[0.625rem] p-[3px]"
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
                          {delta === 0 ? '기준 금리' : delta > 0 ? '+0.5%p' : '\u22120.5%p'}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex gap-1">
                    {([3000, 5000, 10000] as const).map((step) => (
                      <button
                        key={step}
                        type="button"
                        onClick={() => setMatrixStepManwon(step)}
                        className="apple-pressable rounded-lg border-0 px-2 font-semibold"
                        style={{
                          minHeight: '2rem',
                          fontSize: '0.6875rem',
                          background: matrixStepManwon === step ? 'var(--apple-blue-tint)' : 'var(--apple-bg-tertiary)',
                          color: matrixStepManwon === step ? 'var(--apple-blue-text)' : 'var(--apple-label-secondary)',
                        }}
                      >
                        ±{step === 10000 ? '1억' : `${step / 1000}천`}
                      </button>
                    ))}
                  </div>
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
                          {cells.map((cell, cIdx) => {
                            const bg =
                              cell.verdict === 'PASS'
                                ? 'var(--apple-green-tint)'
                                : cell.verdict === 'CONDITIONAL'
                                  ? 'var(--apple-orange-tint)'
                                  : 'var(--apple-red-tint)';
                            const fg =
                              cell.verdict === 'PASS'
                                ? 'var(--apple-green-text)'
                                : cell.verdict === 'CONDITIONAL'
                                  ? 'var(--apple-orange-text)'
                                  : 'var(--apple-red-text)';
                            return (
                              <td key={cIdx} className="p-1">
                                <button
                                  type="button"
                                  disabled={isOfflineReadOnly}
                                  onClick={() => {
                                    triggerHaptic('light');
                                    onChangeProfile({ godeokBaselineSellManwon: cell.sell });
                                    if (targetMode === 'FOREON_59') onChangeManualForeon59(cell.buy);
                                    else if (targetMode === 'FOREON_84') onChangeManualForeon84(cell.buy);
                                    onNotifyToast?.(
                                      `매도 ${formatCompactEok(cell.sell)} / 매수 ${formatCompactEok(cell.buy)} 적용됨`,
                                      'info'
                                    );
                                  }}
                                  className="apple-pressable flex w-full flex-col items-end rounded-lg border-0 px-2 py-1.5 leading-tight"
                                  style={{ background: bg, color: fg, minHeight: '2.75rem' }}
                                >
                                  <span className="numeric font-bold" style={{ fontSize: 'var(--text-caption)' }}>
                                    {formatCompactEok(cell.surplus, true)}
                                  </span>
                                  <span className="numeric" style={{ fontSize: '0.6875rem', opacity: 0.85 }}>
                                    월 {Math.round(cell.monthlyPayment).toLocaleString()}만
                                  </span>
                                </button>
                              </td>
                            );
                          })}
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
              style={{ borderTop: '1px solid var(--apple-separator)', color: 'var(--apple-label-primary)' }}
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
                <ul className="m-0 flex list-none flex-col gap-2 pt-3" style={{ borderTop: '1px solid var(--apple-separator)' }}>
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
        </div>
      </div>

      {/* #42 Dirty Sticky Save / Discard Bar + 변경 항목 Diff 미리보기 */}
      {isDirty && !isOfflineReadOnly && (
        <div
          className="fixed left-0 right-0 z-20 px-4 py-2.5"
          style={{
            bottom: 'calc(3.8125rem + env(safe-area-inset-bottom))',
            background: 'var(--apple-bg-elevated)',
            borderTop: '1px solid var(--apple-separator)',
            boxShadow: '0 -4px 16px rgba(0, 0, 0, 0.08)',
          }}
        >
          <div className="mx-auto flex w-full max-w-[680px] lg:max-w-[1040px] flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowDiffSummary((v) => !v)}
                className="flex items-center gap-1 border-0 bg-transparent p-0 font-medium"
                style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-orange-text)' }}
              >
                <span>변경 {diffItems.length}건 미저장</span>
                {showDiffSummary ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
              </button>
              <span style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}>
                Ctrl/Cmd+S로 바로 저장
              </span>
            </div>
            {showDiffSummary && (
              <ul className="m-0 flex list-none flex-col gap-0.5 rounded-lg p-2" style={{ background: 'var(--apple-bg-grouped)', fontSize: 'var(--text-caption)' }}>
                {diffItems.map((d, i) => (
                  <li key={i}>• {d}</li>
                ))}
              </ul>
            )}
            <div className="grid grid-cols-2 gap-3">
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
                {isSaving ? '저장 중...' : '공유 기준값 저장'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* #48 시나리오 스냅샷 비교 시트 */}
      <SheetDialog
        open={snapshotSheetOpen}
        title="저장된 시나리오 비교"
        onClose={() => setSnapshotSheetOpen(false)}
      >
        <div className="flex flex-col gap-3">
          {snapshots.length === 0 ? (
            <div className="card p-5 text-center">
              <p className="m-0 font-medium" style={{ fontSize: 'var(--text-subhead)' }}>
                저장된 시나리오가 없습니다.
              </p>
              <p className="m-0 mt-1" style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}>
                히어로 카드의 &apos;스냅샷 저장&apos;으로 기준·보수·낙관 시나리오를 최대 3개까지 비교할 수 있습니다.
              </p>
            </div>
          ) : (
            <div className="card overflow-hidden">
              {snapshots.map((snap, idx) => (
                <div
                  key={snap.id}
                  className="flex items-center justify-between gap-2 px-4 py-3"
                  style={{ borderTop: idx === 0 ? 'none' : '1px solid var(--apple-separator)' }}
                >
                  <div className="min-w-0">
                    <p className="m-0 truncate font-semibold" style={{ fontSize: 'var(--text-subhead)' }}>
                      {snap.name} · {getVerdictMeta(snap.verdict).label}
                    </p>
                    <p className="numeric m-0 mt-0.5" style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)', textAlign: 'left' }}>
                      매도 {formatCompactEok(snap.sellManwon)} / 매수 {formatCompactEok(snap.buyManwon)} / {snap.mortgageRatePct}%
                    </p>
                    <p className="numeric m-0" style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)', textAlign: 'left' }}>
                      과부족 {formatSignedManwon(snap.surplusManwon)} · 월 {formatManwonShort(snap.monthlyPaymentManwon)} ({snap.savedAt})
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="스냅샷 삭제"
                    onClick={() => {
                      const next = snapshots.filter((s) => s.id !== snap.id);
                      setSnapshots(next);
                      localStorage.setItem(SNAPSHOT_STORAGE_KEY, JSON.stringify(next));
                    }}
                    className="apple-pressable flex h-11 w-11 shrink-0 items-center justify-center border-0 bg-transparent"
                    style={{ color: 'var(--apple-red-text)' }}
                  >
                    <Trash2 size={15} aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </SheetDialog>

      {/* HTTP 409 REVISION_CONFLICT Sheet */}
      <SheetDialog open={Boolean(revisionConflict)} title="동시 수정 충돌" onClose={onDismissConflict}>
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
