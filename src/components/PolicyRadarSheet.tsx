import React, { useMemo, useState } from 'react';
import {
  Building2,
  CalendarClock,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Landmark,
  MapPin,
  Receipt,
  RotateCcw,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import {
  calcMortgageLimitByAssessedPrice,
  evaluateUpgradeAffordability,
  RULE_SOURCE_MATRIX,
} from '../engine/taxAndLoanEngine';
import type {
  AssetProfile,
  CurrentUserInfo,
  DeltaBriefingSummary,
  ListingItem,
  LoanSimulationConfig,
  PolicyAlert,
  PolicyDomain,
  PolicyImpact,
  RuleConfig,
} from '../types/domain';
import { resolveBaselinePrices } from '../utils/baselinePrices';
import {
  copyTextToClipboard,
  formatCompactEok,
  formatKstShort,
  formatSignedManwon,
  sanitizeExternalUrl,
} from '../utils/format';
import { triggerHaptic } from '../utils/haptics';
import { AppleSelectMenu } from './shared/AppleSelectMenu';
import { SheetDialog } from './shared/SheetDialog';
import { TermTooltip } from './shared/TermTooltip';

interface PolicyRadarSheetProps {
  open: boolean;
  onClose: () => void;
  currentUser: CurrentUserInfo;
  ruleConfig: RuleConfig;
  ruleHistory: RuleConfig[];
  policyAlerts: PolicyAlert[];
  assetProfile?: AssetProfile;
  loanConfig?: LoanSimulationConfig;
  listings?: ListingItem[];
  deltaBriefing?: DeltaBriefingSummary;
  manualForeon59Manwon?: number;
  manualForeon84Manwon?: number;
  isOfflineReadOnly: boolean;
  onAckAlert: (alertId: string) => Promise<void>;
  onAckAllAlerts: () => Promise<void>;
  onApplyRuleConfig: (payload: {
    alertId?: string;
    nextVersion: string;
    patch: Partial<RuleConfig>;
  }) => Promise<void>;
}

type PolicyViewTab = 'summary' | 'roadmap' | 'alerts' | 'rules';
type RoadmapStatus = 'ACTIVE' | 'UPCOMING' | 'CONDITIONAL';

interface RoadmapMilestone {
  id: string;
  dateKey: string; // YYYY-MM-DD for sorting
  dateLabel: string;
  title: string;
  domain: PolicyDomain;
  agencyLabel: string;
  status: RoadmapStatus;
  impact: PolicyImpact;
  summary: string;
  householdNote?: string;
  sourceUrl?: string | null;
  alert?: PolicyAlert;
}

const AGENCY_LABEL: Record<PolicyAlert['agency'], string> = {
  FSC: '금융위',
  MOEF: '재정경제부',
  MOLIT: '국토부',
  SEOUL_GANGDONG: '강동구청',
  KFB: '은행연합회',
};

const DOMAIN_LABEL: Record<PolicyDomain, string> = {
  LOAN_DSR: '대출·DSR',
  CGT_ACQ_TAX: '양도·취득세',
  HOLDING_TAX: '보유·종부세',
  LAND_PERMIT: '토지거래허가',
  STOCK_TAX: '해외주식 세금',
};

const IMPACT_META: Record<PolicyImpact, { label: string; colorVar: string }> = {
  HIGH: { label: '영향 높음', colorVar: 'var(--apple-red-text)' },
  MEDIUM: { label: '영향 보통', colorVar: 'var(--apple-orange-text)' },
  LOW: { label: '영향 낮음', colorVar: 'var(--apple-label-tertiary)' },
};

const STATUS_META: Record<
  RoadmapStatus,
  { label: string; colorVar: string; tintVar: string; dotVar: string }
> = {
  ACTIVE: {
    label: '시행 중',
    colorVar: 'var(--apple-green-text)',
    tintVar: 'var(--apple-green-tint)',
    dotVar: 'var(--apple-green-graphic)',
  },
  UPCOMING: {
    label: '시행 예정',
    colorVar: 'var(--apple-orange-text)',
    tintVar: 'var(--apple-orange-tint)',
    dotVar: 'var(--apple-orange-graphic)',
  },
  CONDITIONAL: {
    label: '조건부·주의',
    colorVar: 'var(--apple-blue-text)',
    tintVar: 'var(--apple-blue-tint)',
    dotVar: 'var(--apple-blue)',
  },
};

const RULE_FIELD_LABELS: Partial<Record<keyof RuleConfig, string>> = {
  effectiveDate: '시행 기준일',
  highValueHouseThresholdManwon: '고가주택 기준 (만원)',
  stressBaseRatePct: '스트레스 금리 (%p)',
  dsrBankLimitPct: '은행권 DSR 한도 (%)',
  highRiskWeightLoanThresholdManwon: '고위험 주담대 기준 (만원)',
  highRiskWeightDsrThresholdPct: '고위험 DSR 기준 (%)',
  creditLoanPurchaseRestrictionManwon: '신용대출 매수제한 (만원)',
  tempTwoHouseDisposalYearsRegulated: '일시적 2주택 처분기한 (년)',
  comprehensiveTaxFairMarketRatioPct: '종부세 공정시장비율 (%)',
  comprehensiveTaxSingleResideDeductionManwon: '1주택 실거주 공제 (만원)',
  comprehensiveTaxSingleNonResideDeductionManwon: '1주택 비거주 공제 (만원)',
  comprehensiveTaxJointPerPersonDeductionManwon: '공동명의 인별 공제 (만원)',
  comprehensiveTaxCreditCapManwon: '종부세 세액공제 한도 (만원)',
  lthdCapPerHousehold: '장특공 세대별 한도 적용',
  enableLongResideBasicDeductionSpecial: '양도 기본공제 특례',
  defaultRegistrationFeeRatePct: '기본 등기비율 (%)',
  includeBrokerageVat: '중개보수 부가세 포함',
};

function formatRuleValue(value: unknown): string {
  if (typeof value === 'boolean') return value ? '적용' : '미적용';
  if (typeof value === 'number') return value.toLocaleString();
  if (typeof value === 'string') return value;
  return '—';
}

function buildNextRuleVersion(currentVersion: string): string {
  const match = /^(.*-V)(\d+)$/i.exec(currentVersion);
  if (match) {
    return `${match[1]}${Number(match[2]) + 1}`;
  }
  const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  return `${currentVersion}-${today}`;
}

function computeDdayLabel(dateKey: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return null;
  const target = new Date(`${dateKey}T00:00:00+09:00`).getTime();
  if (!Number.isFinite(target)) return null;
  const today = new Date();
  const todayStart = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate()
  ).getTime();
  const diffDays = Math.round((target - todayStart) / 86_400_000);
  if (diffDays === 0) return 'D-Day';
  if (diffDays > 0) return `D-${diffDays}`;
  return null;
}

