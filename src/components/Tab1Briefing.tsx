import { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  Sparkles,
  TrendingDown,
  X,
} from 'lucide-react';
import { evaluateUpgradeAffordability } from '../engine/taxAndLoanEngine';
import type {
  ActivityLogItem,
  AssetProfile,
  ChecklistItem,
  DeltaBriefingSummary,
  ListingItem,
  LoanSimulationConfig,
  PermitDocItem,
  PolicyAlert,
  RuleConfig,
  SyncStatusItem,
  TimelineDates,
} from '../types/domain';
import { isGodeok74Listing, resolveBaselinePrices } from '../utils/baselinePrices';
import { isForeonComplex, isInAreaBand } from '../domain/schema';
import {
  copyTextToClipboard,
  formatCompactEok,
  formatKstShort,
  formatManwonShort,
  formatRelativeKst,
  formatSignedManwon,
  formatSpouseName,
  getBorrowerShortLabel,
  getSyncRecoveryGuide,
  getSyncSourceLabel,
  getSyncStatusLabel,
  getVerdictMeta,
  nowKstIso,
} from '../utils/format';
import { triggerHaptic } from '../utils/haptics';
import { evaluateTimelineDeadlines } from '../utils/timeline';
import {
  buildNaturalBriefingSentence,
  computeKpiDeltas,
  loadAndRotateKpiSnapshot,
  pickTodayOneThing,
  type PreferredUnit,
  type ViewDensity,
} from '../utils/userComfort';
import { TermTooltip } from './shared/TermTooltip';

type DealFilterKey = 'ALL' | 'GODEOK_74' | 'FOREON_59' | 'FOREON_84';

interface Tab1BriefingProps {
  assetProfile: AssetProfile;
  loanConfig: LoanSimulationConfig;
  ruleConfig: RuleConfig;
  listings: ListingItem[];
  syncStatus: SyncStatusItem[];
  deltaBriefing: DeltaBriefingSummary;
  timelineDates: TimelineDates;
  checklist?: ChecklistItem[];
  docBoard?: PermitDocItem[];
  policyAlerts?: PolicyAlert[];
  currentUserHash?: string;
  preferredUnit?: PreferredUnit;
  viewDensity?: ViewDensity;
  recentSpouseActivity?: {
    log: ActivityLogItem;
    actorName: string;
    summary: string;
    targetTab: 'briefing' | 'listings' | 'simulator' | 'execution';
  } | null;
  briefingCheckedMeta?: { checkedBy: string; checkedAtKst: string } | null;
  manualForeon59Manwon: number;
  manualForeon84Manwon: number;
  isOfflineReadOnly: boolean;
  onAcknowledgeBriefing: () => Promise<void>;
  onGoToSimulator: (unit?: 'FOREON_59' | 'FOREON_84') => void;
  onApplyToSimulator?: (listing: ListingItem) => void;
  onGoToListings?: () => void;
  onGoToExecution?: () => void;
  onOpenPolicyRadar: () => void;
  onChangePreferredUnit?: (unit: PreferredUnit) => void;
  onChangeViewDensity?: (density: ViewDensity) => void;
  onDismissSpouseActivity?: (activityId: number) => void;
  onJumpToTab?: (tab: 'briefing' | 'listings' | 'simulator' | 'execution') => void;
  onNotifyToast?: (msg: string, severity?: 'success' | 'info' | 'warning') => void;
}