function buildStatutoryRoadmap(ruleConfig: RuleConfig): RoadmapMilestone[] {
  const todayIso = new Date().toISOString().slice(0, 10);
  const statusByDate = (dateKey: string, conditional = false): RoadmapStatus => {
    if (conditional) return 'CONDITIONAL';
    return dateKey > todayIso ? 'UPCOMING' : 'ACTIVE';
  };

  return [
    {
      id: 'stat-assessed-cap',
      dateKey: '2025-06-27',
      dateLabel: '2025.06.27',
      title: '수도권·규제지역 시가별 주담대 한도 차등화',
      domain: 'LOAN_DSR',
      agencyLabel: '금융위',
      status: statusByDate('2025-06-27'),
      impact: 'HIGH',
      summary: '시가 15억 이하 6억 · 15~25억 4억 · 25억 초과 2억 원으로 주담대 절대 한도 제한.',
      householdNote: '포레온 84㎡가 25억 원 초과 구간 진입 시 주담대 한도가 4억 → 2억으로 급감.',
      sourceUrl: 'https://www.fsc.go.kr/no010101',
    },
    {
      id: 'stat-land-permit',
      dateKey: '2025-10-15',
      dateLabel: '2025.10.15',
      title: '강동구 토지거래허가구역 실거주 2년 의무',
      domain: 'LAND_PERMIT',
      agencyLabel: '국토부·강동구청',
      status: statusByDate('2025-10-15'),
      impact: 'HIGH',
      summary: '포레온·고덕 거래 시 구청 허가 필수, 취득 후 2년 실거주 의무 및 세입자 승계 불가.',
      householdNote: '임차인 퇴거 합의 완료(VACANT/MOVE_OUT_AGREED) 매물만 진입 가능.',
      sourceUrl: 'https://www.law.go.kr/법령/부동산거래신고등에관한법률',
    },
    {
      id: 'stat-temp-two-house',
      dateKey: '2026-10-01',
      dateLabel: '2026.10.01',
      title: `조정지역 일시적 2주택 처분기한 ${ruleConfig.tempTwoHouseDisposalYearsRegulated}년 확정`,
      domain: 'CGT_ACQ_TAX',
      agencyLabel: '재정경제부',
      status: statusByDate('2026-10-01'),
      impact: 'HIGH',
      summary: `소득세법 시행령 제155조 개정으로 세법 처분기한 ${ruleConfig.tempTwoHouseDisposalYearsRegulated}년 적용 (2026.8.4 이후 취득분).`,
      householdNote: '은행 주담대 처분조건부 약정(6개월)이 세법보다 훨씬 짧으므로 잔금 일정 연동 필수.',
      sourceUrl: 'https://www.law.go.kr/법령/소득세법시행령',
    },
    {
      id: 'stat-stress-dsr-2027h1',
      dateKey: '2027-01-01',
      dateLabel: '2027.01.01',
      title: `스트레스 DSR 3단계 수도권 하한 ${ruleConfig.stressBaseRatePct.toFixed(1)}%p 확정`,
      domain: 'LOAN_DSR',
      agencyLabel: '금융위',
      status: statusByDate('2027-01-01'),
      impact: 'HIGH',
      summary: `2027 상반기(1.1~6.30) 수도권 하한 ${ruleConfig.stressBaseRatePct.toFixed(1)}%p 고시 (주기형 40% · 혼합형 80% · 변동형 100%).`,
      householdNote: '5년 주기형 선택 시 가산금리 40%만 반영되어 한도 극대화에 유리.',
      sourceUrl: 'https://www.fsc.go.kr/no010101',
    },
    {
      id: 'stat-high-risk-weight',
      dateKey: '2027-01-01',
      dateLabel: '2027 Q1',
      title: `고위험 주담대 위험가중치 3배 (${(ruleConfig.highRiskWeightLoanThresholdManwon / 10000).toFixed(0)}억 초과 & DSR ${ruleConfig.highRiskWeightDsrThresholdPct}% 초과)`,
      domain: 'LOAN_DSR',
      agencyLabel: '금융위',
      status: statusByDate('2027-01-01'),
      impact: 'MEDIUM',
      summary: '고위험 구간 진입 시 은행 가산금리 상승 또는 한도 축소 가능.',
      householdNote: '부부 합산 소득 전략으로 DSR 35% 이하 유지 권장.',
      sourceUrl: 'https://www.fsc.go.kr/no010101',
    },
    {
      id: 'stat-holding-tax-2027',
      dateKey: '2027-01-01',
      dateLabel: '2027.01.01',
      title: `종부세 공정시장비율 ${ruleConfig.comprehensiveTaxFairMarketRatioPct}% · 실거주 공제 ${(ruleConfig.comprehensiveTaxSingleResideDeductionManwon / 10000).toFixed(0)}억`,
      domain: 'HOLDING_TAX',
      agencyLabel: '재정경제부',
      status: statusByDate('2027-01-01'),
      impact: 'MEDIUM',
      summary: `1주택 실거주 ${(ruleConfig.comprehensiveTaxSingleResideDeductionManwon / 10000).toFixed(0)}억, 공동명의 실거주 인별 ${(ruleConfig.comprehensiveTaxJointPerPersonDeductionManwon / 10000).toFixed(0)}억(합산 18억), 세액공제 한도 ${ruleConfig.comprehensiveTaxCreditCapManwon.toLocaleString()}만 원.`,
      householdNote: '공동명의 50:50 선택 시 인별 9억(총 18억) 공제로 보유세 부담 경감.',
      sourceUrl: 'https://www.law.go.kr/법령/종합부동산세법',
    },
    {
      id: 'stat-cgt-basic-special',
      dateKey: '2027-01-01',
      dateLabel: '2027.01.01',
      title: '10년 이상 거주 1주택 양도 기본공제 2,500만 특례',
      domain: 'CGT_ACQ_TAX',
      agencyLabel: '재정경제부',
      status: statusByDate('2027-01-01', !ruleConfig.enableLongResideBasicDeductionSpecial),
      impact: 'LOW',
      summary: '10년 이상 거주·양도가 30억 이하 1주택자 대상 기본공제 2,500만 원 확대 (현재 계산기 기본 OFF).',
      householdNote: '거주 연수 요건 충족 시에만 적용 가능하므로 보수적 계산 유지.',
      sourceUrl: 'https://www.law.go.kr/법령/소득세법',
    },
    {
      id: 'stat-lthd-2028',
      dateKey: '2028-01-01',
      dateLabel: '2028.01.01',
      title: '장기보유특별공제 1단계 개편 (보유20%+거주60% · 20억 한도)',
      domain: 'CGT_ACQ_TAX',
      agencyLabel: '재정경제부',
      status: statusByDate('2028-01-01'),
      impact: 'HIGH',
      summary: '2028년 매도분부터 보유 공제 축소·거주 중심 개편 및 공제 대상 양도차익 20억 한도 적용.',
      householdNote: '고덕 매도 시점을 2027년 vs 2028년으로 계산기에서 비교 필수.',
      sourceUrl: 'https://www.law.go.kr/법령/소득세법',
    },
    {
      id: 'stat-lthd-2029',
      dateKey: '2029-01-01',
      dateLabel: '2029.01.01',
      title: '장기보유특별공제 2단계 개편 (거주 80% 단일 · 10억 한도)',
      domain: 'CGT_ACQ_TAX',
      agencyLabel: '재정경제부',
      status: statusByDate('2029-01-01'),
      impact: 'HIGH',
      summary: '2029년 매도분부터 보유 공제 폐지(거주 중심 80%) 및 양도차익 10억 한도 축소.',
      householdNote: '매도 지연 시 양도세 부담이 크게 늘 수 있으므로 2027~2028년 실행 유리.',
      sourceUrl: 'https://www.law.go.kr/법령/소득세법',
    },
  ];
}

export function PolicyRadarSheet({
  open,
  onClose,
  currentUser,
  ruleConfig,
  ruleHistory,
  policyAlerts,
  assetProfile,
  loanConfig,
  listings = [],
  deltaBriefing,
  manualForeon59Manwon,
  manualForeon84Manwon,
  isOfflineReadOnly,
  onAckAlert,
  onAckAllAlerts,
  onApplyRuleConfig,
}: PolicyRadarSheetProps) {
  const [activeTab, setActiveTab] = useState<PolicyViewTab>('summary');
  const [impactFilter, setImpactFilter] = useState<'ALL' | PolicyImpact>('ALL');
  const [domainFilter, setDomainFilter] = useState<'ALL' | PolicyDomain>('ALL');
  const [roadmapDomainFilter, setRoadmapDomainFilter] = useState<'ALL' | PolicyDomain>('ALL');
  const [ackingId, setAckingId] = useState<string | null>(null);
  const [ackingAll, setAckingAll] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);

  const [pendingPatch, setPendingPatch] = useState<{
    alertId?: string;
    title: string;
    nextVersion: string;
    patch: Partial<RuleConfig>;
  } | null>(null);
  const [applyingRule, setApplyingRule] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  const filteredAlerts = useMemo(() => {
    return policyAlerts.filter((alert) => {
      if (impactFilter !== 'ALL' && alert.impact !== impactFilter) return false;
      if (domainFilter !== 'ALL' && alert.domain !== domainFilter) return false;
      return true;
    });
  }, [policyAlerts, impactFilter, domainFilter]);

  const unreadCount = useMemo(
    () =>
      policyAlerts.filter((a) => !a.acknowledgedHashes.includes(currentUser.userHash)).length,
    [policyAlerts, currentUser.userHash]
  );

  // Baseline household regulation snapshot for '현재 규제' tab
  const householdRegSnapshot = useMemo(() => {
    if (!assetProfile || !loanConfig || !deltaBriefing) return null;
    const baselines = resolveBaselinePrices({
      assetProfile,
      listings,
      deltaBriefing,
      manualForeon59Manwon,
      manualForeon84Manwon,
    });
    const cap59 = calcMortgageLimitByAssessedPrice(baselines.foreon59BuyManwon);
    const cap84 = calcMortgageLimitByAssessedPrice(baselines.foreon84BuyManwon);
    const cliff25Gap84 = 250000 - baselines.foreon84BuyManwon;
    return {
      godeokSellManwon: baselines.godeokSellManwon,
      foreon59Manwon: baselines.foreon59BuyManwon,
      foreon84Manwon: baselines.foreon84BuyManwon,
      cap59,
      cap84,
      cliff25Gap84,
      plannedSellYear: assetProfile.plannedSellYear,
      holdYears: assetProfile.houseHoldYears,
      resideYears: assetProfile.houseResideYears,
      jointRatio: assetProfile.jointOwnershipRatio,
    };
  }, [
    assetProfile,
    loanConfig,
    deltaBriefing,
    listings,
    manualForeon59Manwon,
    manualForeon84Manwon,
  ]);

  // Combined chronological Policy Roadmap (Statutory + Live Alerts)
  const roadmapItems = useMemo(() => {
    const todayIso = new Date().toISOString().slice(0, 10);
    const base = buildStatutoryRoadmap(ruleConfig);
    const alertMilestones: RoadmapMilestone[] = policyAlerts.map((alert) => {
      const dateKey =
        alert.effectiveDate && /^\d{4}-\d{2}-\d{2}/.test(alert.effectiveDate)
          ? alert.effectiveDate.slice(0, 10)
          : alert.publishedAtKst.slice(0, 10);
      const status: RoadmapStatus =
        dateKey > todayIso
          ? 'UPCOMING'
          : alert.suggestedRulePatch && !alert.appliedVersion
            ? 'CONDITIONAL'
            : 'ACTIVE';
      return {
        id: `alert-${alert.id}`,
        dateKey,
        dateLabel: dateKey.replace(/-/g, '.'),
        title: alert.title,
        domain: alert.domain,
        agencyLabel: AGENCY_LABEL[alert.agency],
        status,
        impact: alert.impact,
        summary: alert.summaryBullets[0] ?? alert.title,
        householdNote: alert.scenarioImpactNote,
        sourceUrl: alert.sourceUrl,
        alert,
      };
    });

    return [...base, ...alertMilestones].sort((a, b) => a.dateKey.localeCompare(b.dateKey));
  }, [ruleConfig, policyAlerts]);

  const filteredRoadmap = useMemo(() => {
    if (roadmapDomainFilter === 'ALL') return roadmapItems;
    return roadmapItems.filter((m) => m.domain === roadmapDomainFilter);
  }, [roadmapItems, roadmapDomainFilter]);

  const roadmapCounts = useMemo(() => {
    let active = 0;
    let upcoming = 0;
    let conditional = 0;
    for (const m of roadmapItems) {
      if (m.status === 'ACTIVE') active += 1;
      else if (m.status === 'UPCOMING') upcoming += 1;
      else conditional += 1;
    }
    return { active, upcoming, conditional };
  }, [roadmapItems]);

  // #64 Live household affordability impact preview for pendingPatch
  const impactPreview = useMemo(() => {
    if (!pendingPatch || !assetProfile || !loanConfig || !deltaBriefing) return null;
    const nextRule: RuleConfig = { ...ruleConfig, ...pendingPatch.patch };
    const baselines = resolveBaselinePrices({
      assetProfile,
      listings,
      deltaBriefing,
      manualForeon59Manwon,
      manualForeon84Manwon,
    });
    const evalPair = (unit: 'FOREON_59' | 'FOREON_84', targetPriceManwon: number) => {
      const areaM2 = unit === 'FOREON_59' ? 59.9 : 84.9;
      const interiorReserve =
        unit === 'FOREON_59'
          ? assetProfile.interiorReserve59Manwon
          : assetProfile.interiorReserve84Manwon;
      const common = {
        godeokSellPriceManwon: baselines.godeokSellManwon,
        existingMortgageManwon: assetProfile.existingMortgageManwon,
        houseAcquisitionManwon: assetProfile.houseAcquisitionManwon,
        houseHoldYears: assetProfile.houseHoldYears,
        houseResideYears: assetProfile.houseResideYears,
        plannedSellYear: assetProfile.plannedSellYear,
        jointOwnershipRatio: assetProfile.jointOwnershipRatio,
        cashManwon: assetProfile.cashManwon,
        overseasStockEvalManwon: assetProfile.overseasStockEvalManwon,
        overseasStockCostManwon: assetProfile.overseasStockCostManwon,
        overseasStockSplitAccounts: assetProfile.overseasStockSplitAccounts,
        overseasStockSplitYears: assetProfile.overseasStockSplitYears,
        targetBuyPriceManwon: targetPriceManwon,
        targetKbAssessedPriceManwon: targetPriceManwon,
        targetExclusiveAreaM2: areaM2,
        targetOccupancyStatus: 'VACANT' as const,
        customSellBrokerageRatePct: assetProfile.customSellBrokerageRatePct,
        customBuyBrokerageRatePct: assetProfile.customBuyBrokerageRatePct,
        registrationReserveManwon: assetProfile.registrationReserveManwon,
        movingAndStorageManwon: assetProfile.movingAndStorageManwon,
        interiorReserveManwon: interiorReserve,
        husbandIncomeManwon: assetProfile.husbandIncomeManwon,
        wifeIncomeManwon: assetProfile.wifeIncomeManwon,
        husbandPlannedCreditManwon: assetProfile.husbandPlannedCreditManwon,
        wifePlannedCreditManwon: assetProfile.wifePlannedCreditManwon,
        mortgageRatePct: loanConfig.mortgageRatePct,
        interestType: loanConfig.interestType,
        creditRatePct: loanConfig.creditRatePct,
        creditType: loanConfig.creditType,
      };
      const before = evaluateUpgradeAffordability({ ...common, config: ruleConfig });
      const after = evaluateUpgradeAffordability({ ...common, config: nextRule });
      return {
        unit,
        label: unit === 'FOREON_59' ? '포레온 59㎡' : '포레온 84㎡',
        beforeSurplus: before.surplusOrShortfallManwon,
        afterSurplus: after.surplusOrShortfallManwon,
        surplusDelta: after.surplusOrShortfallManwon - before.surplusOrShortfallManwon,
        beforeLoan: before.optimalBorrowerStrategy.totalLoanCapacityManwon,
        afterLoan: after.optimalBorrowerStrategy.totalLoanCapacityManwon,
        loanDelta:
          after.optimalBorrowerStrategy.totalLoanCapacityManwon -
          before.optimalBorrowerStrategy.totalLoanCapacityManwon,
        beforePass: before.verdict !== 'FAIL',
        afterPass: after.verdict !== 'FAIL',
      };
    };
    return [
      evalPair('FOREON_59', baselines.foreon59BuyManwon),
      evalPair('FOREON_84', baselines.foreon84BuyManwon),
    ];
  }, [
    pendingPatch,
    assetProfile,
    loanConfig,
    ruleConfig,
    listings,
    deltaBriefing,
    manualForeon59Manwon,
    manualForeon84Manwon,
  ]);

  const handleAck = async (id: string) => {
    setAckingId(id);
    try {
      await onAckAlert(id);
    } finally {
      setAckingId(null);
    }
  };

  const handleAckAll = async () => {
    setAckingAll(true);
    try {
      await onAckAllAlerts();
    } finally {
      setAckingAll(false);
    }
  };

  const handleConfirmApplyRule = async () => {
    if (!pendingPatch) return;
    setApplyingRule(true);
    try {
      await onApplyRuleConfig({
        alertId: pendingPatch.alertId,
        nextVersion: pendingPatch.nextVersion,
        patch: pendingPatch.patch,
      });
      setPendingPatch(null);
    } finally {
      setApplyingRule(false);
    }
  };

  const handleCopyCurrentSummary = async () => {
    const lines = [
      `[포레온 갈아타기 현재 규제 정리 · ${ruleConfig.version}]`,
      `• 시가별 주담대 한도: 15억 이하 6억 / 15~25억 4억 / 25억 초과 2억`,
      `• 스트레스 DSR 3단계: 하한 ${ruleConfig.stressBaseRatePct.toFixed(1)}%p (은행 DSR 한도 ${ruleConfig.dsrBankLimitPct}%)`,
      `• 고위험 주담대 3배 가중치: ${(ruleConfig.highRiskWeightLoanThresholdManwon / 10000).toFixed(0)}억 초과 & DSR ${ruleConfig.highRiskWeightDsrThresholdPct}% 초과`,
      `• 일시적 2주택 처분기한: 세법 ${ruleConfig.tempTwoHouseDisposalYearsRegulated}년 (은행 처분조건부 약정 6개월 별도)`,
      `• 양도세 고가주택 기준: ${(ruleConfig.highValueHouseThresholdManwon / 10000).toFixed(0)}억 · 장특공 세대별 한도 ${ruleConfig.lthdCapPerHousehold ? '적용' : '미적용'}`,
      `• 종부세: 공정비율 ${ruleConfig.comprehensiveTaxFairMarketRatioPct}%, 실거주 ${(ruleConfig.comprehensiveTaxSingleResideDeductionManwon / 10000).toFixed(0)}억 / 공동 인별 ${(ruleConfig.comprehensiveTaxJointPerPersonDeductionManwon / 10000).toFixed(0)}억`,
      `• 토지거래허가: 강동구 실거주 2년 의무 (임차인 승계 불가)`,
    ];
    if (householdRegSnapshot) {
      lines.push(
        `• 우리 집 포레온 59㎡(${formatCompactEok(householdRegSnapshot.foreon59Manwon)}) → 주담대 시가한도 ${formatCompactEok(householdRegSnapshot.cap59)}`,
        `• 우리 집 포레온 84㎡(${formatCompactEok(householdRegSnapshot.foreon84Manwon)}) → 주담대 시가한도 ${formatCompactEok(householdRegSnapshot.cap84)}`
      );
    }
    const ok = await copyTextToClipboard(lines.join('\n'));
    if (ok) {
      triggerHaptic('success');
      setCopiedSummary(true);
      window.setTimeout(() => setCopiedSummary(false), 2000);
    }
  };

  const buildDiffFromVersion = (target: RuleConfig): Partial<RuleConfig> => {
    const keys = Object.keys(RULE_FIELD_LABELS) as Array<keyof RuleConfig>;
    const diff: Partial<RuleConfig> = {};
    for (const k of keys) {
      if (target[k] !== ruleConfig[k]) {
        (diff as Record<string, unknown>)[k] = target[k];
      }
    }
    return diff;
  };

  const pendingDiffKeys = pendingPatch
    ? (Object.keys(pendingPatch.patch) as Array<keyof RuleConfig>).filter(
        (k) => k in RULE_FIELD_LABELS
      )
    : [];

  const domainOptions = useMemo(
    () => [
      { value: 'ALL' as const, label: '모든 분야' },
      ...(Object.keys(DOMAIN_LABEL) as PolicyDomain[]).map((d) => ({
        value: d,
        label: DOMAIN_LABEL[d],
      })),
    ],
    []
  );

  const tabs: Array<{ id: PolicyViewTab; label: string }> = [
    { id: 'summary', label: '현재 규제' },
    { id: 'roadmap', label: '로드맵' },
    { id: 'alerts', label: unreadCount > 0 ? `알림 ${unreadCount}` : '알림' },
    { id: 'rules', label: '기준' },
  ];
  const activeTabIdx = tabs.findIndex((t) => t.id === activeTab);

  return (
    <SheetDialog
      open={open}
      title="정책·규제 레이더"
      onClose={onClose}
      fullHeight
      maxWidthClass="sm:max-w-[600px]"
    >
      <div className="flex flex-col gap-4 pb-6">
        {/* 4-segment Apple HIG Sliding Segmented Control */}
        <div
          role="tablist"
          aria-label="정책 레이더 보기"
          className="apple-segmented grid-cols-4"
        >
          <span
            className="apple-segmented-thumb"
            aria-hidden="true"
            style={{
              width: 'calc(25% - 0.125rem)',
              transform: `translateX(${activeTabIdx * 100}%)`,
            }}
          />
          {tabs.map((t) => {
            const selected = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => {
                  triggerHaptic('light');
                  setActiveTab(t.id);
                }}
                className="apple-pressable relative z-10 rounded-full border-0 bg-transparent font-semibold"
                style={{
                  height: '2.125rem',
                  fontSize: 'var(--text-caption)',
                  color: selected
                    ? 'var(--apple-label-primary)'
                    : 'var(--apple-label-secondary)',
                }}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Confirm patch panel with #64 live household impact preview */}
        {pendingPatch && (
          <div
            role="region"
            aria-label="규제 기준값 반영 확인"
            className="card flex flex-col gap-3 p-4"
            style={{ borderColor: 'var(--apple-orange-graphic)' }}
          >
            <div className="flex items-start gap-2">
              <ShieldAlert
                size={16}
                strokeWidth={1.75}
                className="mt-0.5 shrink-0"
                style={{ color: 'var(--apple-orange-graphic)' }}
                aria-hidden="true"
              />
              <div>
                <p className="m-0 font-semibold" style={{ fontSize: 'var(--text-subhead)' }}>
                  {pendingPatch.title}
                </p>
                <p
                  className="numeric m-0 mt-0.5"
                  style={{
                    fontSize: 'var(--text-caption)',
                    color: 'var(--apple-label-secondary)',
                    textAlign: 'left',
                  }}
                >
                  {ruleConfig.version} → {pendingPatch.nextVersion}
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
            <table className="apple-table" aria-label="변경 비교">
              <tbody>
                {pendingDiffKeys.length === 0 ? (
                  <tr>
                    <td
                      colSpan={3}
                      className="py-2 text-center"
                      style={{
                        fontSize: 'var(--text-caption)',
                        color: 'var(--apple-label-secondary)',
                      }}
                    >
                      변경 없음
                    </td>
                  </tr>
                ) : (
                  pendingDiffKeys.map((key, idx) => (
                    <tr
                      key={key}
                      style={{
                        borderTop: idx === 0 ? 'none' : '1px solid var(--apple-separator)',
                      }}
                    >
                      <th
                        scope="row"
                        className="py-1.5 text-left font-medium"
                        style={{ fontSize: 'var(--text-caption)' }}
                      >
                        {RULE_FIELD_LABELS[key] ?? key}
                      </th>
                      <td
                        className="numeric py-1.5 text-right"
                        style={{
                          fontSize: 'var(--text-caption)',
                          color: 'var(--apple-label-tertiary)',
                        }}
                      >
                        {formatRuleValue(ruleConfig[key])}
                      </td>
                      <td
                        className="numeric py-1.5 pl-2 text-right font-semibold"
                        style={{
                          fontSize: 'var(--text-caption)',
                          color: 'var(--apple-blue-text)',
                        }}
                      >
                        {formatRuleValue(pendingPatch.patch[key])}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
            </div>

            {impactPreview && (
              <div
                className="flex flex-col gap-1.5 rounded-[0.625rem] p-3"
                style={{ background: 'var(--apple-bg-tertiary)' }}
              >
                <span
                  className="font-semibold"
                  style={{
                    fontSize: 'var(--text-caption)',
                    color: 'var(--apple-label-secondary)',
                  }}
                >
                  우리 집 갈아타기 영향 미리보기
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {impactPreview.map((row) => {
                    const deltaColor =
                      row.surplusDelta > 0
                        ? 'var(--apple-green-text)'
                        : row.surplusDelta < 0
                          ? 'var(--apple-red-text)'
                          : 'var(--apple-label-secondary)';
                    return (
                      <div
                        key={row.unit}
                        className="flex flex-col gap-0.5 rounded-[0.5rem] px-2.5 py-2"
                        style={{ background: 'var(--apple-bg-secondary)' }}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span
                            className="font-semibold"
                            style={{ fontSize: 'var(--text-caption)' }}
                          >
                            {row.label}
                          </span>
                          <span
                            className="font-semibold"
                            style={{
                              fontSize: '0.6875rem',
                              color: row.afterPass
                                ? 'var(--apple-green-text)'
                                : 'var(--apple-red-text)',
                            }}
                          >
                            {row.afterPass ? '가능' : '부족'}
                          </span>
                        </div>
                        <span
                          className="numeric font-bold"
                          style={{
                            fontSize: 'var(--text-subhead)',
                            color: deltaColor,
                            textAlign: 'left',
                          }}
                        >
                          {row.surplusDelta === 0
                            ? '변동 없음'
                            : formatSignedManwon(row.surplusDelta)}
                        </span>
                        <span
                          className="numeric"
                          style={{
                            fontSize: '0.6875rem',
                            color: 'var(--apple-label-tertiary)',
                            textAlign: 'left',
                          }}
                        >
                          {formatCompactEok(row.beforeSurplus)} → {formatCompactEok(row.afterSurplus)}
                        </span>
                        {row.loanDelta !== 0 && (
                          <span
                            className="numeric"
                            style={{
                              fontSize: '0.6875rem',
                              color: 'var(--apple-label-secondary)',
                              textAlign: 'left',
                            }}
                          >
                            대출 {formatSignedManwon(row.loanDelta)}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={applyingRule}
                onClick={() => setPendingPatch(null)}
                className="apple-btn-secondary apple-pressable"
                style={{ fontSize: 'var(--text-subhead)' }}
              >
                적용 취소
              </button>
              <button
                type="button"
                disabled={applyingRule || isOfflineReadOnly || pendingDiffKeys.length === 0}
                onClick={() => void handleConfirmApplyRule()}
                className="apple-btn-primary apple-pressable"
                style={{ fontSize: 'var(--text-subhead)' }}
              >
                {applyingRule ? '반영 중...' : '반영'}
              </button>
            </div>
          </div>
        )}

        {/* ==================== TAB 1: 현재 규제 정리 ==================== */}
        {activeTab === 'summary' && (
          <div className="flex flex-col gap-3.5">
            {/* Header meta + copy summary */}
            <div className="flex items-center justify-between gap-2 px-1">
              <span
                className="numeric"
                style={{
                  fontSize: 'var(--text-caption)',
                  color: 'var(--apple-label-secondary)',
                }}
              >
                적용 기준 {ruleConfig.version} · {ruleConfig.effectiveDate}
              </span>
              <button
                type="button"
                onClick={() => void handleCopyCurrentSummary()}
                className="apple-btn-secondary apple-pressable inline-flex items-center gap-1.5 px-3"
                style={{
                  minHeight: 'var(--touch-min)',
                  fontSize: 'var(--text-caption)',
                }}
              >
                <Copy size={13} strokeWidth={1.75} aria-hidden="true" />
                <span>{copiedSummary ? '복사됨' : '요약 복사'}</span>
              </button>
            </div>

            {/* Household Applied Regulation Snapshot */}
            {householdRegSnapshot && (
              <section className="card flex flex-col gap-3 p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3
                    className="m-0 font-semibold"
                    style={{ fontSize: 'var(--text-body)' }}
                  >
                    우리 집 현재 적용 규제 요약
                  </h3>
                  <span
                    className="numeric font-semibold"
                    style={{
                      fontSize: 'var(--text-caption)',
                      color: 'var(--apple-blue-text)',
                    }}
                  >
                    {householdRegSnapshot.plannedSellYear}년 매도 기준
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div
                    className="flex flex-col gap-0.5 rounded-[0.625rem] p-3"
                    style={{ background: 'var(--apple-bg-tertiary)' }}
                  >
                    <span
                      style={{
                        fontSize: 'var(--text-caption)',
                        color: 'var(--apple-label-secondary)',
                      }}
                    >
                      포레온 59㎡ ({formatCompactEok(householdRegSnapshot.foreon59Manwon)})
                    </span>
                    <span
                      className="numeric font-bold"
                      style={{
                        fontSize: 'var(--text-title)',
                        color: 'var(--apple-label-primary)',
                        textAlign: 'left',
                      }}
                    >
                      주담대 최대 {formatCompactEok(householdRegSnapshot.cap59)}
                    </span>
                    <span
                      style={{
                        fontSize: 'var(--text-caption)',
                        color: 'var(--apple-green-text)',
                      }}
                    >
                      15~25억 구간 적용
                    </span>
                  </div>

                  <div
                    className="flex flex-col gap-0.5 rounded-[0.625rem] p-3"
                    style={{ background: 'var(--apple-bg-tertiary)' }}
                  >
                    <span
                      style={{
                        fontSize: 'var(--text-caption)',
                        color: 'var(--apple-label-secondary)',
                      }}
                    >
                      포레온 84㎡ ({formatCompactEok(householdRegSnapshot.foreon84Manwon)})
                    </span>
                    <span
                      className="numeric font-bold"
                      style={{
                        fontSize: 'var(--text-title)',
                        color:
                          householdRegSnapshot.cliff25Gap84 < 0
                            ? 'var(--apple-red-text)'
                            : 'var(--apple-label-primary)',
                        textAlign: 'left',
                      }}
                    >
                      주담대 최대 {formatCompactEok(householdRegSnapshot.cap84)}
                    </span>
                    <span
                      className="numeric"
                      style={{
                        fontSize: 'var(--text-caption)',
                        color:
                          householdRegSnapshot.cliff25Gap84 <= 5000
                            ? 'var(--apple-orange-text)'
                            : 'var(--apple-label-secondary)',
                        textAlign: 'left',
                      }}
                    >
                      {householdRegSnapshot.cliff25Gap84 < 0
                        ? `25억 초과 (${formatCompactEok(Math.abs(householdRegSnapshot.cliff25Gap84))})`
                        : `25억 절벽까지 ${formatCompactEok(householdRegSnapshot.cliff25Gap84)}`}
                    </span>
                  </div>
                </div>

                <div
                  className="grid grid-cols-3 gap-2 pt-2 text-center"
                  style={{ borderTop: '1px solid var(--apple-separator)' }}
                >
                  <div>
                    <span
                      className="block"
                      style={{
                        fontSize: 'var(--text-caption)',
                        color: 'var(--apple-label-tertiary)',
                      }}
                    >
                      보유·거주
                    </span>
                    <span
                      className="numeric font-semibold"
                      style={{ fontSize: 'var(--text-subhead)' }}
                    >
                      {householdRegSnapshot.holdYears}년 · {householdRegSnapshot.resideYears}년
                    </span>
                  </div>
                  <div>
                    <span
                      className="block"
                      style={{
                        fontSize: 'var(--text-caption)',
                        color: 'var(--apple-label-tertiary)',
                      }}
                    >
                      공동명의
                    </span>
                    <span
                      className="numeric font-semibold"
                      style={{ fontSize: 'var(--text-subhead)' }}
                    >
                      {householdRegSnapshot.jointRatio[0]}:{householdRegSnapshot.jointRatio[1]}
                    </span>
                  </div>
                  <div>
                    <span
                      className="block"
                      style={{
                        fontSize: 'var(--text-caption)',
                        color: 'var(--apple-label-tertiary)',
                      }}
                    >
                      처분기한
                    </span>
                    <span
                      className="numeric font-semibold"
                      style={{
                        fontSize: 'var(--text-subhead)',
                        color: 'var(--apple-orange-text)',
                      }}
                    >
                      세법 {ruleConfig.tempTwoHouseDisposalYearsRegulated}년/은행 6월
                    </span>
                  </div>
                </div>
              </section>
            )}

            {/* 1. 대출 · DSR */}
            <section className="card flex flex-col gap-3 p-4">
              <div className="flex items-center gap-2">
                <Landmark
                  size={16}
                  strokeWidth={1.75}
                  style={{ color: 'var(--apple-blue)' }}
                  aria-hidden="true"
                />
                <h3 className="m-0 font-semibold" style={{ fontSize: 'var(--text-body)' }}>
                  대출 · DSR 규제
                </h3>
              </div>

              {/* Visual 3-tier assessed price cap bar */}
              <div className="flex flex-col gap-1.5">
                <span
                  style={{
                    fontSize: 'var(--text-caption)',
                    color: 'var(--apple-label-secondary)',
                  }}
                >
                  수도권·규제지역 시가별 주담대 절대 한도
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  <div
                    className="rounded-[0.5rem] px-2.5 py-2 text-center"
                    style={{ background: 'var(--apple-green-tint)' }}
                  >
                    <span
                      className="block"
                      style={{
                        fontSize: 'var(--text-caption)',
                        color: 'var(--apple-label-secondary)',
                      }}
                    >
                      15억 이하
                    </span>
                    <span
                      className="numeric font-bold"
                      style={{
                        fontSize: 'var(--text-subhead)',
                        color: 'var(--apple-green-text)',
                      }}
                    >
                      최대 6억
                    </span>
                  </div>
                  <div
                    className="rounded-[0.5rem] px-2.5 py-2 text-center"
                    style={{ background: 'var(--apple-orange-tint)' }}
                  >
                    <span
                      className="block"
                      style={{
                        fontSize: 'var(--text-caption)',
                        color: 'var(--apple-label-secondary)',
                      }}
                    >
                      15~25억
                    </span>
                    <span
                      className="numeric font-bold"
                      style={{
                        fontSize: 'var(--text-subhead)',
                        color: 'var(--apple-orange-text)',
                      }}
                    >
                      최대 4억
                    </span>
                  </div>
                  <div
                    className="rounded-[0.5rem] px-2.5 py-2 text-center"
                    style={{ background: 'var(--apple-red-tint)' }}
                  >
                    <span
                      className="block"
                      style={{
                        fontSize: 'var(--text-caption)',
                        color: 'var(--apple-label-secondary)',
                      }}
                    >
                      25억 초과
                    </span>
                    <span
                      className="numeric font-bold"
                      style={{
                        fontSize: 'var(--text-subhead)',
                        color: 'var(--apple-red-text)',
                      }}
                    >
                      최대 2억
                    </span>
                  </div>
                </div>
              </div>

              <ul
                className="m-0 flex list-none flex-col gap-1.5 p-0"
                style={{
                  fontSize: 'var(--text-caption)',
                  color: 'var(--apple-label-primary)',
                }}
              >
                <li className="flex items-center justify-between gap-2">
                  <span style={{ color: 'var(--apple-label-secondary)' }}>스트레스 DSR 3단계 하한</span>
                  <span className="numeric font-semibold">
                    +{ruleConfig.stressBaseRatePct.toFixed(1)}%p (주기40/혼합80/변동100%)
                  </span>
                </li>
                <li className="flex items-center justify-between gap-2">
                  <span style={{ color: 'var(--apple-label-secondary)' }}>은행권 DSR 한도</span>
                  <span className="numeric font-semibold">{ruleConfig.dsrBankLimitPct}%</span>
                </li>
                <li className="flex items-center justify-between gap-2">
                  <span style={{ color: 'var(--apple-label-secondary)' }}>고위험 주담대 3배 가중치</span>
                  <span className="numeric font-semibold">
                    {(ruleConfig.highRiskWeightLoanThresholdManwon / 10000).toFixed(0)}억 초과 &amp; DSR{' '}
                    {ruleConfig.highRiskWeightDsrThresholdPct}% 초과
                  </span>
                </li>
                <li className="flex items-center justify-between gap-2">
                  <span style={{ color: 'var(--apple-label-secondary)' }}>신용대출 매수제한 기준</span>
                  <span className="numeric font-semibold">
                    {(ruleConfig.creditLoanPurchaseRestrictionManwon / 10000).toFixed(0)}억 원 초과
                  </span>
                </li>
              </ul>
            </section>

            {/* 2. 양도세 · 취득세 */}
            <section className="card flex flex-col gap-2.5 p-4">
              <div className="flex items-center gap-2">
                <Receipt
                  size={16}
                  strokeWidth={1.75}
                  style={{ color: 'var(--apple-orange-graphic)' }}
                  aria-hidden="true"
                />
                <h3 className="m-0 font-semibold" style={{ fontSize: 'var(--text-body)' }}>
                  양도세 · 취득세 규제
                </h3>
              </div>
              <ul
                className="m-0 flex list-none flex-col gap-1.5 p-0"
                style={{ fontSize: 'var(--text-caption)' }}
              >
                <li className="flex items-center justify-between gap-2">
                  <span style={{ color: 'var(--apple-label-secondary)' }}>1주택 비과세 고가기준</span>
                  <span className="numeric font-semibold">
                    {(ruleConfig.highValueHouseThresholdManwon / 10000).toFixed(0)}억 원
                  </span>
                </li>
                <li className="flex items-center justify-between gap-2">
                  <span
                    className="inline-flex items-center gap-0.5"
                    style={{ color: 'var(--apple-label-secondary)' }}
                  >
                    일시적 2주택 처분기한
                    <TermTooltip termKey="TEMP_TWO_HOUSE" />
                  </span>
                  <span className="numeric font-semibold">
                    세법 {ruleConfig.tempTwoHouseDisposalYearsRegulated}년 · 은행 약정 6개월
                  </span>
                </li>
                <li className="flex items-center justify-between gap-2">
                  <span
                    className="inline-flex items-center gap-0.5"
                    style={{ color: 'var(--apple-label-secondary)' }}
                  >
                    장특공 세대별 한도
                    <TermTooltip termKey="LTHD" />
                  </span>
                  <span className="font-semibold">
                    {ruleConfig.lthdCapPerHousehold ? '적용 (2028 20억 · 2029 10억)' : '미적용'}
                  </span>
                </li>
                <li className="flex items-center justify-between gap-2">
                  <span style={{ color: 'var(--apple-label-secondary)' }}>10년 거주 기본공제 특례</span>
                  <span
                    className="font-semibold"
                    style={{
                      color: ruleConfig.enableLongResideBasicDeductionSpecial
                        ? 'var(--apple-green-text)'
                        : 'var(--apple-label-tertiary)',
                    }}
                  >
                    {ruleConfig.enableLongResideBasicDeductionSpecial
                      ? '2,500만 원 적용'
                      : '기본 OFF (250만 원)'}
                  </span>
                </li>
                <li className="flex items-center justify-between gap-2">
                  <span style={{ color: 'var(--apple-label-secondary)' }}>1주택 취득세율 (9억 초과)</span>
                  <span className="numeric font-semibold">3.3% (85㎡ 초과 3.5%)</span>
                </li>
              </ul>
            </section>

            {/* 3. 보유세 · 종부세 */}
            <section className="card flex flex-col gap-2.5 p-4">
              <div className="flex items-center gap-2">
                <Building2
                  size={16}
                  strokeWidth={1.75}
                  style={{ color: 'var(--apple-green-graphic)' }}
                  aria-hidden="true"
                />
                <h3 className="m-0 font-semibold" style={{ fontSize: 'var(--text-body)' }}>
                  보유세 · 종합부동산세
                </h3>
              </div>
              <ul
                className="m-0 flex list-none flex-col gap-1.5 p-0"
                style={{ fontSize: 'var(--text-caption)' }}
              >
                <li className="flex items-center justify-between gap-2">
                  <span
                    className="inline-flex items-center gap-0.5"
                    style={{ color: 'var(--apple-label-secondary)' }}
                  >
                    공정시장가액비율
                    <TermTooltip termKey="FAIR_MARKET_RATIO" />
                  </span>
                  <span className="numeric font-semibold">
                    {ruleConfig.comprehensiveTaxFairMarketRatioPct}%
                  </span>
                </li>
                <li className="flex items-center justify-between gap-2">
                  <span style={{ color: 'var(--apple-label-secondary)' }}>1주택 실거주 단독 공제</span>
                  <span className="numeric font-semibold">
                    {(ruleConfig.comprehensiveTaxSingleResideDeductionManwon / 10000).toFixed(0)}억 원
                  </span>
                </li>
                <li className="flex items-center justify-between gap-2">
                  <span style={{ color: 'var(--apple-label-secondary)' }}>공동명의 실거주 인별 공제</span>
                  <span className="numeric font-semibold">
                    각 {(ruleConfig.comprehensiveTaxJointPerPersonDeductionManwon / 10000).toFixed(0)}억 원 (합산{' '}
                    {((ruleConfig.comprehensiveTaxJointPerPersonDeductionManwon * 2) / 10000).toFixed(0)}억)
                  </span>
                </li>
                <li className="flex items-center justify-between gap-2">
                  <span style={{ color: 'var(--apple-label-secondary)' }}>고령·장기보유 세액공제 한도</span>
                  <span className="numeric font-semibold">
                    {ruleConfig.comprehensiveTaxCreditCapManwon.toLocaleString()}만 원
                  </span>
                </li>
              </ul>
            </section>

            {/* 4. 토지거래허가 & 5. 해외주식·부대비용 */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <section className="card flex flex-col gap-2 p-4">
                <div className="flex items-center gap-2">
                  <MapPin
                    size={16}
                    strokeWidth={1.75}
                    style={{ color: 'var(--apple-red-graphic)' }}
                    aria-hidden="true"
                  />
                  <h3 className="m-0 inline-flex items-center gap-1 font-semibold" style={{ fontSize: 'var(--text-subhead)' }}>
                    토지거래허가 (강동구)
                    <TermTooltip termKey="LAND_PERMIT" />
                  </h3>
                </div>
                <p
                  className="m-0 leading-relaxed"
                  style={{
                    fontSize: 'var(--text-caption)',
                    color: 'var(--apple-label-secondary)',
                  }}
                >
                  취득 후 <strong>2년 실거주 의무</strong>. 임차인 승계 매수는 불가하며, 허가
                  서류(주민등록등본·가족관계증명서 등)는 발급일로부터 60일 이내 제출이 원칙입니다.
                </p>
              </section>

              <section className="card flex flex-col gap-2 p-4">
                <div className="flex items-center gap-2">
                  <TrendingUp
                    size={16}
                    strokeWidth={1.75}
                    style={{ color: 'var(--apple-blue)' }}
                    aria-hidden="true"
                  />
                  <h3 className="m-0 font-semibold" style={{ fontSize: 'var(--text-subhead)' }}>
                    해외주식 · 거래 부대비용
                  </h3>
                </div>
                <p
                  className="m-0 leading-relaxed"
                  style={{
                    fontSize: 'var(--text-caption)',
                    color: 'var(--apple-label-secondary)',
                  }}
                >
                  해외주식 양도세 인별 연 250만 원 공제 후 <strong>22%</strong>. 서울시 15억 이상
                  중개보수 상한 <strong>0.7%</strong>(
                  {ruleConfig.includeBrokerageVat ? '부가세 포함' : '부가세 별도'}), 기본 등기비율{' '}
                  <strong>{ruleConfig.defaultRegistrationFeeRatePct}%</strong>.
                </p>
              </section>
            </div>
          </div>
        )}

        {/* ==================== TAB 2: 규제 로드맵 (시각화 타임라인) ==================== */}
        {activeTab === 'roadmap' && (
          <div className="flex flex-col gap-3.5">
            {/* Status summary strip */}
            <div className="grid grid-cols-3 gap-2">
              <div
                className="card flex flex-col items-center gap-0.5 py-2.5 text-center"
              >
                <span
                  style={{
                    fontSize: 'var(--text-caption)',
                    color: 'var(--apple-label-secondary)',
                  }}
                >
                  시행 중
                </span>
                <span
                  className="numeric font-bold"
                  style={{
                    fontSize: 'var(--text-title)',
                    color: 'var(--apple-green-text)',
                  }}
                >
                  {roadmapCounts.active}건
                </span>
              </div>
              <div className="card flex flex-col items-center gap-0.5 py-2.5 text-center">
                <span
                  style={{
                    fontSize: 'var(--text-caption)',
                    color: 'var(--apple-label-secondary)',
                  }}
                >
                  시행 예정
                </span>
                <span
                  className="numeric font-bold"
                  style={{
                    fontSize: 'var(--text-title)',
                    color: 'var(--apple-orange-text)',
                  }}
                >
                  {roadmapCounts.upcoming}건
                </span>
              </div>
              <div className="card flex flex-col items-center gap-0.5 py-2.5 text-center">
                <span
                  style={{
                    fontSize: 'var(--text-caption)',
                    color: 'var(--apple-label-secondary)',
                  }}
                >
                  조건부·검토
                </span>
                <span
                  className="numeric font-bold"
                  style={{
                    fontSize: 'var(--text-title)',
                    color: 'var(--apple-blue-text)',
                  }}
                >
                  {roadmapCounts.conditional}건
                </span>
              </div>
            </div>

            {/* Domain filter strip */}
            <div className="apple-scroll-strip" role="tablist" aria-label="로드맵 분야 필터">
              {(['ALL', ...(Object.keys(DOMAIN_LABEL) as PolicyDomain[])] as const).map((d) => {
                const active = roadmapDomainFilter === d;
                return (
                  <button
                    key={d}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      triggerHaptic('light');
                      setRoadmapDomainFilter(d);
                    }}
                    className="apple-pressable shrink-0 rounded-full border-0 px-3.5 font-semibold"
                    style={{
                      minHeight: 'var(--touch-min)',
                      fontSize: 'var(--text-caption)',
                      background: active
                        ? 'var(--apple-blue-button)'
                        : 'var(--apple-bg-secondary)',
                      color: active ? 'var(--apple-on-accent)' : 'var(--apple-label-primary)',
                      boxShadow: active ? 'none' : 'var(--shadow-card)',
                    }}
                  >
                    {d === 'ALL' ? '전체' : DOMAIN_LABEL[d]}
                  </button>
                );
              })}
            </div>

            {/* Vertical Visual Timeline */}
            <ol
              className="relative m-0 flex list-none flex-col gap-3 p-0 pl-5"
              aria-label="규제 정책 시행 로드맵"
            >
              {/* Continuous vertical track line */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute bottom-4 left-[7px] top-4 w-[2px] rounded-full"
                style={{ background: 'var(--apple-separator)' }}
              />

              {filteredRoadmap.map((m) => {
                const st = STATUS_META[m.status];
                const dday = m.status === 'UPCOMING' ? computeDdayLabel(m.dateKey) : null;
                const safeHref = m.sourceUrl ? sanitizeExternalUrl(m.sourceUrl) : null;
                const hasAlertPatch =
                  m.alert?.suggestedRulePatch &&
                  Object.keys(m.alert.suggestedRulePatch).length > 0;

                return (
                  <li key={m.id} className="relative">
                    {/* Timeline Node Dot */}
                    <span
                      aria-hidden="true"
                      className="absolute -left-5 top-4 flex h-4 w-4 items-center justify-center rounded-full"
                      style={{
                        background: 'var(--apple-bg-grouped)',
                        border: `2.5px solid ${st.dotVar}`,
                      }}
                    >
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ background: st.dotVar }}
                      />
                    </span>

                    <div className="card flex flex-col gap-2 p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold"
                            style={{
                              fontSize: '0.6875rem',
                              background: st.tintVar,
                              color: st.colorVar,
                            }}
                          >
                            {st.label}
                          </span>
                          <span
                            className="numeric inline-flex items-center gap-1 font-semibold"
                            style={{
                              fontSize: 'var(--text-caption)',
                              color: 'var(--apple-label-secondary)',
                            }}
                          >
                            <CalendarClock size={12} strokeWidth={1.75} aria-hidden="true" />
                            {m.dateLabel}
                          </span>
                          {dday && (
                            <span
                              className="numeric rounded-full px-1.5 py-0.5 font-bold"
                              style={{
                                fontSize: '0.6875rem',
                                background: 'var(--apple-orange-tint)',
                                color: 'var(--apple-orange-text)',
                              }}
                            >
                              {dday}
                            </span>
                          )}
                        </div>
                        <span
                          style={{
                            fontSize: 'var(--text-caption)',
                            color: 'var(--apple-label-tertiary)',
                          }}
                        >
                          {m.agencyLabel} · {DOMAIN_LABEL[m.domain]}
                        </span>
                      </div>

                      <h4
                        className="m-0 font-semibold leading-snug"
                        style={{ fontSize: 'var(--text-subhead)' }}
                      >
                        {m.title}
                      </h4>

                      <p
                        className="m-0 leading-relaxed"
                        style={{
                          fontSize: 'var(--text-caption)',
                          color: 'var(--apple-label-primary)',
                        }}
                      >
                        {m.summary}
                      </p>

                      {m.householdNote && (
                        <p
                          className="m-0 rounded-[0.5rem] px-2.5 py-1.5 leading-relaxed"
                          style={{
                            fontSize: 'var(--text-caption)',
                            background: 'var(--apple-bg-tertiary)',
                            color: 'var(--apple-label-secondary)',
                          }}
                        >
                          <strong>우리 집 포인트:</strong> {m.householdNote}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        {safeHref ? (
                          <a
                            href={safeHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-medium"
                            style={{ fontSize: 'var(--text-caption)' }}
                          >
                            근거 원문
                            <ExternalLink size={11} strokeWidth={1.5} aria-hidden="true" />
                          </a>
                        ) : (
                          <span />
                        )}

                        {hasAlertPatch && m.alert && (
                          <button
                            type="button"
                            disabled={isOfflineReadOnly || Boolean(m.alert.appliedVersion)}
                            onClick={() =>
                              setPendingPatch({
                                alertId: m.alert!.id,
                                title: `${AGENCY_LABEL[m.alert!.agency]} 기준값 반영`,
                                nextVersion: buildNextRuleVersion(ruleConfig.version),
                                patch: m.alert!.suggestedRulePatch!,
                              })
                            }
                            className="apple-btn-primary apple-pressable px-3"
                            style={{
                              minHeight: 'var(--touch-min)',
                              fontSize: 'var(--text-caption)',
                            }}
                          >
                            {m.alert.appliedVersion
                              ? `반영됨 (${m.alert.appliedVersion})`
                              : '기준값 반영 검토'}
                          </button>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        )}

        {/* ==================== TAB 3: 정책 알림 ==================== */}
        {activeTab === 'alerts' && (
          <>
            <div className="flex flex-col gap-2">
              <div
                role="tablist"
                aria-label="영향도 필터"
                className="grid grid-cols-4 gap-0.5 rounded-full p-[3px]"
                style={{ background: 'var(--apple-fill-tertiary)' }}
              >
                {(
                  [
                    { id: 'ALL', label: '전체' },
                    { id: 'HIGH', label: '높음' },
                    { id: 'MEDIUM', label: '보통' },
                    { id: 'LOW', label: '낮음' },
                  ] as const
                ).map((item) => {
                  const active = impactFilter === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setImpactFilter(item.id)}
                      className="apple-pressable rounded-full border-0 font-semibold"
                      style={{
                        height: '2.125rem',
                        fontSize: 'var(--text-caption)',
                        background: active ? 'var(--apple-bg-secondary)' : 'transparent',
                        color: active
                          ? 'var(--apple-label-primary)'
                          : 'var(--apple-label-secondary)',
                        boxShadow: active
                          ? '0 2px 6px rgba(0, 0, 0, 0.08), 0 0.5px 1px rgba(0, 0, 0, 0.05)'
                          : 'none',
                      }}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2">
                <div className="flex-1">
                  <AppleSelectMenu
                    ariaLabel="분야 필터"
                    value={domainFilter}
                    options={domainOptions}
                    onChange={(v) => setDomainFilter(v)}
                  />
                </div>

                <button
                  type="button"
                  disabled={isOfflineReadOnly || unreadCount === 0 || ackingAll}
                  onClick={() => void handleAckAll()}
                  className="apple-btn-secondary apple-pressable flex shrink-0 items-center gap-1 px-3"
                  style={{
                    minHeight: 'var(--touch-min)',
                    fontSize: 'var(--text-caption)',
                    whiteSpace: 'nowrap',
                  }}
                >
                  <CheckCheck size={14} strokeWidth={1.5} aria-hidden="true" />
                  <span>전체 읽음</span>
                </button>
              </div>
            </div>

            {filteredAlerts.length === 0 ? (
              <div className="card px-4 py-8 text-center">
                <p className="m-0 font-medium" style={{ fontSize: 'var(--text-subhead)' }}>
                  새 알림 없음
                </p>
              </div>
            ) : (
              <ul className="m-0 flex list-none flex-col gap-3 p-0">
                {filteredAlerts.map((alert) => {
                  const isAcked = alert.acknowledgedHashes.includes(currentUser.userHash);
                  const impactMeta = IMPACT_META[alert.impact];
                  const safeUrl = sanitizeExternalUrl(alert.sourceUrl);
                  const hasPatch =
                    alert.suggestedRulePatch && Object.keys(alert.suggestedRulePatch).length > 0;
                  const patchKeys = hasPatch
                    ? (Object.keys(alert.suggestedRulePatch!) as Array<keyof RuleConfig>).filter(
                        (k) => k in RULE_FIELD_LABELS
                      )
                    : [];

                  return (
                    <li key={alert.id} className="card flex flex-col gap-2.5 p-4">
                      <div
                        className="flex flex-wrap items-center gap-1.5"
                        style={{
                          fontSize: 'var(--text-caption)',
                          color: 'var(--apple-label-tertiary)',
                        }}
                      >
                        <span className="font-semibold" style={{ color: impactMeta.colorVar }}>
                          {impactMeta.label}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{AGENCY_LABEL[alert.agency]}</span>
                        <span aria-hidden="true">·</span>
                        <span>{DOMAIN_LABEL[alert.domain]}</span>
                        {isAcked && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span style={{ color: 'var(--apple-green-text)' }}>읽음</span>
                          </>
                        )}
                      </div>

                      <div>
                        <h3 className="m-0 font-semibold" style={{ fontSize: 'var(--text-body)' }}>
                          {alert.title}
                        </h3>
                        <p
                          className="numeric m-0 mt-0.5"
                          style={{
                            fontSize: 'var(--text-caption)',
                            color: 'var(--apple-label-tertiary)',
                            textAlign: 'left',
                          }}
                        >
                          {formatKstShort(alert.publishedAtKst)}
                          {alert.effectiveDate ? ` · 시행 ${alert.effectiveDate}` : ''}
                        </p>
                      </div>

                      <ul
                        className="m-0 flex list-none flex-col gap-1 p-0"
                        style={{
                          fontSize: 'var(--text-subhead)',
                          color: 'var(--apple-label-primary)',
                        }}
                      >
                        {alert.summaryBullets.slice(0, 3).map((bullet, idx) => (
                          <li key={idx}>· {bullet}</li>
                        ))}
                      </ul>

                      {alert.scenarioImpactNote && (
                        <p
                          className="m-0"
                          style={{
                            fontSize: 'var(--text-caption)',
                            color: 'var(--apple-label-secondary)',
                          }}
                        >
                          {alert.scenarioImpactNote}
                        </p>
                      )}

                      {hasPatch && patchKeys.length > 0 && (
                        <div
                          className="pt-2"
                          style={{ borderTop: '1px solid var(--apple-separator)' }}
                        >
                          <div className="overflow-x-auto">
                          <table className="apple-table mb-2" aria-label="제안 변경값">
                            <tbody>
                              {patchKeys.map((k, i) => (
                                <tr
                                  key={k}
                                  style={{
                                    borderTop:
                                      i === 0 ? 'none' : '1px solid var(--apple-separator)',
                                  }}
                                >
                                  <th
                                    scope="row"
                                    className="py-1.5 text-left font-medium"
                                    style={{ fontSize: 'var(--text-caption)' }}
                                  >
                                    {RULE_FIELD_LABELS[k] ?? k}
                                  </th>
                                  <td
                                    className="numeric py-1.5 text-right"
                                    style={{
                                      fontSize: 'var(--text-caption)',
                                      color: 'var(--apple-label-tertiary)',
                                    }}
                                  >
                                    {formatRuleValue(ruleConfig[k])} →
                                  </td>
                                  <td
                                    className="numeric py-1.5 pl-1.5 text-right font-semibold"
                                    style={{
                                      fontSize: 'var(--text-caption)',
                                      color: 'var(--apple-blue-text)',
                                    }}
                                  >
                                    {formatRuleValue(alert.suggestedRulePatch![k])}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                          </div>
                          <button
                            type="button"
                            disabled={isOfflineReadOnly || Boolean(alert.appliedVersion)}
                            onClick={() =>
                              setPendingPatch({
                                alertId: alert.id,
                                title: `${AGENCY_LABEL[alert.agency]} 기준값 반영`,
                                nextVersion: buildNextRuleVersion(ruleConfig.version),
                                patch: alert.suggestedRulePatch!,
                              })
                            }
                            className="apple-btn-primary apple-pressable w-full"
                            style={{
                              minHeight: 'var(--touch-min)',
                              fontSize: 'var(--text-caption)',
                            }}
                          >
                            {alert.appliedVersion
                              ? `반영됨 (${alert.appliedVersion})`
                              : '기준값 반영 검토 · 영향 미리보기'}
                          </button>
                        </div>
                      )}

                      <div
                        className="flex items-center justify-between gap-2 pt-2"
                        style={{ borderTop: '1px solid var(--apple-separator)' }}
                      >
                        {safeUrl ? (
                          <a
                            href={safeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-medium"
                            style={{ fontSize: 'var(--text-caption)' }}
                          >
                            원문
                            <ExternalLink size={12} strokeWidth={1.5} aria-hidden="true" />
                          </a>
                        ) : (
                          <span
                            style={{
                              fontSize: 'var(--text-caption)',
                              color: 'var(--apple-label-tertiary)',
                            }}
                          >
                            링크 없음
                          </span>
                        )}

                        {!isAcked && (
                          <button
                            type="button"
                            disabled={isOfflineReadOnly || ackingId === alert.id}
                            onClick={() => void handleAck(alert.id)}
                            className="apple-pressable inline-flex items-center gap-1 border-0 bg-transparent px-2 font-semibold"
                            style={{
                              minHeight: 'var(--touch-min)',
                              fontSize: 'var(--text-caption)',
                              color: 'var(--apple-blue-text)',
                            }}
                          >
                            <Check size={14} strokeWidth={1.75} aria-hidden="true" />
                            <span>{ackingId === alert.id ? '처리 중' : '읽음'}</span>
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}

        {/* ==================== TAB 4: 법령 기준 · 버전 이력 ==================== */}
        {activeTab === 'rules' && (
          <div className="flex flex-col gap-3">
            <p
              className="numeric m-0 px-1"
              style={{
                fontSize: 'var(--text-caption)',
                color: 'var(--apple-label-secondary)',
                textAlign: 'left',
              }}
            >
              {ruleConfig.version} · 시행 {ruleConfig.effectiveDate}
            </p>

            <ul className="card m-0 flex list-none flex-col overflow-hidden p-0">
              {RULE_SOURCE_MATRIX.map((meta, idx) => {
                const safeHref = sanitizeExternalUrl(meta.officialUrl);
                const statusColor =
                  meta.status === 'OFFICIAL'
                    ? 'var(--apple-green-text)'
                    : meta.status === 'LOCKED_OFF'
                      ? 'var(--apple-red-text)'
                      : 'var(--apple-orange-text)';
                return (
                  <li
                    key={meta.key}
                    className="flex flex-col gap-1 px-4 py-3"
                    style={{ borderTop: idx === 0 ? 'none' : '1px solid var(--apple-separator)' }}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-medium" style={{ fontSize: 'var(--text-subhead)' }}>
                        {meta.label}
                      </span>
                      <span
                        className="shrink-0 font-medium"
                        style={{ fontSize: 'var(--text-caption)', color: statusColor }}
                      >
                        {meta.statusLabel}
                      </span>
                    </div>
                    <div
                      className="flex items-center justify-between gap-2"
                      style={{
                        fontSize: 'var(--text-caption)',
                        color: 'var(--apple-label-tertiary)',
                      }}
                    >
                      <span className="truncate">{meta.defaultDisplay}</span>
                      {safeHref && (
                        <a
                          href={safeHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex shrink-0 items-center gap-0.5"
                          aria-label={`${meta.label} 원문`}
                        >
                          법령
                          <ExternalLink size={11} strokeWidth={1.5} aria-hidden="true" />
                        </a>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>

            <div className="card overflow-hidden">
              <button
                type="button"
                aria-expanded={historyOpen}
                onClick={() => setHistoryOpen((v) => !v)}
                className="apple-pressable flex w-full items-center justify-between border-0 bg-transparent px-4 py-3.5 text-left"
                style={{ color: 'var(--apple-label-primary)' }}
              >
                <span className="font-medium" style={{ fontSize: 'var(--text-subhead)' }}>
                  버전 이력
                </span>
                <span className="flex items-center gap-1.5">
                  <span
                    className="numeric"
                    style={{
                      fontSize: 'var(--text-caption)',
                      color: 'var(--apple-label-tertiary)',
                    }}
                  >
                    {ruleHistory.length}건
                  </span>
                  {historyOpen ? (
                    <ChevronUp
                      size={16}
                      strokeWidth={1.75}
                      style={{ color: 'var(--apple-label-tertiary)' }}
                      aria-hidden="true"
                    />
                  ) : (
                    <ChevronDown
                      size={16}
                      strokeWidth={1.75}
                      style={{ color: 'var(--apple-label-tertiary)' }}
                      aria-hidden="true"
                    />
                  )}
                </span>
              </button>

              {historyOpen && (
                <div
                  className="px-4 pb-3"
                  style={{ borderTop: '1px solid var(--apple-separator)' }}
                >
                  {ruleHistory.length === 0 ? (
                    <p
                      className="m-0 py-3"
                      style={{
                        fontSize: 'var(--text-caption)',
                        color: 'var(--apple-label-tertiary)',
                      }}
                    >
                      이전 이력이 없습니다.
                    </p>
                  ) : (
                    <ul className="m-0 flex list-none flex-col p-0">
                      {ruleHistory.map((item, idx) => {
                        const diff = buildDiffFromVersion(item);
                        const diffCount = Object.keys(diff).length;
                        return (
                          <li
                            key={`${item.version}-${idx}`}
                            className="flex items-center justify-between gap-2 py-2.5"
                            style={{
                              borderTop: idx === 0 ? 'none' : '1px solid var(--apple-separator)',
                            }}
                          >
                            <div className="min-w-0">
                              <p
                                className="m-0 font-semibold"
                                style={{ fontSize: 'var(--text-subhead)' }}
                              >
                                {item.version}
                              </p>
                              <p
                                className="numeric m-0"
                                style={{
                                  fontSize: 'var(--text-caption)',
                                  color: 'var(--apple-label-tertiary)',
                                  textAlign: 'left',
                                }}
                              >
                                {formatKstShort(item.updatedAt)} · 차이 {diffCount}건
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={isOfflineReadOnly || diffCount === 0}
                              onClick={() =>
                                setPendingPatch({
                                  title: `${item.version} 복원`,
                                  nextVersion: buildNextRuleVersion(ruleConfig.version),
                                  patch: diff,
                                })
                              }
                              className="apple-btn-secondary apple-pressable flex shrink-0 items-center gap-1 px-3"
                              style={{
                                minHeight: 'var(--touch-min)',
                                fontSize: 'var(--text-caption)',
                              }}
                            >
                              <RotateCcw size={13} strokeWidth={1.5} aria-hidden="true" />
                              복원
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </SheetDialog>
  );
}