export function Tab1Briefing({
  assetProfile,
  loanConfig,
  ruleConfig,
  listings,
  syncStatus,
  deltaBriefing,
  timelineDates,
  checklist,
  docBoard,
  policyAlerts,
  currentUserHash,
  preferredUnit = 'ALL',
  viewDensity = 'detailed',
  recentSpouseActivity,
  briefingCheckedMeta,
  manualForeon59Manwon,
  manualForeon84Manwon,
  isOfflineReadOnly,
  onAcknowledgeBriefing,
  onGoToSimulator,
  onApplyToSimulator,
  onGoToListings,
  onGoToExecution,
  onOpenPolicyRadar,
  onChangePreferredUnit,
  onChangeViewDensity,
  onDismissSpouseActivity,
  onJumpToTab,
  onNotifyToast,
}: Tab1BriefingProps) {
  const [syncExpanded, setSyncExpanded] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [showAllDeals, setShowAllDeals] = useState(false);
  const [dealFilter, setDealFilter] = useState<DealFilterKey>('ALL');
  const [detailUnit, setDetailUnit] = useState<'59' | '84'>('59');
  const [briefingSaving, setBriefingSaving] = useState(false);

  const realDeals = useMemo(() => {
    return listings
      .filter((l) => l.dataSource === 'MOLIT_OFFICIAL' && l.priceManwon > 0)
      .sort((a, b) =>
        String(b.dealOrAskingDate ?? b.observedAtKst ?? '').localeCompare(
          String(a.dealOrAskingDate ?? a.observedAtKst ?? '')
        )
      );
  }, [listings]);

  const filteredRealDeals = useMemo(() => {
    return realDeals.filter((d) => {
      if (dealFilter === 'ALL') return true;
      if (dealFilter === 'GODEOK_74') return isGodeok74Listing(d);
      if (dealFilter === 'FOREON_59') return isForeonComplex(d.complex) && isInAreaBand(d.areaM2, 'A59');
      if (dealFilter === 'FOREON_84') return isForeonComplex(d.complex) && isInAreaBand(d.areaM2, 'A84');
      return true;
    });
  }, [realDeals, dealFilter]);

  const issueItems = useMemo(() => syncStatus.filter((s) => s.status !== 'OK'), [syncStatus]);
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

  const timelineEval = useMemo(
    () => evaluateTimelineDeadlines(timelineDates, ruleConfig.tempTwoHouseDisposalYearsRegulated),
    [timelineDates, ruleConfig.tempTwoHouseDisposalYearsRegulated]
  );

  const nearestDeadline = useMemo(() => {
    const dated = timelineEval.items.filter((i) => i.dDay !== null);
    if (dated.length === 0) return null;
    return [...dated].sort((a, b) => (a.dDay ?? 9999) - (b.dDay ?? 9999))[0];
  }, [timelineEval.items]);

  const coupleMonthlyIncomeManwon = useMemo(
    () => (assetProfile.husbandIncomeManwon + assetProfile.wifeIncomeManwon) / 12,
    [assetProfile.husbandIncomeManwon, assetProfile.wifeIncomeManwon]
  );

  const handleAckClick = async () => {
    setBriefingSaving(true);
    try {
      await onAcknowledgeBriefing();
    } finally {
      setBriefingSaving(false);
    }
  };

  // #68 카카오톡 공유용 부부 브리핑 요약 텍스트 복사
  const handleCopyKakaoBriefing = async () => {
    const lines = [
      `[고덕→포레온 갈아타기 현황 브리핑]`,
      `• 고덕 74 매도 기준: ${prices.godeokSellManwon > 0 ? formatCompactEok(prices.godeokSellManwon) : '미입력'}`,
      `• 포레온 59㎡ (${prices.foreon59BuyManwon > 0 ? formatCompactEok(prices.foreon59BuyManwon) : '—'}): ${getVerdictMeta(eval59.verdict).label} / 과부족 ${formatCompactEok(eval59.surplusOrShortfallManwon, true)} / 월 ${formatManwonShort(eval59.actualMonthlyPaymentManwon)}`,
      `• 포레온 84㎡ (${prices.foreon84BuyManwon > 0 ? formatCompactEok(prices.foreon84BuyManwon) : '—'}): ${getVerdictMeta(eval84.verdict).label} / 과부족 ${formatCompactEok(eval84.surplusOrShortfallManwon, true)} / 월 ${formatManwonShort(eval84.actualMonthlyPaymentManwon)}`,
      deltaBriefing.headlines[0] ? `• 최근 변동: ${deltaBriefing.headlines[0]}` : '',
    ].filter(Boolean);

    const ok = await copyTextToClipboard(lines.join('\n'));
    triggerHaptic(ok ? 'success' : 'warning');
    onNotifyToast?.(
      ok ? '카카오톡 공유용 브리핑 요약을 복사했습니다.' : '클립보드 복사에 실패했습니다.',
      ok ? 'success' : 'warning'
    );
  };

  const activeEval = detailUnit === '59' ? eval59 : eval84;
  const activePrice = detailUnit === '59' ? prices.foreon59BuyManwon : prices.foreon84BuyManwon;
  const verdict59 = getVerdictMeta(eval59.verdict);
  const verdict84 = getVerdictMeta(eval84.verdict);

  // #1 자연어 1줄 브리핑
  const naturalSummary = useMemo(
    () =>
      buildNaturalBriefingSentence({
        preferredUnit,
        surplus59Manwon: eval59.surplusOrShortfallManwon,
        surplus84Manwon: eval84.surplusOrShortfallManwon,
        deltaBriefing,
      }),
    [preferredUnit, eval59.surplusOrShortfallManwon, eval84.surplusOrShortfallManwon, deltaBriefing]
  );

  // #4 어제/이전 세션 대비 변화량
  const kpiDeltas = useMemo(() => {
    const todayKey = nowKstIso().slice(0, 10);
    const curr = {
      godeokSellManwon: prices.godeokSellManwon,
      foreon59BuyManwon: prices.foreon59BuyManwon,
      foreon84BuyManwon: prices.foreon84BuyManwon,
      surplus59Manwon: eval59.surplusOrShortfallManwon,
      surplus84Manwon: eval84.surplusOrShortfallManwon,
    };
    const prev = loadAndRotateKpiSnapshot(todayKey, curr);
    return computeKpiDeltas(prev, curr);
  }, [
    prices.godeokSellManwon,
    prices.foreon59BuyManwon,
    prices.foreon84BuyManwon,
    eval59.surplusOrShortfallManwon,
    eval84.surplusOrShortfallManwon,
  ]);

  // #7 오늘 챙길 한 가지
  const todayOneThing = useMemo(
    () =>
      pickTodayOneThing({
        timelineDates,
        checklist,
        docBoard,
        policyAlerts,
        deltaBriefing,
        currentUserHash,
      }),
    [timelineDates, checklist, docBoard, policyAlerts, deltaBriefing, currentUserHash]
  );

  const isSimpleMode = viewDensity === 'simple';

  const verdictColor = (v: 'PASS' | 'CONDITIONAL' | 'FAIL') =>
    v === 'PASS'
      ? 'var(--apple-green-text)'
      : v === 'CONDITIONAL'
        ? 'var(--apple-orange-text)'
        : 'var(--apple-red-text)';

  return (
    <div className="flex w-full min-w-0 flex-col gap-5">
      {/* #26 배우자 최근 변경 1줄 안내 배너 */}
      {recentSpouseActivity && (
        <div
          role="region"
          aria-label="배우자 최근 변경 안내"
          className="card flex items-center justify-between gap-2 px-3.5 py-2.5"
          style={{
            background: 'var(--apple-blue-tint)',
            borderColor: 'color-mix(in srgb, var(--apple-blue) 28%, transparent)',
          }}
        >
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              onDismissSpouseActivity?.(recentSpouseActivity.log.id);
              onJumpToTab?.(recentSpouseActivity.targetTab);
            }}
            className="apple-pressable flex min-w-0 flex-1 items-center gap-2 border-0 bg-transparent p-0 text-left"
            style={{
              minHeight: 'var(--touch-min)',
              color: 'var(--apple-label-primary)',
            }}
          >
            <Sparkles
              size={15}
              strokeWidth={1.75}
              className="shrink-0"
              style={{ color: 'var(--apple-blue-text)' }}
              aria-hidden="true"
            />
            <span className="truncate" style={{ fontSize: 'var(--text-caption)' }}>
              <strong>{recentSpouseActivity.actorName}</strong>님이{' '}
              {formatRelativeKst(recentSpouseActivity.log.createdAtKst)}{' '}
              ‘{recentSpouseActivity.summary}’
            </span>
          </button>
          <button
            type="button"
            aria-label="알림 닫기"
            onClick={() => onDismissSpouseActivity?.(recentSpouseActivity.log.id)}
            className="apple-pressable inline-flex shrink-0 items-center justify-center rounded-full border-0 bg-transparent"
            style={{
              minWidth: 'var(--touch-min)',
              minHeight: 'var(--touch-min)',
              color: 'var(--apple-label-secondary)',
            }}
          >
            <X size={15} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      )}

      {/* #2 주력 평형 고정 + #3 간단히/자세히 보기 바 */}
      {(onChangePreferredUnit || onChangeViewDensity) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {onChangePreferredUnit && (
            <div
              role="tablist"
              aria-label="주력 평형 선택"
              className="inline-flex items-center gap-1 rounded-[0.625rem] p-[3px]"
              style={{ background: 'var(--apple-bg-tertiary)' }}
            >
              {(
                [
                  { id: 'ALL', label: '함께' },
                  { id: 'FOREON_59', label: '59㎡ 집중' },
                  { id: 'FOREON_84', label: '84㎡ 집중' },
                ] as const
              ).map((u) => {
                const active = preferredUnit === u.id;
                return (
                  <button
                    key={u.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      triggerHaptic('light');
                      onChangePreferredUnit(u.id);
                    }}
                    className="apple-pressable rounded-[0.4375rem] border-0 px-2.5 font-semibold"
                    style={{
                      minHeight: 'var(--touch-min)',
                      fontSize: 'var(--text-caption)',
                      background: active ? 'var(--apple-bg-secondary)' : 'transparent',
                      color: active
                        ? 'var(--apple-label-primary)'
                        : 'var(--apple-label-secondary)',
                      boxShadow: active ? 'var(--shadow-card)' : 'none',
                    }}
                  >
                    {u.label}
                  </button>
                );
              })}
            </div>
          )}

          {onChangeViewDensity && (
            <div
              role="tablist"
              aria-label="보기 밀도 선택"
              className="inline-flex items-center gap-1 rounded-[0.625rem] p-[3px]"
              style={{ background: 'var(--apple-bg-tertiary)' }}
            >
              {(
                [
                  { id: 'simple', label: '간단히' },
                  { id: 'detailed', label: '자세히' },
                ] as const
              ).map((d) => {
                const active = viewDensity === d.id;
                return (
                  <button
                    key={d.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      triggerHaptic('light');
                      onChangeViewDensity(d.id);
                    }}
                    className="apple-pressable rounded-[0.4375rem] border-0 px-2.5 font-semibold"
                    style={{
                      minHeight: 'var(--touch-min)',
                      fontSize: 'var(--text-caption)',
                      background: active ? 'var(--apple-bg-secondary)' : 'transparent',
                      color: active
                        ? 'var(--apple-label-primary)'
                        : 'var(--apple-label-secondary)',
                      boxShadow: active ? 'var(--shadow-card)' : 'none',
                    }}
                  >
                    {d.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 1. 초슬림 수집 상태 한 줄 (#28 복구 가이드 + 매물 탭 바로가기 포함) */}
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
          <div className="card mt-1.5 overflow-hidden px-4 pb-3">
            <ul className="m-0 flex list-none flex-col p-0">
              {syncStatus.map((item, idx) => {
                const isOk = item.status === 'OK';
                return (
                  <li
                    key={item.source}
                    className="flex flex-col gap-1 py-2.5"
                    style={{ borderTop: idx === 0 ? 'none' : '1px solid var(--apple-separator)' }}
                  >
                    <div className="flex items-center justify-between gap-3">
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
                    </div>
                    {!isOk && (
                      <p
                        className="m-0"
                        style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}
                      >
                        {getSyncRecoveryGuide(item.status)}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
            {hasSyncIssues && onGoToListings && (
              <div className="pt-2" style={{ borderTop: '1px solid var(--apple-separator)' }}>
                <button
                  type="button"
                  onClick={onGoToListings}
                  className="apple-btn-secondary apple-pressable w-full"
                  style={{ fontSize: 'var(--text-caption)' }}
                >
                  매물 탭에서 직접 호가·실거래 등록하기
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 데스크톱 2컬럼 레이아웃 (#17) */}
      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-12 lg:items-start lg:gap-5">
        <div className="flex flex-col gap-5 lg:col-span-7">
          {/* 2. 핵심 포컬 앵커: 59㎡ 대 84㎡ 비교 (#21 탭 점프, #22 자금 스택바, #23 월소득 대비 부담률 + DSR, #24 변동 배지) */}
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
                onClick={() => onGoToSimulator('FOREON_84')}
                className="apple-btn-primary apple-pressable flex w-full items-center justify-center gap-1.5 px-4"
                style={{ fontSize: 'var(--text-body)' }}
              >
                <span>입력 시작</span>
                <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
              </button>
            </section>
          ) : (
            <>
            <section className="card overflow-hidden" aria-label="포레온 59㎡ 대 84㎡ 핵심 비교">
              {/* #1 자연어 1줄 브리핑 */}
              <div
                className="px-4 py-3"
                style={{
                  borderBottom: '1px solid var(--apple-separator)',
                  background: 'var(--apple-bg-elevated-secondary)',
                }}
              >
                <p
                  className="m-0 font-medium leading-relaxed"
                  style={{
                    fontSize: 'var(--text-subhead)',
                    color: 'var(--apple-label-primary)',
                  }}
                >
                  {naturalSummary}
                </p>
              </div>

              <div
                className={`grid ${
                  preferredUnit === 'ALL' ? 'grid-cols-2' : 'grid-cols-1'
                }`}
              >
                {(
                  [
                    {
                      unit: '59㎡',
                      unitKey: 'FOREON_59' as const,
                      price: prices.foreon59BuyManwon,
                      ev: eval59,
                      verdict: verdict59,
                      priceDelta: kpiDeltas.foreon59Delta,
                      surplusDelta: kpiDeltas.surplus59Delta,
                    },
                    {
                      unit: '84㎡',
                      unitKey: 'FOREON_84' as const,
                      price: prices.foreon84BuyManwon,
                      ev: eval84,
                      verdict: verdict84,
                      priceDelta: kpiDeltas.foreon84Delta,
                      surplusDelta: kpiDeltas.surplus84Delta,
                    },
                  ] as const
                )
                  .filter((col) => preferredUnit === 'ALL' || preferredUnit === col.unitKey)
                  .map((col, idx) => {
                  const netEquityManwon = Math.max(
                    0,
                    prices.godeokSellManwon - assetProfile.existingMortgageManwon
                  );
                  const totalAvail = Math.max(1, col.ev.totalRequiredManwon);
                  const equityPct = Math.min(100, Math.max(0, (netEquityManwon / totalAvail) * 100));
                  const cashPct = Math.min(100 - equityPct, Math.max(0, (assetProfile.cashManwon / totalAvail) * 100));
                  const loanPct = Math.min(
                    100 - equityPct - cashPct,
                    Math.max(0, ((col.ev.usedMortgageManwon + col.ev.usedCreditManwon) / totalAvail) * 100)
                  );
                  const monthlyBurdenPct =
                    coupleMonthlyIncomeManwon > 0
                      ? Math.round((col.ev.actualMonthlyPaymentManwon / coupleMonthlyIncomeManwon) * 100)
                      : 0;
                  const dsrPct = col.ev.optimalBorrowerStrategy.mortgageBorrowerDsrPct;

                  return (
                    <button
                      key={col.unit}
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        onGoToSimulator(col.unitKey);
                      }}
                      className="apple-pressable flex flex-col gap-1.5 border-0 bg-transparent p-4 text-left"
                      style={{
                        borderLeft: idx === 1 ? '1px solid var(--apple-separator)' : 'none',
                        color: 'var(--apple-label-primary)',
                      }}
                      aria-label={`포레온 ${col.unit} 시뮬레이터로 바로 이동`}
                    >
                      <div className="flex w-full items-center justify-between gap-1">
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

                      <div className="flex items-baseline gap-1.5">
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
                        {deltaBriefing.priceDropCount > 0 && idx === 0 && (
                          <span
                            className="apple-pill-green inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-semibold"
                            style={{ fontSize: '0.625rem' }}
                          >
                            <TrendingDown size={10} aria-hidden="true" />
                            인하 {deltaBriefing.priceDropCount}
                          </span>
                        )}
                        {col.priceDelta !== 0 && (
                          <span
                            className="numeric rounded-full px-1.5 py-0.5 font-semibold"
                            style={{
                              fontSize: '0.625rem',
                              background:
                                col.priceDelta < 0
                                  ? 'var(--apple-green-tint)'
                                  : 'var(--apple-red-tint)',
                              color:
                                col.priceDelta < 0
                                  ? 'var(--apple-green-text)'
                                  : 'var(--apple-red-text)',
                            }}
                          >
                            {col.priceDelta < 0 ? '▼' : '▲'} {formatManwonShort(Math.abs(col.priceDelta))}
                          </span>
                        )}
                      </div>

                      {/* #22 자금 조달 구성 스택 바 (자세히 보기 모드에서만 표시) */}
                      {!isSimpleMode && col.price > 0 && (
                        <div className="mt-1 flex w-full flex-col gap-1">
                          <div
                            className="flex h-2 w-full overflow-hidden rounded-full"
                            style={{ background: 'var(--apple-bg-tertiary)' }}
                            aria-label={`자금 구성: 순자산 ${Math.round(equityPct)}%, 현금 ${Math.round(cashPct)}%, 대출 ${Math.round(loanPct)}%`}
                          >
                            <span style={{ width: `${equityPct}%`, background: 'var(--apple-blue)' }} />
                            <span style={{ width: `${cashPct}%`, background: 'var(--apple-green-graphic)' }} />
                            <span style={{ width: `${loanPct}%`, background: 'var(--apple-orange-graphic)' }} />
                          </div>
                        </div>
                      )}

                      <div
                        className="mt-1 flex w-full flex-col gap-1 pt-2"
                        style={{
                          borderTop: '1px solid var(--apple-separator)',
                          fontSize: 'var(--text-caption)',
                        }}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span style={{ color: 'var(--apple-label-tertiary)' }}>과부족</span>
                          <span className="inline-flex items-center gap-1">
                            {col.surplusDelta !== 0 && (
                              <span
                                className="numeric font-semibold"
                                style={{
                                  fontSize: '0.625rem',
                                  color:
                                    col.surplusDelta > 0
                                      ? 'var(--apple-green-text)'
                                      : 'var(--apple-red-text)',
                                }}
                              >
                                {col.surplusDelta > 0 ? '▲' : '▼'}
                              </span>
                            )}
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
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-1">
                          <span style={{ color: 'var(--apple-label-tertiary)' }}>월 납입</span>
                          <span className="numeric font-medium">
                            {col.price > 0 ? formatManwonShort(col.ev.actualMonthlyPaymentManwon) : '—'}
                          </span>
                        </div>
                        {/* #23 월소득 대비 원리금 부담률 + DSR (자세히 모드) */}
                        {!isSimpleMode && col.price > 0 && (
                          <div className="flex items-center justify-between gap-1">
                            <span
                              className="inline-flex items-center gap-0.5"
                              style={{ color: 'var(--apple-label-tertiary)' }}
                            >
                              소득부담 · DSR
                              <TermTooltip termKey="STRESS_DSR" />
                            </span>
                            <span
                              className="numeric font-medium"
                              style={{
                                color:
                                  dsrPct > ruleConfig.dsrBankLimitPct
                                    ? 'var(--apple-red-text)'
                                    : monthlyBurdenPct > 40
                                      ? 'var(--apple-orange-text)'
                                      : 'var(--apple-label-secondary)',
                              }}
                            >
                              {monthlyBurdenPct}% · {dsrPct.toFixed(1)}%
                            </span>
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* 범례 + 하단 바 */}
              <div
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-2"
                style={{
                  borderTop: '1px solid var(--apple-separator)',
                  fontSize: 'var(--text-caption)',
                  color: 'var(--apple-label-tertiary)',
                }}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span>
                    고덕 74 {prices.godeokSellManwon > 0 ? formatCompactEok(prices.godeokSellManwon) : '미입력'}
                  </span>
                  <span className="hidden sm:inline-flex items-center gap-1.5">
                    <span className="inline-block h-2 w-2 rounded-full" style={{ background: 'var(--apple-blue)' }} />
                    순자산
                    <span className="inline-block h-2 w-2 rounded-full" style={{ background: 'var(--apple-green-graphic)' }} />
                    현금
                    <span className="inline-block h-2 w-2 rounded-full" style={{ background: 'var(--apple-orange-graphic)' }} />
                    대출
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => void handleCopyKakaoBriefing()}
                    aria-label="카카오톡 요약 복사"
                    title="카카오톡 요약 복사"
                    className="apple-pressable flex items-center gap-1 border-0 bg-transparent px-1.5 font-medium"
                    style={{
                      minHeight: 'var(--touch-min)',
                      fontSize: 'var(--text-caption)',
                      color: 'var(--apple-label-secondary)',
                    }}
                  >
                    <Copy size={13} strokeWidth={1.75} aria-hidden="true" />
                    <span>공유 복사</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onGoToSimulator(preferredUnit === 'FOREON_59' ? 'FOREON_59' : 'FOREON_84')
                    }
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
              </div>
            </section>

            {/* #7 오늘 챙길 한 가지 카드 */}
            <section
              className="card overflow-hidden"
              aria-label="오늘 챙길 한 가지"
              style={{
                borderLeft:
                  todayOneThing.urgency === 'urgent'
                    ? '3px solid var(--apple-red)'
                    : todayOneThing.urgency === 'normal'
                      ? '3px solid var(--apple-blue)'
                      : '3px solid var(--apple-green)',
              }}
            >
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  if (todayOneThing.target === 'policy') {
                    onOpenPolicyRadar();
                  } else if (todayOneThing.target === 'simulator') {
                    onGoToSimulator(preferredUnit === 'FOREON_59' ? 'FOREON_59' : 'FOREON_84');
                  } else if (todayOneThing.target === 'listings') {
                    if (onGoToListings) onGoToListings();
                    else onJumpToTab?.('listings');
                  } else {
                    if (onGoToExecution) onGoToExecution();
                    else onJumpToTab?.('execution');
                  }
                }}
                className="apple-pressable flex w-full items-center justify-between gap-3 border-0 bg-transparent px-4 py-3 text-left"
                style={{ minHeight: 'var(--touch-min)', color: 'var(--apple-label-primary)' }}
              >
                <div className="min-w-0 flex-1">
                  <div className="mb-0.5 flex items-center gap-1.5">
                    <span
                      className="rounded-full px-2 py-0.5 font-semibold"
                      style={{
                        fontSize: '0.6875rem',
                        background:
                          todayOneThing.urgency === 'urgent'
                            ? 'var(--apple-red-tint)'
                            : todayOneThing.urgency === 'normal'
                              ? 'var(--apple-blue-tint)'
                              : 'var(--apple-green-tint)',
                        color:
                          todayOneThing.urgency === 'urgent'
                            ? 'var(--apple-red-text)'
                            : todayOneThing.urgency === 'normal'
                              ? 'var(--apple-blue-text)'
                              : 'var(--apple-green-text)',
                      }}
                    >
                      오늘 챙길 한 가지
                    </span>
                  </div>
                  <p
                    className="m-0 font-semibold"
                    style={{ fontSize: 'var(--text-subhead)', color: 'var(--apple-label-primary)' }}
                  >
                    {todayOneThing.title}
                  </p>
                  <p
                    className="m-0 mt-0.5"
                    style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}
                  >
                    {todayOneThing.subtitle}
                  </p>
                </div>
                <span
                  className="inline-flex shrink-0 items-center gap-0.5 font-semibold"
                  style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-blue-text)' }}
                >
                  {todayOneThing.actionLabel}
                  <ChevronRight size={14} strokeWidth={1.75} aria-hidden="true" />
                </span>
              </button>
            </section>
            </>
          )}

          {/* #25 핵심 일정 D-Day & 타임라인 충돌 요약 위젯 */}
          <section className="card overflow-hidden" aria-label="핵심 일정 D-Day 요약">
            <button
              type="button"
              onClick={onGoToExecution}
              className="apple-pressable flex w-full items-center justify-between gap-3 border-0 bg-transparent px-4 py-3 text-left"
              style={{ color: 'var(--apple-label-primary)' }}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                  style={{
                    background:
                      timelineEval.conflicts.length > 0
                        ? 'var(--apple-red-tint)'
                        : 'var(--apple-blue-tint)',
                    color:
                      timelineEval.conflicts.length > 0
                        ? 'var(--apple-red-text)'
                        : 'var(--apple-blue-text)',
                  }}
                >
                  {timelineEval.conflicts.length > 0 ? (
                    <AlertTriangle size={18} strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    <CalendarClock size={18} strokeWidth={1.75} aria-hidden="true" />
                  )}
                </span>
                <div className="min-w-0">
                  <p className="m-0 truncate font-semibold" style={{ fontSize: 'var(--text-subhead)' }}>
                    {timelineEval.conflicts.length > 0
                      ? `일정 충돌 경고 ${timelineEval.conflicts.length}건`
                      : nearestDeadline
                        ? `${nearestDeadline.title} · ${
                            nearestDeadline.dDay! < 0
                              ? `D+${Math.abs(nearestDeadline.dDay!)}`
                              : `D-${nearestDeadline.dDay}`
                          }`
                        : '핵심 일정(허가·잔금) 미등록'}
                  </p>
                  <p
                    className="m-0 truncate"
                    style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}
                  >
                    {timelineEval.conflicts.length > 0
                      ? timelineEval.conflicts[0].message
                      : nearestDeadline?.dueDateIso
                        ? `기한 ${nearestDeadline.dueDateIso} · 실행 탭에서 전체 일정 관리`
                        : '실행 탭에서 잔금·허가일을 입력하면 4대 법정 기한을 자동 계산합니다.'}
                  </p>
                </div>
              </div>
              <ChevronRight size={16} strokeWidth={1.75} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
            </button>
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
                  className="apple-segmented mb-3 grid-cols-2"
                >
                  <span
                    className="apple-segmented-thumb"
                    style={{
                      width: 'calc(50% - 0.25rem)',
                      transform: detailUnit === '84' ? 'translateX(100%)' : 'translateX(0)',
                    }}
                    aria-hidden="true"
                  />
                  {(['59', '84'] as const).map((unit) => {
                    const selected = detailUnit === unit;
                    return (
                      <button
                        key={unit}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        onClick={() => setDetailUnit(unit)}
                        className="relative z-10 rounded-[0.5rem] border-0 bg-transparent font-semibold"
                        style={{
                          minHeight: 'var(--touch-min)',
                          fontSize: 'var(--text-caption)',
                          color: selected ? 'var(--apple-label-primary)' : 'var(--apple-label-secondary)',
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
                      {
                        label: '중개보수 합계',
                        value: formatManwonShort(
                          activeEval.breakdown.sellBrokerageManwon + activeEval.breakdown.buyBrokerageManwon
                        ),
                      },
                      {
                        label: '등기·이사·인테리어',
                        value: formatManwonShort(
                          activeEval.breakdown.registrationFeeManwon +
                            activeEval.breakdown.movingAndStorageManwon +
                            activeEval.breakdown.interiorReserveManwon
                        ),
                      },
                      { label: '대출 전략', value: getBorrowerShortLabel(activeEval.optimalBorrowerStrategy.strategy) },
                      {
                        label: '주담대 / 신용',
                        value: `${formatCompactEok(activeEval.usedMortgageManwon)} / ${formatCompactEok(activeEval.usedCreditManwon)}`,
                      },
                      {
                        label: '총 소요 / 가용',
                        value: `${formatCompactEok(activeEval.totalRequiredManwon)} / ${formatCompactEok(activeEval.maxAvailableManwon)}`,
                      },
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

        {/* 오른쪽 컬럼 (데스크톱에서 sticky 사이드) */}
        <div className="flex flex-col gap-5 lg:col-span-5 lg:sticky lg:top-16">
          {/* 3. 간결한 변동 요약 · 정책 링크 + #26 실거래 필터/탭 대입 + #27 확인 상태 배지 */}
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

              {/* #27 부부 브리핑 확인 상태 배지 */}
              {briefingCheckedMeta && (
                <div
                  className="mt-2 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-medium"
                  style={{
                    background: 'var(--apple-green-tint)',
                    color: 'var(--apple-green-text)',
                    fontSize: 'var(--text-caption)',
                  }}
                >
                  <CheckCircle2 size={12} aria-hidden="true" />
                  <span>
                    {formatSpouseName(briefingCheckedMeta.checkedBy)} 확인 ({formatKstShort(briefingCheckedMeta.checkedAtKst)})
                  </span>
                </div>
              )}

              {/* #26 실거래 파싱 결과 + 단지 필터 칩 + 탭 시 시뮬레이션 */}
              <div className="mt-3 pt-2.5" style={{ borderTop: '1px solid var(--apple-separator)' }}>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span
                    className="font-semibold"
                    style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-primary)' }}
                  >
                    실거래 파싱 결과 ({filteredRealDeals.length}건)
                  </span>
                  {filteredRealDeals.length > 5 && (
                    <button
                      type="button"
                      onClick={() => setShowAllDeals((v) => !v)}
                      className="apple-pressable flex items-center border-0 bg-transparent px-1 font-medium"
                      style={{
                        minHeight: 'var(--touch-min)',
                        fontSize: 'var(--text-caption)',
                        color: 'var(--apple-blue-text)',
                      }}
                    >
                      {showAllDeals ? '접기' : `전체 ${filteredRealDeals.length}건`}
                    </button>
                  )}
                </div>

                {realDeals.length > 0 && (
                  <div className="apple-scroll-strip mb-2">
                    {(
                      [
                        { id: 'ALL', label: '전체' },
                        { id: 'GODEOK_74', label: '고덕74' },
                        { id: 'FOREON_59', label: '포레59' },
                        { id: 'FOREON_84', label: '포레84' },
                      ] as const
                    ).map((chip) => {
                      const active = dealFilter === chip.id;
                      return (
                        <button
                          key={chip.id}
                          type="button"
                          onClick={() => setDealFilter(chip.id)}
                          className="apple-pressable shrink-0 rounded-full border-0 px-3 font-semibold"
                          style={{
                            minHeight: '2rem',
                            fontSize: 'var(--text-caption)',
                            background: active ? 'var(--apple-blue-tint)' : 'var(--apple-bg-tertiary)',
                            color: active ? 'var(--apple-blue-text)' : 'var(--apple-label-secondary)',
                          }}
                        >
                          {chip.label}
                        </button>
                      );
                    })}
                  </div>
                )}

                {filteredRealDeals.length === 0 ? (
                  <div className="flex items-center justify-between gap-3 py-1">
                    <p
                      className="m-0"
                      style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}
                    >
                      {realDeals.length === 0
                        ? '아직 수집된 실거래 내역이 없습니다.'
                        : '선택한 단지의 실거래가 없습니다.'}
                    </p>
                    {onGoToListings && realDeals.length === 0 && (
                      <button
                        type="button"
                        onClick={onGoToListings}
                        className="apple-pressable shrink-0 rounded-lg border-0 px-2.5 font-medium"
                        style={{
                          minHeight: 'var(--touch-min)',
                          fontSize: 'var(--text-caption)',
                          background: 'var(--apple-bg-tertiary)',
                          color: 'var(--apple-blue-text)',
                        }}
                      >
                        매물 탭 이동
                      </button>
                    )}
                  </div>
                ) : (
                  <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
                    {(showAllDeals ? filteredRealDeals : filteredRealDeals.slice(0, 5)).map((deal) => {
                      const complexLabel =
                        deal.complex === 'OLYMPIC_PARK_FOREON'
                          ? '포레온'
                          : deal.complex === 'GODEOK_XI_REFERENCE'
                            ? '고덕자이(참고)'
                            : '고덕센트럴';
                      const areaLabel = deal.typeLabel?.trim() || `${Math.round(deal.areaM2)}㎡`;
                      return (
                        <li key={deal.id}>
                          <button
                            type="button"
                            onClick={() => onApplyToSimulator?.(deal)}
                            className="apple-pressable flex w-full items-center justify-between gap-2 rounded-lg border-0 bg-transparent px-1.5 py-1.5 text-left"
                            style={{ minHeight: 'var(--touch-min)', fontSize: 'var(--text-caption)' }}
                            title="탭하여 이 실거래가로 시뮬레이션"
                          >
                            <span
                              className="min-w-0 truncate"
                              style={{ color: 'var(--apple-label-secondary)' }}
                            >
                              {complexLabel} {areaLabel} · {deal.building || '-'}{' '}
                              {deal.floorInfo ? `(${deal.floorInfo})` : ''}
                            </span>
                            <span className="flex shrink-0 items-center gap-1.5">
                              {deal.dealOrAskingDate && (
                                <span className="numeric" style={{ color: 'var(--apple-label-tertiary)' }}>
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
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2" style={{ borderTop: '1px solid var(--apple-separator)' }}>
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
        </div>
      </div>
    </div>
  );
}
