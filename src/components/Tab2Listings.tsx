import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  ExternalLink,
  GitCompareArrows,
  MapPin,
  Plus,
  Search,
  SlidersHorizontal,
  Star,
  X,
} from 'lucide-react';
import { type AreaBandKey, isForeonComplex, isInAreaBand } from '../domain/schema';
import { evaluateUpgradeAffordability } from '../engine/taxAndLoanEngine';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import type { CreateListingInput } from '../ports';
import { parseListingText } from '../services/regexListingParser';
import type {
  AssetProfile,
  BenchmarkPriceItem,
  DataSource,
  DeltaBriefingSummary,
  ListingItem,
  LoanSimulationConfig,
  OccupancyStatus,
  PrimaryComplexCode,
  RuleConfig,
  SyncStatusItem,
} from '../types/domain';
import {
  computeAllListingsSummaryPrices,
  isGodeok74Listing,
  isGodeokIparkListing,
  isGodeokXiListing,
  resolveBaselinePrices,
} from '../utils/baselinePrices';
import {
  type ForeonBuildingInfo,
  lookupForeonBuildingInfo,
} from '../utils/foreonComplexMap';
import {
  formatCompactEok,
  formatKstShort,
  formatManwonShort,
  getDataSourceLabel,
  getOccupancyLabel,
  getSyncStatusLabel,
  getVerdictMeta,
  sanitizeExternalUrl,
} from '../utils/format';
import { triggerHaptic } from '../utils/haptics';
import {
  getListingSortLabel,
  LISTING_SORT_OPTIONS,
  type ListingSortKey,
  sortListings,
} from '../utils/listingSort';
import { AppleSelectMenu } from './shared/AppleSelectMenu';
import { NumericManwonInput } from './shared/NumericManwonInput';
import { SheetDialog } from './shared/SheetDialog';
import { SortMenu } from './shared/SortMenu';

type ComplexSegment = 'ALL' | 'GODEOK_74' | 'FOREON_59' | 'FOREON_84' | 'GODEOK_XI_REF';
type XiAreaSub = 'ALL' | '59' | '74' | '84';
type FloorTierFilter = 'ALL' | 'LOW' | 'MID' | 'HIGH';
type SourceFilter = 'ALL' | DataSource;

const TAB2_SESSION_KEY = 'foreon_tab2_state_v1';

interface SavedTab2Session {
  segment?: ComplexSegment;
  xiAreaSub?: XiAreaSub;
  searchQuery?: string;
  liveInOnly?: boolean;
  priceDropOnly?: boolean;
  includeInactive?: boolean;
  floorTier?: FloorTierFilter;
  minRating?: 0 | 4;
  sourceFilter?: SourceFilter;
  sortKey?: ListingSortKey;
  scrollY?: number;
}

function readTab2Session(): SavedTab2Session {
  try {
    const raw = window.sessionStorage.getItem(TAB2_SESSION_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as SavedTab2Session;
  } catch {
    return {};
  }
}

interface Tab2ListingsProps {
  assetProfile: AssetProfile;
  loanConfig: LoanSimulationConfig;
  ruleConfig: RuleConfig;
  deltaBriefing: DeltaBriefingSummary;
  listings: ListingItem[];
  syncStatus: SyncStatusItem[];
  benchmarkPrices: BenchmarkPriceItem[];
  isOfflineReadOnly: boolean;
  searchInputRef?: React.RefObject<HTMLInputElement | null>;
  onCreateListing: (input: CreateListingInput) => Promise<ListingItem | null>;
  onUpdateListing: (
    id: string,
    patch: Partial<Pick<ListingItem, 'notes' | 'rating' | 'kbAssessedPriceManwon' | 'occupancyStatus' | 'isActive'>>
  ) => Promise<void>;
  onApplyToSimulator: (listing: ListingItem) => void;
  onSaveBenchmarkPrices: (nextItems: BenchmarkPriceItem[]) => Promise<boolean>;
  onShowToast?: (
    message: string,
    options?: {
      severity?: 'info' | 'success' | 'warning' | 'error';
      actionLabel?: string;
      onAction?: () => void;
      durationMs?: number;
    }
  ) => void;
}

function getPriceDelta(item: ListingItem): { diff: number; label: string; tone: 'up' | 'down' | 'flat' } {
  const hist = item.priceHistory;
  if (!hist || hist.length < 2) {
    return { diff: 0, label: '', tone: 'flat' };
  }
  const latest = hist[hist.length - 1].priceManwon;
  const prev = hist[hist.length - 2].priceManwon;
  const diff = latest - prev;
  if (diff < 0) return { diff, label: formatManwonShort(diff), tone: 'down' };
  if (diff > 0) return { diff, label: `+${formatManwonShort(diff)}`, tone: 'up' };
  return { diff: 0, label: '', tone: 'flat' };
}

function detectFloorTier(floorInfo: string): FloorTierFilter {
  if (/고층/.test(floorInfo)) return 'HIGH';
  if (/중층/.test(floorInfo)) return 'MID';
  if (/저층/.test(floorInfo)) return 'LOW';
  const m = floorInfo.match(/(\d+)\s*층/);
  if (!m) return 'ALL';
  const f = Number(m[1]);
  if (f <= 5) return 'LOW';
  if (f <= 15) return 'MID';
  return 'HIGH';
}

// #35 개선된 스파크라인: 2개 이상부터 렌더, 최초→최신 변동률, 포인트 탭 시 가격 표시
function PriceSparkline({ item }: { item: ListingItem }) {
  const pts = item.priceHistory;
  const [selectedIdx, setSelectedIdx] = useState<number>(pts.length - 1);
  if (pts.length < 2) return null;

  const prices = pts.map((p) => p.priceManwon);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const range = Math.max(1, max - min);
  const width = 280;
  const height = 52;
  const padX = 8;
  const padY = 8;

  const coords = pts.map((p, idx) => {
    const x = padX + (idx / Math.max(1, pts.length - 1)) * (width - padX * 2);
    const y = height - padY - ((p.priceManwon - min) / range) * (height - padY * 2);
    return { x, y, pt: p };
  });

  const firstPrice = pts[0].priceManwon;
  const lastPrice = pts[pts.length - 1].priceManwon;
  const totalDiff = lastPrice - firstPrice;
  const totalPct = firstPrice > 0 ? (totalDiff / firstPrice) * 100 : 0;
  const activePoint = coords[Math.min(selectedIdx, coords.length - 1)]?.pt ?? pts[pts.length - 1];

  const pathD = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');
  const summaryText = `최근 ${pts.length}회 호가 추이: 최저 ${min.toLocaleString()}만원, 최고 ${max.toLocaleString()}만원`;

  return (
    <div className="mb-2 rounded-xl p-2.5" style={{ background: 'var(--apple-bg-elevated-secondary)' }}>
      <div className="mb-1 flex items-center justify-between gap-2" style={{ fontSize: 'var(--text-caption)' }}>
        <span style={{ color: 'var(--apple-label-secondary)' }}>
          {formatKstShort(activePoint.observedAtKst)} ·{' '}
          <strong style={{ color: 'var(--apple-label-primary)' }}>
            {formatManwonShort(activePoint.priceManwon)}
          </strong>
        </span>
        <span
          className="numeric font-semibold"
          style={{
            color:
              totalDiff < 0
                ? 'var(--apple-green-text)'
                : totalDiff > 0
                  ? 'var(--apple-red-text)'
                  : 'var(--apple-label-tertiary)',
          }}
        >
          {totalDiff === 0
            ? '변동 없음'
            : `${totalDiff > 0 ? '+' : ''}${formatManwonShort(totalDiff)} (${totalPct > 0 ? '+' : ''}${totalPct.toFixed(1)}%)`}
        </span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-12 w-full" role="img" aria-label={summaryText}>
        <path
          d={pathD}
          fill="none"
          stroke="var(--apple-blue)"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {coords.map((c, i) => (
          <circle
            key={i}
            cx={c.x}
            cy={c.y}
            r={i === selectedIdx ? 4.5 : 2.5}
            fill={i === selectedIdx ? 'var(--apple-blue)' : 'var(--apple-bg-secondary)'}
            stroke="var(--apple-blue)"
            strokeWidth="1.5"
            className="cursor-pointer"
            onClick={() => setSelectedIdx(i)}
          />
        ))}
      </svg>
      <div className="mt-0.5 flex justify-between" style={{ fontSize: '0.6875rem', color: 'var(--apple-label-tertiary)' }}>
        <span>최저 {formatCompactEok(min)}</span>
        <span>최고 {formatCompactEok(max)}</span>
      </div>
    </div>
  );
}

const OCCUPANCY_SHORT: Record<OccupancyStatus, string> = {
  VACANT: '공실',
  MOVE_OUT_AGREED: '입주 협의',
  TENANT_BLOCKED: '전세 승계',
};

const COMPLEX_SELECT_OPTIONS = [
  { value: 'OLYMPIC_PARK_FOREON' as const, label: '올림픽파크포레온' },
  { value: 'GODEOK_CENTRAL_IPARK' as const, label: '고덕센트럴아이파크' },
  { value: 'GODEOK_XI_REFERENCE' as const, label: '고덕자이 (참고)' },
];

const OCCUPANCY_SELECT_OPTIONS = [
  { value: 'VACANT' as const, label: '공실 · 즉시 입주' },
  { value: 'MOVE_OUT_AGREED' as const, label: '퇴거 협의' },
  { value: 'TENANT_BLOCKED' as const, label: '전세 승계 (실거주 불가)' },
];

export function Tab2Listings({
  assetProfile,
  loanConfig,
  ruleConfig,
  deltaBriefing,
  listings,
  syncStatus,
  benchmarkPrices,
  isOfflineReadOnly,
  searchInputRef,
  onCreateListing,
  onUpdateListing,
  onApplyToSimulator,
  onSaveBenchmarkPrices,
  onShowToast,
}: Tab2ListingsProps) {
  const initialSession = useMemo(() => readTab2Session(), []);
  const [segment, setSegment] = useState<ComplexSegment>(initialSession.segment ?? 'ALL');
  const [xiAreaSub, setXiAreaSub] = useState<XiAreaSub>(initialSession.xiAreaSub ?? 'ALL');
  const [searchQuery, setSearchQuery] = useState(initialSession.searchQuery ?? '');
  const [liveInOnly, setLiveInOnly] = useState(initialSession.liveInOnly ?? true);
  const [priceDropOnly, setPriceDropOnly] = useState(initialSession.priceDropOnly ?? false);
  const [includeInactive, setIncludeInactive] = useState(initialSession.includeInactive ?? false);
  // #33 확장 필터 상태
  const [minPriceManwon, setMinPriceManwon] = useState(0);
  const [maxPriceManwon, setMaxPriceManwon] = useState(0);
  const [floorTier, setFloorTier] = useState<FloorTierFilter>(initialSession.floorTier ?? 'ALL');
  const [minRating, setMinRating] = useState<0 | 4>(initialSession.minRating ?? 0);
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>(initialSession.sourceFilter ?? 'ALL');
  // #20 포레온 동별 단지·역·학교 팝오버
  const [buildingInfoSheet, setBuildingInfoSheet] = useState<ForeonBuildingInfo | null>(null);

  const [sortKey, setSortKey] = useState<ListingSortKey>(initialSession.sortKey ?? 'PRICE_ASC');
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [visibleCount, setVisibleCount] = useState(20);
  const [listingsExpanded, setListingsExpanded] = useState(false);
  const [selectedBinIdx, setSelectedBinIdx] = useState<number | null>(null);

  // #22 네이버 부동산 보고 돌아와도 필터·스크롤 위치 유지
  const saveSessionState = (overrideScrollY?: number) => {
    try {
      const payload: SavedTab2Session = {
        segment,
        xiAreaSub,
        searchQuery,
        liveInOnly,
        priceDropOnly,
        includeInactive,
        floorTier,
        minRating,
        sourceFilter,
        sortKey,
        scrollY: overrideScrollY ?? Math.round(window.scrollY),
      };
      window.sessionStorage.setItem(TAB2_SESSION_KEY, JSON.stringify(payload));
    } catch {
      // sessionStorage quota or private mode
    }
  };

  useEffect(() => {
    saveSessionState();
  }, [
    segment,
    xiAreaSub,
    searchQuery,
    liveInOnly,
    priceDropOnly,
    includeInactive,
    floorTier,
    minRating,
    sourceFilter,
    sortKey,
  ]);

  useEffect(() => {
    if (initialSession.scrollY && initialSession.scrollY > 0) {
      const targetY = initialSession.scrollY;
      window.requestAnimationFrame(() => {
        window.scrollTo({ top: targetY, behavior: 'auto' });
      });
    }
    const onSaveScroll = () => {
      try {
        const cur = readTab2Session();
        window.sessionStorage.setItem(
          TAB2_SESSION_KEY,
          JSON.stringify({ ...cur, scrollY: Math.round(window.scrollY) })
        );
      } catch {
        // ignore
      }
    };
    const onVisChange = () => {
      if (document.visibilityState === 'hidden') onSaveScroll();
    };
    window.addEventListener('pagehide', onSaveScroll);
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      onSaveScroll();
      window.removeEventListener('pagehide', onSaveScroll);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [initialSession.scrollY]);

  // #34 비교 모드
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareSheetOpen, setCompareSheetOpen] = useState(false);

  // 확장된 매물 편집 상태 (#29 KB시가/입주상태/활성 여부)
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});
  const [draftKbMap, setDraftKbMap] = useState<Record<string, number>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  // #39 터치 스와이프 상태
  const swipeStartRef = useRef<{ id: string; x: number; y: number } | null>(null);
  const [swipeHintId, setSwipeHintId] = useState<{ id: string; dir: 'left' | 'right' } | null>(null);

  // Add listing modal state
  const [addSheetOpen, setAddSheetOpen] = useState(false);
  const [rawText, setRawText] = useState('');
  const [parseNotes, setParseNotes] = useState<string[]>([]);
  const [formStep, setFormStep] = useState<'PASTE' | 'CONFIRM' | 'DONE'>('PASTE');
  const [formComplex, setFormComplex] = useState<PrimaryComplexCode>('OLYMPIC_PARK_FOREON');
  const [formBuilding, setFormBuilding] = useState('');
  const [formAreaM2, setFormAreaM2] = useState('59');
  const [formFloorInfo, setFormFloorInfo] = useState('');
  const [formPriceManwon, setFormPriceManwon] = useState(0);
  const [formKbManwon, setFormKbManwon] = useState(0);
  const [formOccupancy, setFormOccupancy] = useState<OccupancyStatus>('VACANT');
  const [formNotes, setFormNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ building?: string; areaM2?: string }>({});
  const [submittingNew, setSubmittingNew] = useState(false);
  const [lastCreatedItem, setLastCreatedItem] = useState<ListingItem | null>(null);
  const [lastCreatedSummary, setLastCreatedSummary] = useState<string | null>(null);

  // Benchmark collapsible state
  const [benchmarkOpen, setBenchmarkOpen] = useState(false);
  const [draftBenchmarks, setDraftBenchmarks] = useState<BenchmarkPriceItem[]>(benchmarkPrices);
  const [benchmarkDirty, setBenchmarkDirty] = useState(false);
  const [benchmarkSaving, setBenchmarkSaving] = useState(false);

  useEffect(() => {
    if (!benchmarkDirty) setDraftBenchmarks(benchmarkPrices);
  }, [benchmarkPrices, benchmarkDirty]);

  const activeFilterCount =
    (liveInOnly ? 1 : 0) +
    (priceDropOnly ? 1 : 0) +
    (includeInactive ? 1 : 0) +
    (minPriceManwon > 0 ? 1 : 0) +
    (maxPriceManwon > 0 ? 1 : 0) +
    (floorTier !== 'ALL' ? 1 : 0) +
    (minRating > 0 ? 1 : 0) +
    (sourceFilter !== 'ALL' ? 1 : 0);

  const summaryPrices = useMemo(
    () => resolveBaselinePrices({ assetProfile, deltaBriefing, listings }),
    [assetProfile, deltaBriefing, listings]
  );

  const allSummaryPrices = useMemo(() => computeAllListingsSummaryPrices(listings), [listings]);

  const topSummaryCols = [
    {
      label: '고덕 74',
      price:
        allSummaryPrices.godeok74LowestManwon > 0
          ? allSummaryPrices.godeok74LowestManwon
          : summaryPrices.godeokSellManwon,
    },
    {
      label: '포레온 59',
      price:
        allSummaryPrices.foreon59LowestManwon > 0
          ? allSummaryPrices.foreon59LowestManwon
          : summaryPrices.foreon59BuyManwon,
    },
    {
      label: '포레온 84',
      price:
        allSummaryPrices.foreon84LowestManwon > 0
          ? allSummaryPrices.foreon84LowestManwon
          : summaryPrices.foreon84BuyManwon,
    },
  ];

  // #30 세그먼트별 매물 수
  const segmentCounts = useMemo(() => {
    const activeBase = listings.filter((item) => {
      if (!includeInactive && !item.isActive) return false;
      if (liveInOnly && item.occupancyStatus === 'TENANT_BLOCKED') return false;
      return true;
    });
    const nonXi = activeBase.filter((i) => !isGodeokXiListing(i));
    return {
      ALL: nonXi.length,
      GODEOK_74: nonXi.filter((i) => isGodeok74Listing(i)).length,
      FOREON_59: nonXi.filter((i) => isForeonComplex(i.complex) && isInAreaBand(i.areaM2, 'A59')).length,
      FOREON_84: nonXi.filter((i) => isForeonComplex(i.complex) && isInAreaBand(i.areaM2, 'A84')).length,
      GODEOK_XI_REF: activeBase.filter((i) => isGodeokXiListing(i)).length,
    };
  }, [listings, includeInactive, liveInOnly]);

  const xiStats = useMemo(() => {
    const allActive = listings.filter((item) => {
      if (!isGodeokXiListing(item)) return false;
      if (!includeInactive && !item.isActive) return false;
      return true;
    });
    const filteredBase = allActive.filter((item) => {
      if (liveInOnly && item.occupancyStatus === 'TENANT_BLOCKED') return false;
      if (priceDropOnly && getPriceDelta(item).tone !== 'down') return false;
      return true;
    });
    const pickBand = (band: AreaBandKey) => {
      const group = allActive.filter((l) => isInAreaBand(l.areaM2, band));
      const validPrices = group.map((l) => l.priceManwon).filter((p) => p > 0);
      return {
        count: filteredBase.filter((l) => isInAreaBand(l.areaM2, band)).length,
        allCount: group.length,
        minPrice: validPrices.length > 0 ? Math.min(...validPrices) : 0,
      };
    };
    return {
      all: filteredBase.length,
      a59: pickBand('A59'),
      a74: pickBand('A74'),
      a84: pickBand('A84'),
    };
  }, [listings, includeInactive, liveInOnly, priceDropOnly]);

  const debouncedSearchQuery = useDebouncedValue(searchQuery, 180);

  const filteredListings = useMemo(() => {
    const q = debouncedSearchQuery.trim().toLowerCase();
    const filtered = listings.filter((item) => {
      if (!includeInactive && !item.isActive) return false;
      if (liveInOnly && item.occupancyStatus === 'TENANT_BLOCKED') return false;
      if (priceDropOnly && getPriceDelta(item).tone !== 'down') return false;
      if (minPriceManwon > 0 && item.priceManwon < minPriceManwon) return false;
      if (maxPriceManwon > 0 && item.priceManwon > maxPriceManwon) return false;
      if (floorTier !== 'ALL' && detectFloorTier(item.floorInfo) !== floorTier) return false;
      if (minRating > 0 && item.rating < minRating) return false;
      if (sourceFilter !== 'ALL' && item.dataSource !== sourceFilter) return false;

      if (q) {
        const hay = `${item.building} ${item.floorInfo} ${item.typeLabel ?? ''} ${item.notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      const isXi = isGodeokXiListing(item);
      if (segment === 'GODEOK_XI_REF') {
        if (!isXi) return false;
        if (xiAreaSub === '59') return isInAreaBand(item.areaM2, 'A59');
        if (xiAreaSub === '74') return isInAreaBand(item.areaM2, 'A74');
        if (xiAreaSub === '84') return isInAreaBand(item.areaM2, 'A84');
        return true;
      }

      if (isXi) return false;

      if (segment === 'GODEOK_74') return isGodeok74Listing(item);
      if (segment === 'FOREON_59') return isForeonComplex(item.complex) && isInAreaBand(item.areaM2, 'A59');
      if (segment === 'FOREON_84') return isForeonComplex(item.complex) && isInAreaBand(item.areaM2, 'A84');
      return true;
    });
    return sortListings(filtered, sortKey);
  }, [
    listings,
    segment,
    xiAreaSub,
    liveInOnly,
    priceDropOnly,
    includeInactive,
    minPriceManwon,
    maxPriceManwon,
    floorTier,
    minRating,
    sourceFilter,
    debouncedSearchQuery,
    sortKey,
  ]);

  // #31 포레온 매물별 실시간 진입 가능 판정 캐시
  const evalCache = useMemo(() => {
    const map = new Map<string, ReturnType<typeof evaluateUpgradeAffordability>>();
    const godeokSell = summaryPrices.godeokSellManwon;
    if (godeokSell <= 0) return map;
    for (const item of filteredListings.slice(0, visibleCount + 10)) {
      if (!isForeonComplex(item.complex) || item.priceManwon <= 0) continue;
      const is59 = isInAreaBand(item.areaM2, 'A59');
      const res = evaluateUpgradeAffordability({
        godeokSellPriceManwon: godeokSell,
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
        targetBuyPriceManwon: item.priceManwon,
        targetKbAssessedPriceManwon: item.kbAssessedPriceManwon > 0 ? item.kbAssessedPriceManwon : item.priceManwon,
        targetExclusiveAreaM2: item.areaM2,
        targetOccupancyStatus: item.occupancyStatus,
        customSellBrokerageRatePct: assetProfile.customSellBrokerageRatePct,
        customBuyBrokerageRatePct: assetProfile.customBuyBrokerageRatePct,
        registrationReserveManwon: assetProfile.registrationReserveManwon,
        movingAndStorageManwon: assetProfile.movingAndStorageManwon,
        interiorReserveManwon: is59 ? assetProfile.interiorReserve59Manwon : assetProfile.interiorReserve84Manwon,
        husbandIncomeManwon: assetProfile.husbandIncomeManwon,
        wifeIncomeManwon: assetProfile.wifeIncomeManwon,
        husbandPlannedCreditManwon: assetProfile.husbandPlannedCreditManwon,
        wifePlannedCreditManwon: assetProfile.wifePlannedCreditManwon,
        mortgageRatePct: loanConfig.mortgageRatePct,
        interestType: loanConfig.interestType,
        creditRatePct: loanConfig.creditRatePct,
        creditType: loanConfig.creditType,
        config: ruleConfig,
      });
      map.set(item.id, res);
    }
    return map;
  }, [filteredListings, visibleCount, summaryPrices.godeokSellManwon, assetProfile, loanConfig, ruleConfig]);

  // #38 확장 호가 분포 히스토그램 (중앙값·평균·최다 구간·구간 선택 지원)
  const histogram = useMemo(() => {
    const valid = filteredListings.map((l) => l.priceManwon).filter((p) => p > 0);
    if (valid.length === 0) return null;
    const sorted = [...valid].sort((a, b) => a - b);
    const min = sorted[0];
    const max = sorted[sorted.length - 1];
    const mid = Math.floor(sorted.length / 2);
    const median =
      sorted.length % 2 === 1 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
    const avg = Math.round(sorted.reduce((acc, p) => acc + p, 0) / sorted.length);
    if (valid.length < 3 || max <= min) {
      return {
        min,
        max,
        median,
        avg,
        totalCount: valid.length,
        maxCount: valid.length,
        peakBinIdx: 0,
        bins: [] as Array<{
          idx: number;
          fromManwon: number;
          toManwon: number;
          count: number;
          sharePct: number;
          isPeak: boolean;
          isMedianBin: boolean;
        }>,
      };
    }
    const binCount = 8;
    const step = (max - min) / binCount;
    const counts = Array.from({ length: binCount }, () => 0);
    for (const p of valid) {
      const idx = Math.min(binCount - 1, Math.floor((p - min) / step));
      counts[idx] += 1;
    }
    const maxCount = Math.max(1, ...counts);
    const peakBinIdx = counts.indexOf(maxCount);
    const medianBinIdx = Math.min(binCount - 1, Math.floor((median - min) / step));
    const bins = counts.map((count, idx) => ({
      idx,
      fromManwon: Math.round(min + step * idx),
      toManwon: idx === binCount - 1 ? max : Math.round(min + step * (idx + 1)),
      count,
      sharePct: Math.round((count / valid.length) * 100),
      isPeak: idx === peakBinIdx && count > 0,
      isMedianBin: idx === medianBinIdx,
    }));
    return { min, max, median, avg, totalCount: valid.length, maxCount, peakBinIdx, bins };
  }, [filteredListings]);

  useEffect(() => {
    setVisibleCount(20);
    setSelectedBinIdx(null);
  }, [segment, xiAreaSub, liveInOnly, priceDropOnly, includeInactive, minPriceManwon, maxPriceManwon, floorTier, minRating, sourceFilter, searchQuery, sortKey]);

  useEffect(() => {
    if (searchQuery.trim().length > 0) {
      setListingsExpanded(true);
    }
  }, [searchQuery]);

  const activeBin =
    histogram && selectedBinIdx !== null ? (histogram.bins[selectedBinIdx] ?? null) : null;

  const displayedListings = useMemo(() => {
    if (!activeBin || !histogram) return filteredListings;
    const isLast = activeBin.idx === histogram.bins.length - 1;
    return filteredListings.filter((item) => {
      if (item.priceManwon <= 0) return false;
      if (isLast) return item.priceManwon >= activeBin.fromManwon && item.priceManwon <= activeBin.toManwon;
      return item.priceManwon >= activeBin.fromManwon && item.priceManwon < activeBin.toManwon;
    });
  }, [filteredListings, activeBin, histogram]);

  const visibleListings = useMemo(() => displayedListings.slice(0, visibleCount), [displayedListings, visibleCount]);

  const compareItems = useMemo(
    () => compareIds.map((id) => listings.find((l) => l.id === id)).filter((x): x is ListingItem => Boolean(x)),
    [compareIds, listings]
  );

  const toggleCompareId = (id: string) => {
    triggerHaptic('light');
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 3) return [...prev.slice(1), id];
      return [...prev, id];
    });
  };

  const activeFilterChips = useMemo(() => {
    const items: string[] = [];
    if (segment === 'GODEOK_74') items.push('고덕74');
    else if (segment === 'FOREON_59') items.push('포레59');
    else if (segment === 'FOREON_84') items.push('포레84');
    else if (segment === 'GODEOK_XI_REF') items.push(xiAreaSub === 'ALL' ? '자이 참고' : `자이 ${xiAreaSub}㎡`);
    if (priceDropOnly) items.push('호가 인하');
    if (includeInactive) items.push('완료 포함');
    if (!liveInOnly) items.push('전세 승계 포함');
    if (minPriceManwon > 0 || maxPriceManwon > 0) items.push('가격 범위');
    if (floorTier !== 'ALL') items.push(floorTier === 'HIGH' ? '고층' : floorTier === 'MID' ? '중층' : '저층');
    if (minRating > 0) items.push(`${minRating}★+`);
    if (sourceFilter !== 'ALL') items.push(getDataSourceLabel(sourceFilter));
    if (sortKey !== 'PRICE_ASC') items.push(getListingSortLabel(sortKey));
    return items;
  }, [segment, xiAreaSub, liveInOnly, priceDropOnly, includeInactive, minPriceManwon, maxPriceManwon, floorTier, minRating, sourceFilter, sortKey]);

  const resetAllFilters = () => {
    setSegment('ALL');
    setXiAreaSub('ALL');
    setSearchQuery('');
    setLiveInOnly(true);
    setPriceDropOnly(false);
    setIncludeInactive(false);
    setMinPriceManwon(0);
    setMaxPriceManwon(0);
    setFloorTier('ALL');
    setMinRating(0);
    setSourceFilter('ALL');
    setSortKey('PRICE_ASC');
  };

  const naverSync = syncStatus.find((s) => s.source === 'NAVER_PC');

  const handleOpenAddSheet = () => {
    setRawText('');
    setParseNotes([]);
    setFormStep('PASTE');
    setFormError(null);
    setFieldErrors({});
    setLastCreatedSummary(null);
    setLastCreatedItem(null);
    if (segment === 'GODEOK_74') {
      setFormComplex('GODEOK_CENTRAL_IPARK');
      setFormAreaM2('74');
    } else if (segment === 'GODEOK_XI_REF') {
      setFormComplex('GODEOK_XI_REFERENCE');
      setFormAreaM2(xiAreaSub === 'ALL' ? '74' : xiAreaSub);
    } else if (segment === 'FOREON_84') {
      setFormComplex('OLYMPIC_PARK_FOREON');
      setFormAreaM2('84');
    } else {
      setFormComplex('OLYMPIC_PARK_FOREON');
      setFormAreaM2('59');
    }
    setFormBuilding('');
    setFormFloorInfo('');
    setFormPriceManwon(0);
    setFormKbManwon(0);
    setFormOccupancy('VACANT');
    setFormNotes('');
    setAddSheetOpen(true);
  };

  // #36 원탭 클립보드 붙여넣기
  const handlePasteFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setRawText(text);
        setFormError(null);
        triggerHaptic('light');
      } else {
        setFormError('클립보드가 비어 있습니다.');
      }
    } catch {
      setFormError('클립보드 읽기 권한이 없습니다. 입력창에 직접 붙여넣어 주세요.');
    }
  };

  const handleParseText = () => {
    if (!rawText.trim()) {
      setFormError('매물 텍스트를 붙여넣어 주세요.');
      return;
    }
    setFormError(null);
    setFieldErrors({});
    const parsed = parseListingText(rawText);
    setFormComplex(parsed.complex);
    setFormBuilding(parsed.building);
    setFormAreaM2(String(parsed.areaM2));
    setFormFloorInfo(parsed.floorInfo);
    setFormPriceManwon(parsed.priceManwon);
    setFormKbManwon(0);
    setFormOccupancy(parsed.occupancyStatus);
    setParseNotes(parsed.confidenceNotes);
    setFormStep('CONFIRM');
  };

  const normalizeBuildingInput = (raw: string) => {
    const trimmed = raw.trim().replace(/\s+/g, '');
    if (!trimmed) return '';
    return /^\d+$/.test(trimmed) ? `${trimmed}동` : trimmed;
  };

  const handleSubmitNewListing = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanBuilding = normalizeBuildingInput(formBuilding);
    setFormBuilding(cleanBuilding);
    const areaNum = Number(formAreaM2);
    const nextFieldErrors: { building?: string; areaM2?: string } = {};
    if (!cleanBuilding) nextFieldErrors.building = '동 번호를 입력해 주세요 (예: 305동).';
    if (!Number.isFinite(areaNum) || areaNum < 20 || areaNum > 200) {
      nextFieldErrors.areaM2 = '20~200㎡ 숫자로 입력해 주세요.';
    }
    setFieldErrors(nextFieldErrors);
    if (nextFieldErrors.building || nextFieldErrors.areaM2) {
      setFormError(nextFieldErrors.building ?? nextFieldErrors.areaM2 ?? null);
      return;
    }
    if (formPriceManwon <= 0) {
      setFormError('호가를 입력해 주세요 (예: 18억 5,000).');
      return;
    }
    setFormError(null);
    setSubmittingNew(true);
    try {
      const created = await onCreateListing({
        complex: formComplex,
        dataSource: 'PARSED_ASKING',
        building: cleanBuilding,
        areaM2: areaNum,
        floorInfo: formFloorInfo.trim() || '층 미기재',
        priceManwon: formPriceManwon,
        kbAssessedPriceManwon: formKbManwon,
        occupancyStatus: formOccupancy,
        isActive: true,
        notes: formNotes.trim(),
        rating: 3,
      });
      if (!created) return;
      const complexShort =
        formComplex === 'GODEOK_XI_REFERENCE'
          ? '고덕자이'
          : formComplex === 'GODEOK_CENTRAL_IPARK'
            ? '고센아'
            : '포레온';
      setLastCreatedItem(created);
      setLastCreatedSummary(`${complexShort} ${cleanBuilding} ${areaNum}㎡ · ${formatCompactEok(formPriceManwon)}`);
      setFormStep('DONE');
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : '매물을 등록하지 못했습니다. 입력값과 네트워크 상태를 확인해 주세요.'
      );
    } finally {
      setSubmittingNew(false);
    }
  };

  const handleSaveDetailEdits = async (item: ListingItem) => {
    setSavingId(item.id);
    try {
      const patch: Partial<Pick<ListingItem, 'notes' | 'kbAssessedPriceManwon'>> = {};
      if (draftNotes[item.id] !== undefined && draftNotes[item.id] !== item.notes) {
        patch.notes = draftNotes[item.id];
      }
      if (draftKbMap[item.id] !== undefined && draftKbMap[item.id] !== item.kbAssessedPriceManwon) {
        patch.kbAssessedPriceManwon = draftKbMap[item.id];
      }
      if (Object.keys(patch).length > 0) {
        await onUpdateListing(item.id, patch);
      }
    } finally {
      setSavingId(null);
    }
  };

  // #41 숨김/거래완료 처리 시 5초 실행취소(Undo) 토스트 제공
  const handleToggleActive = (item: ListingItem) => {
    if (isOfflineReadOnly) return;
    triggerHaptic('medium');
    const willHide = item.isActive;
    void onUpdateListing(item.id, { isActive: !willHide });
    if (willHide && onShowToast) {
      const label = isGodeokXiListing(item)
        ? '고덕자이'
        : isGodeokIparkListing(item)
          ? '고센아'
          : '포레온';
      onShowToast(`${label} ${item.building}을(를) 숨겼습니다.`, {
        severity: 'info',
        actionLabel: '방금 취소',
        durationMs: 5000,
        onAction: () => {
          void onUpdateListing(item.id, { isActive: true });
        },
      });
    }
  };

  const handleBenchmarkChange = (idx: number, patch: Partial<BenchmarkPriceItem>) => {
    setDraftBenchmarks((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
    setBenchmarkDirty(true);
  };

  const handleSaveBenchmarks = async () => {
    setBenchmarkSaving(true);
    try {
      const ok = await onSaveBenchmarkPrices(draftBenchmarks);
      if (ok) setBenchmarkDirty(false);
    } finally {
      setBenchmarkSaving(false);
    }
  };

  const foreon84Baseline = topSummaryCols[2].price;

  return (
    <div className="flex w-full min-w-0 flex-col gap-4 pb-6">
      {/* 1. 슬림 3대 최저가 요약 스트립 */}
      <section className="card w-full overflow-hidden" aria-label="핵심 시세 요약">
        <div className="grid w-full grid-cols-3 py-3.5">
          {topSummaryCols.map((col, i) => (
            <div
              key={col.label}
              className="min-w-0 px-2 text-center"
              style={{ borderLeft: i === 0 ? 'none' : '1px solid var(--apple-separator)' }}
            >
              <span
                className="block truncate"
                style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}
              >
                {col.label}
              </span>
              <span
                className="numeric mt-0.5 block truncate font-bold"
                style={{ fontSize: '1.0625rem', textAlign: 'center', letterSpacing: '-0.02em' }}
              >
                {col.price > 0 ? formatCompactEok(col.price) : '—'}
              </span>
            </div>
          ))}
        </div>

        <div
          className="flex w-full items-center justify-between gap-2 px-4 py-2"
          style={{
            borderTop: '1px solid var(--apple-separator)',
            fontSize: 'var(--text-caption)',
            color: 'var(--apple-label-tertiary)',
          }}
        >
          <span className="truncate numeric" style={{ textAlign: 'left' }}>
            {filteredListings.length}건
            {naverSync ? ` · ${getSyncStatusLabel(naverSync.status)} ${formatKstShort(naverSync.lastSyncAtKst)}` : ''}
          </span>
          {!isOfflineReadOnly && (
            <button
              type="button"
              onClick={handleOpenAddSheet}
              className="apple-pressable flex shrink-0 items-center gap-1 border-0 bg-transparent px-1 font-semibold"
              style={{
                minHeight: 'var(--touch-min)',
                fontSize: 'var(--text-caption)',
                color: 'var(--apple-blue-text)',
                whiteSpace: 'nowrap',
              }}
            >
              <Plus size={14} strokeWidth={1.75} aria-hidden="true" />
              <span>매물 등록</span>
            </button>
          )}
        </div>
      </section>

      {/* 2. #30 가로 스크롤 필 칩(44px 터치 타겟 + 카운트) + #32 즉시 검색 입력 */}
      <section className="flex w-full min-w-0 flex-col gap-2.5" aria-label="매물 필터 및 검색">
        <div className="flex w-full min-w-0 items-center gap-2">
          <div className="apple-scroll-strip flex-1 py-0.5" role="tablist" aria-label="단지 및 평형 필터">
            {(
              [
                { id: 'ALL', label: '전체', count: segmentCounts.ALL },
                { id: 'GODEOK_74', label: '고덕 74', count: segmentCounts.GODEOK_74 },
                { id: 'FOREON_59', label: '포레온 59', count: segmentCounts.FOREON_59 },
                { id: 'FOREON_84', label: '포레온 84', count: segmentCounts.FOREON_84 },
                { id: 'GODEOK_XI_REF', label: '자이 참고', count: segmentCounts.GODEOK_XI_REF },
              ] as Array<{ id: ComplexSegment; label: string; count: number }>
            ).map((tab) => {
              const active = segment === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    triggerHaptic('light');
                    setSegment(tab.id);
                  }}
                  className="apple-pressable flex shrink-0 items-center gap-1.5 rounded-full border-0 px-3.5 font-semibold"
                  style={{
                    minHeight: 'var(--touch-min)',
                    fontSize: 'var(--text-caption)',
                    background: active ? 'var(--apple-blue-button)' : 'var(--apple-bg-secondary)',
                    color: active ? 'var(--apple-on-accent)' : 'var(--apple-label-primary)',
                    boxShadow: active ? 'none' : 'var(--shadow-card)',
                    whiteSpace: 'nowrap',
                  }}
                >
                  <span>{tab.label}</span>
                  <span
                    className="numeric rounded-full px-1.5 py-0.5"
                    style={{
                      fontSize: '0.6875rem',
                      background: active ? 'rgba(255,255,255,0.2)' : 'var(--apple-bg-tertiary)',
                      color: active ? 'var(--apple-on-accent)' : 'var(--apple-label-secondary)',
                    }}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setFilterSheetOpen(true)}
            aria-label={`조건 필터 (${activeFilterCount})`}
            className="apple-pressable flex h-[2.75rem] shrink-0 items-center gap-1 rounded-full border-0 px-3 font-semibold"
            style={{
              background: activeFilterCount > 1 ? 'var(--apple-blue-tint)' : 'var(--apple-bg-secondary)',
              color: activeFilterCount > 1 ? 'var(--apple-blue-text)' : 'var(--apple-label-primary)',
              boxShadow: 'var(--shadow-card)',
              fontSize: 'var(--text-caption)',
              whiteSpace: 'nowrap',
            }}
          >
            <SlidersHorizontal size={14} strokeWidth={1.7} aria-hidden="true" />
            <span className="numeric">{activeFilterCount}</span>
          </button>
        </div>

        {/* #32 검색 입력창 (/ 단축키 포커스 지원) */}
        <div className="relative flex items-center">
          <Search
            size={15}
            strokeWidth={1.75}
            className="pointer-events-none absolute left-3"
            style={{ color: 'var(--apple-label-tertiary)' }}
            aria-hidden="true"
          />
          <input
            ref={searchInputRef}
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="동·층·타입·메모 검색 (단축키 /)"
            aria-label="매물 검색"
            className="apple-input w-full pr-9 pl-9"
            style={{ fontSize: 'var(--text-subhead)' }}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="검색어 지우기"
              className="absolute right-1 flex h-11 w-11 items-center justify-center rounded-full border-0 bg-transparent"
              style={{ color: 'var(--apple-label-tertiary)' }}
            >
              <X size={15} aria-hidden="true" />
            </button>
          )}
        </div>

        {/* 자이 참고 전용 요약 */}
        {segment === 'GODEOK_XI_REF' && (
          <div className="flex w-full min-w-0 flex-col gap-2">
            <div className="card grid w-full grid-cols-3 py-2.5">
              {[
                { label: '59㎡', stat: xiStats.a59 },
                { label: '74㎡', stat: xiStats.a74 },
                { label: '84㎡', stat: xiStats.a84 },
              ].map((col, idx) => (
                <div
                  key={col.label}
                  className="min-w-0 px-2 text-center"
                  style={{ borderLeft: idx === 0 ? 'none' : '1px solid var(--apple-separator)' }}
                >
                  <span className="block truncate" style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}>
                    {col.label} · {col.stat.allCount}
                  </span>
                  <span className="numeric mt-0.5 block truncate font-semibold" style={{ fontSize: 'var(--text-subhead)', textAlign: 'center' }}>
                    {col.stat.minPrice > 0 ? formatCompactEok(col.stat.minPrice) : '—'}
                  </span>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-4 gap-1 rounded-[0.5625rem] p-[3px]" style={{ background: 'var(--apple-bg-tertiary)' }}>
              {(
                [
                  { id: 'ALL', label: `전체 ${xiStats.all}` },
                  { id: '59', label: `59 · ${xiStats.a59.count}` },
                  { id: '74', label: `74 · ${xiStats.a74.count}` },
                  { id: '84', label: `84 · ${xiStats.a84.count}` },
                ] as Array<{ id: XiAreaSub; label: string }>
              ).map((sub) => {
                const active = xiAreaSub === sub.id;
                return (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => setXiAreaSub(sub.id)}
                    className="apple-pressable numeric rounded-[0.4rem] border-0 px-1 font-medium"
                    style={{
                      minHeight: 'var(--touch-min)',
                      fontSize: 'var(--text-caption)',
                      textAlign: 'center',
                      background: active ? 'var(--apple-bg-secondary)' : 'transparent',
                      color: active ? 'var(--apple-label-primary)' : 'var(--apple-label-secondary)',
                      boxShadow: active ? 'var(--shadow-card)' : 'none',
                    }}
                  >
                    {sub.label}
                  </button>
                );
              })}
            </div>
            <p className="m-0 px-1" style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}>
              참고 비교용 · 브리핑 최저가 및 세금·대출 계산 미포함
            </p>
          </div>
        )}

        {/* #38 확장 호가 분포 히스토그램 (시각화 중심 메인 카드) */}
        {histogram && (
          <div className="card flex flex-col gap-4 px-4 py-4 sm:px-5 sm:py-5" aria-label="매물 호가 분포">
            {/* 상단 헤더: 타이틀 + 총 건수 + 최다 밀집 구간 */}
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2
                    className="m-0 font-bold"
                    style={{
                      fontSize: 'var(--text-title)',
                      letterSpacing: 'var(--tracking-title)',
                      color: 'var(--apple-label-primary)',
                    }}
                  >
                    호가 분포
                  </h2>
                  <span
                    className="apple-pill-neutral numeric rounded-full px-2 py-0.5 font-semibold"
                    style={{ fontSize: 'var(--text-caption)' }}
                  >
                    {histogram.totalCount.toLocaleString()}건
                  </span>
                </div>
                {histogram.bins.length > 0 && histogram.bins[histogram.peakBinIdx] && (
                  <p
                    className="m-0 mt-1"
                    style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}
                  >
                    최다 밀집{' '}
                    <span className="numeric font-semibold" style={{ color: 'var(--apple-blue-text)' }}>
                      {formatCompactEok(histogram.bins[histogram.peakBinIdx].fromManwon)} ~{' '}
                      {formatCompactEok(histogram.bins[histogram.peakBinIdx].toManwon)}
                    </span>{' '}
                    ({histogram.bins[histogram.peakBinIdx].count}건 ·{' '}
                    {histogram.bins[histogram.peakBinIdx].sharePct}%)
                  </p>
                )}
              </div>
              {activeBin && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    setSelectedBinIdx(null);
                  }}
                  className="apple-pressable shrink-0 rounded-full border-0 px-2.5 font-semibold"
                  style={{
                    minHeight: 'var(--touch-min)',
                    fontSize: 'var(--text-caption)',
                    background: 'var(--apple-bg-tertiary)',
                    color: 'var(--apple-label-secondary)',
                  }}
                >
                  구간 해제
                </button>
              )}
            </div>

            {/* 핵심 요약 KPI 3열 (최저 / 중앙값 강조 / 최고) */}
            <div
              className="grid grid-cols-3 gap-2 rounded-[0.75rem] p-3"
              style={{ background: 'var(--apple-bg-grouped)' }}
            >
              <div className="flex flex-col gap-0.5">
                <span style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}>
                  최저가
                </span>
                <span
                  className="numeric font-bold"
                  style={{
                    fontSize: 'var(--text-body)',
                    color: 'var(--apple-label-primary)',
                    textAlign: 'left',
                  }}
                >
                  {formatCompactEok(histogram.min)}
                </span>
              </div>
              <div
                className="flex flex-col gap-0.5 px-2"
                style={{
                  borderLeft: '1px solid var(--apple-separator)',
                  borderRight: '1px solid var(--apple-separator)',
                }}
              >
                <span style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-blue-text)', fontWeight: 600 }}>
                  중앙값
                </span>
                <span
                  className="numeric font-bold"
                  style={{
                    fontSize: 'var(--text-body)',
                    color: 'var(--apple-blue-text)',
                    textAlign: 'left',
                  }}
                >
                  {formatCompactEok(histogram.median)}
                </span>
              </div>
              <div className="flex flex-col items-end gap-0.5">
                <span style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}>
                  최고가
                </span>
                <span
                  className="numeric font-bold"
                  style={{
                    fontSize: 'var(--text-body)',
                    color: 'var(--apple-label-primary)',
                  }}
                >
                  {formatCompactEok(histogram.max)}
                </span>
              </div>
            </div>

            {/* 확대된 막대 분포 차트 (고정 높이 h-52 / sm:h-60, CLS 방지) */}
            {histogram.bins.length > 0 ? (
              <div className="flex flex-col gap-2">
                <div className="relative h-52 w-full pt-5 sm:h-60">
                  {/* 배경 기준 가이드라인 (100% / 50% / 0%) */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bottom-0 top-5 flex flex-col justify-between"
                  >
                    <div style={{ borderTop: '1px dashed var(--apple-separator)' }} />
                    <div style={{ borderTop: '1px dashed var(--apple-separator)' }} />
                    <div style={{ borderTop: '1px solid var(--apple-separator)' }} />
                  </div>

                  {/* 막대 영역 */}
                  <div className="relative z-10 flex h-full items-end gap-1.5 sm:gap-2">
                    {histogram.bins.map((bin) => {
                      const ratioPct =
                        bin.count > 0
                          ? Math.max(10, Math.round((bin.count / histogram.maxCount) * 100))
                          : 4;
                      const isSelected = selectedBinIdx === bin.idx;
                      const isEmphasized = isSelected || (selectedBinIdx === null && bin.isPeak);
                      return (
                        <button
                          key={bin.idx}
                          type="button"
                          disabled={bin.count === 0}
                          aria-pressed={isSelected}
                          aria-label={`${formatCompactEok(bin.fromManwon)}에서 ${formatCompactEok(bin.toManwon)} 구간 ${bin.count}건 (${bin.sharePct}%)`}
                          onClick={() => {
                            triggerHaptic('light');
                            setSelectedBinIdx((prev) => (prev === bin.idx ? null : bin.idx));
                          }}
                          className="apple-pressable flex h-full flex-1 flex-col items-center justify-end gap-1 border-0 bg-transparent p-0"
                          style={{ minHeight: 'var(--touch-min)' }}
                        >
                          <span
                            className="numeric font-semibold"
                            style={{
                              fontSize: 'var(--text-caption)',
                              color:
                                bin.count === 0
                                  ? 'transparent'
                                  : isEmphasized
                                    ? 'var(--apple-blue-text)'
                                    : 'var(--apple-label-secondary)',
                              lineHeight: 1.1,
                            }}
                          >
                            {bin.count > 0 ? bin.count : '0'}
                          </span>
                          <span
                            className="block w-full rounded-t-[0.5rem]"
                            style={{
                              height: `${ratioPct}%`,
                              background:
                                bin.count === 0
                                  ? 'var(--apple-bg-tertiary)'
                                  : isEmphasized
                                    ? 'var(--apple-blue-button)'
                                    : 'var(--apple-blue-tint)',
                              borderTop:
                                bin.count > 0 && !isEmphasized
                                  ? '2.5px solid var(--apple-blue)'
                                  : 'none',
                              opacity: selectedBinIdx !== null && !isSelected ? 0.45 : 1,
                              transition:
                                'height 220ms cubic-bezier(0.16, 1, 0.3, 1), background-color 160ms ease-out, opacity 160ms ease-out',
                            }}
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* X축 가격 눈금 */}
                <div
                  className="flex items-center justify-between pt-0.5"
                  style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}
                >
                  <span className="numeric">{formatCompactEok(histogram.min)}</span>
                  <span className="numeric" style={{ color: 'var(--apple-label-secondary)' }}>
                    평균 {formatCompactEok(histogram.avg)}
                  </span>
                  <span className="numeric">{formatCompactEok(histogram.max)}</span>
                </div>

                {/* 구간 탭 시 상세 정보 & 목록 드릴다운 안내 */}
                {activeBin ? (
                  <div
                    className="flex flex-wrap items-center justify-between gap-2 rounded-[0.625rem] px-3 py-2.5"
                    style={{ background: 'var(--apple-blue-tint)' }}
                  >
                    <div className="min-w-0">
                      <span
                        className="numeric block font-bold"
                        style={{
                          fontSize: 'var(--text-subhead)',
                          color: 'var(--apple-blue-text)',
                          textAlign: 'left',
                        }}
                      >
                        {formatCompactEok(activeBin.fromManwon)} ~ {formatCompactEok(activeBin.toManwon)}
                      </span>
                      <span
                        className="numeric block"
                        style={{
                          fontSize: 'var(--text-caption)',
                          color: 'var(--apple-label-secondary)',
                          textAlign: 'left',
                        }}
                      >
                        {activeBin.count.toLocaleString()}건 · 전체의 {activeBin.sharePct}%
                      </span>
                    </div>
                    {!listingsExpanded && (
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('light');
                          setListingsExpanded(true);
                        }}
                        className="apple-btn-primary apple-pressable shrink-0 px-3"
                        style={{ fontSize: 'var(--text-caption)' }}
                      >
                        이 구간 {activeBin.count}건 보기
                      </button>
                    )}
                  </div>
                ) : (
                  <p
                    className="m-0 text-center"
                    style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}
                  >
                    막대를 탭하면 해당 호가 구간의 매물 수와 비율을 확인할 수 있어요
                  </p>
                )}
              </div>
            ) : (
              <p
                className="m-0 py-3 text-center"
                style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}
              >
                매물이 3건 이상 모이면 구간별 분포 차트가 표시됩니다.
              </p>
            )}
          </div>
        )}

        {/* 매물 목록 펼치기/접기 컨트롤 바 (기본 접힘) */}
        <div className="card relative z-20 flex w-full flex-col">
          <div className="flex items-center justify-between gap-2 px-4 py-2">
            <button
              type="button"
              aria-expanded={listingsExpanded}
              onClick={() => {
                triggerHaptic('light');
                setListingsExpanded((prev) => !prev);
              }}
              className="apple-pressable flex min-w-0 flex-1 items-center justify-between gap-2 border-0 bg-transparent py-1 text-left"
              style={{ minHeight: 'var(--touch-min)', color: 'var(--apple-label-primary)' }}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-semibold" style={{ fontSize: 'var(--text-subhead)' }}>
                    매물 목록
                  </span>
                  <span
                    className="apple-pill-blue numeric rounded-full px-2 py-0.5 font-semibold"
                    style={{ fontSize: 'var(--text-caption)' }}
                  >
                    {displayedListings.length.toLocaleString()}건
                  </span>
                </div>
                <span
                  className="block truncate"
                  style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}
                >
                  {activeBin
                    ? `${formatCompactEok(activeBin.fromManwon)}~${formatCompactEok(activeBin.toManwon)} 구간 필터 적용 중`
                    : activeFilterChips.length > 0
                      ? activeFilterChips.join(' · ')
                      : listingsExpanded
                        ? '아래로 스크롤해 개별 매물을 확인하세요'
                        : '필요할 때 펼쳐서 아래로 스크롤해 확인'}
                </span>
              </div>
              <span
                className="inline-flex shrink-0 items-center gap-1 font-semibold"
                style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-blue-text)' }}
              >
                {listingsExpanded ? '목록 접기' : '목록 펼치기'}
                {listingsExpanded ? (
                  <ChevronUp size={16} strokeWidth={1.75} aria-hidden="true" />
                ) : (
                  <ChevronDown size={16} strokeWidth={1.75} aria-hidden="true" />
                )}
              </span>
            </button>
          </div>

          {listingsExpanded && (
            <div
              className="flex items-center justify-between gap-2 px-4 py-2"
              style={{ borderTop: '1px solid var(--apple-separator)' }}
            >
              <div className="flex min-w-0 flex-1 items-center gap-2">
                {(activeFilterChips.length > 0 || searchQuery || activeBin) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedBinIdx(null);
                      resetAllFilters();
                    }}
                    className="apple-pressable shrink-0 border-0 bg-transparent px-1 font-semibold"
                    style={{
                      minHeight: 'var(--touch-min)',
                      fontSize: 'var(--text-caption)',
                      color: 'var(--apple-blue-text)',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    필터 초기화
                  </button>
                )}
              </div>
              <SortMenu
                ariaLabel="매물 정렬 기준"
                value={sortKey}
                options={LISTING_SORT_OPTIONS}
                onChange={setSortKey}
              />
            </div>
          )}
        </div>
      </section>

      {/* 3. 매물 그룹 리스트 (기본 숨김, 확장 시 아래로 스크롤 조회) */}
      {listingsExpanded && (displayedListings.length === 0 ? (
        <section className="card w-full px-4 py-8 text-center" aria-label="매물 빈 상태">
          <p className="m-0 font-semibold" style={{ fontSize: 'var(--text-body)' }}>
            표시할 매물이 없습니다
          </p>
          <div className="mt-4 flex justify-center gap-2">
            {listings.length > 0 && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="apple-btn-secondary apple-pressable px-4"
                style={{ fontSize: 'var(--text-subhead)' }}
              >
                필터 초기화
              </button>
            )}
            {!isOfflineReadOnly && (
              <button
                type="button"
                onClick={handleOpenAddSheet}
                className="apple-btn-primary apple-pressable flex items-center gap-1 px-4"
                style={{ fontSize: 'var(--text-subhead)' }}
              >
                <Plus size={15} strokeWidth={1.75} aria-hidden="true" />
                <span>매물 등록</span>
              </button>
            )}
          </div>
        </section>
      ) : (
        <section className="card w-full overflow-hidden" aria-label="매물 목록">
          <ul className="m-0 flex list-none flex-col p-0">
            {visibleListings.map((item, idx) => {
              const delta = getPriceDelta(item);
              const isCliff25B =
                (item.kbAssessedPriceManwon > 0 ? item.kbAssessedPriceManwon : item.priceManwon) > 250000;
              const isBlocked = item.occupancyStatus === 'TENANT_BLOCKED';
              const isExpanded = expandedId === item.id;
              const safeUrl = sanitizeExternalUrl(item.sourceUrl);
              const noteValue = draftNotes[item.id] ?? item.notes;
              const kbValue = draftKbMap[item.id] ?? item.kbAssessedPriceManwon;
              const detailDirty = noteValue !== item.notes || kbValue !== item.kbAssessedPriceManwon;
              const isXi = isGodeokXiListing(item);
              const isForeon = isForeonComplex(item.complex);
              const foreonInfo = isForeon ? lookupForeonBuildingInfo(item.building) : null;
              const shortComplex = isXi ? '고덕자이' : isGodeokIparkListing(item) ? '고센아' : '포레온';
              const ev = evalCache.get(item.id);
              const verdictMeta = ev ? getVerdictMeta(ev.verdict) : null;
              const gapManwon =
                isForeon && summaryPrices.godeokSellManwon > 0
                  ? item.priceManwon - summaryPrices.godeokSellManwon
                  : null;
              const isCompared = compareIds.includes(item.id);
              const hint = swipeHintId?.id === item.id ? swipeHintId.dir : null;

              return (
                <li
                  key={item.id}
                  style={{
                    borderTop: idx === 0 ? 'none' : '1px solid var(--apple-separator)',
                    background:
                      hint === 'right'
                        ? 'var(--apple-orange-tint)'
                        : hint === 'left'
                          ? 'var(--apple-bg-tertiary)'
                          : undefined,
                    transition: 'background-color 140ms ease-out',
                  }}
                  onTouchStart={(e) => {
                    if (isOfflineReadOnly) return;
                    const t = e.touches[0];
                    if (t) swipeStartRef.current = { id: item.id, x: t.clientX, y: t.clientY };
                  }}
                  onTouchMove={(e) => {
                    const start = swipeStartRef.current;
                    if (!start || start.id !== item.id) return;
                    const t = e.touches[0];
                    if (!t) return;
                    const dx = t.clientX - start.x;
                    const dy = t.clientY - start.y;
                    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) {
                      setSwipeHintId({ id: item.id, dir: dx > 0 ? 'right' : 'left' });
                    }
                  }}
                  onTouchEnd={() => {
                    const start = swipeStartRef.current;
                    if (start && start.id === item.id && swipeHintId?.id === item.id) {
                      if (swipeHintId.dir === 'right') {
                        triggerHaptic('medium');
                        void onUpdateListing(item.id, { rating: item.rating >= 5 ? 3 : 5 });
                      } else {
                        handleToggleActive(item);
                      }
                    }
                    swipeStartRef.current = null;
                    setSwipeHintId(null);
                  }}
                >
                  <div className="flex items-center">
                    {/* #34 비교 선택 체크 */}
                    <button
                      type="button"
                      onClick={() => toggleCompareId(item.id)}
                      aria-label={`${item.building} 비교 목록에 ${isCompared ? '제외' : '추가'}`}
                      aria-pressed={isCompared}
                      className="flex h-11 w-10 shrink-0 items-center justify-center border-0 bg-transparent pl-2"
                      style={{ color: isCompared ? 'var(--apple-blue)' : 'var(--apple-border-control)' }}
                    >
                      <GitCompareArrows size={16} strokeWidth={isCompared ? 2.2 : 1.5} aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() => setExpandedId(isExpanded ? null : item.id)}
                      className="apple-pressable flex min-w-0 flex-1 items-center justify-between gap-2 border-0 bg-transparent py-3 pr-2 pl-1 text-left"
                      style={{ color: 'var(--apple-label-primary)' }}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate font-semibold" style={{ fontSize: 'var(--text-body)' }}>
                            {shortComplex} {item.building}
                          </span>
                          <span
                            className="shrink-0"
                            style={{
                              fontSize: 'var(--text-caption)',
                              color: isBlocked ? 'var(--apple-red-text)' : 'var(--apple-label-tertiary)',
                            }}
                          >
                            {item.areaM2}㎡{isXi ? ' · 참고' : ''}
                          </span>
                          {/* #31 실시간 진입 판정 미니 배지 */}
                          {verdictMeta && ev && (
                            <span
                              className={`${verdictMeta.pillClass} numeric shrink-0 rounded-full px-1.5 py-0.5 font-semibold`}
                              style={{ fontSize: '0.6875rem' }}
                            >
                              {verdictMeta.label} {formatCompactEok(ev.surplusOrShortfallManwon, true)}
                            </span>
                          )}
                        </div>
                        <p
                          className="m-0 mt-0.5 truncate"
                          style={{
                            fontSize: 'var(--text-caption)',
                            color: 'var(--apple-label-secondary)',
                          }}
                        >
                          {foreonInfo ? `${foreonInfo.complexNum}단지 · ` : ''}
                          {item.floorInfo} ·{' '}
                          <span style={{ color: isBlocked ? 'var(--apple-red-text)' : undefined }}>
                            {OCCUPANCY_SHORT[item.occupancyStatus]}
                          </span>
                          {/* #37 고덕74 대비 갈아타기 갭 */}
                          {gapManwon !== null ? ` · 갭 ${formatCompactEok(gapManwon, true)}` : ''}
                          {isCliff25B ? (
                            <span style={{ color: 'var(--apple-red-text)' }}> · 25억↑</span>
                          ) : null}
                          {!item.isActive ? ' · 완료' : ''}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-2 text-right">
                        <div>
                          <span className="numeric block font-bold" style={{ fontSize: 'var(--text-body)' }}>
                            {formatCompactEok(item.priceManwon)}
                          </span>
                          {delta.label ? (
                            <span
                              className="numeric block"
                              style={{
                                fontSize: '0.6875rem',
                                color:
                                  delta.tone === 'down'
                                    ? 'var(--apple-green-text)'
                                    : 'var(--apple-red-text)',
                              }}
                            >
                              {delta.label}
                            </span>
                          ) : null}
                        </div>
                        {isExpanded ? (
                          <ChevronUp size={15} strokeWidth={1.5} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
                        ) : (
                          <ChevronDown size={15} strokeWidth={1.5} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
                        )}
                      </div>
                    </button>

                    {/* #20 포레온 동별 단지·역·학교 원탭 확인 버튼 */}
                    {foreonInfo && (
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('light');
                          setBuildingInfoSheet(foreonInfo);
                        }}
                        aria-label={`${item.building} 단지·역·학교 정보 보기`}
                        title={`${foreonInfo.complexNum}단지 · ${foreonInfo.nearestStation}`}
                        className="apple-pressable flex h-11 w-11 shrink-0 items-center justify-center border-0 bg-transparent pr-2"
                        style={{ color: 'var(--apple-blue-text)' }}
                      >
                        <MapPin size={16} strokeWidth={1.75} aria-hidden="true" />
                      </button>
                    )}
                  </div>

                  {/* 펼쳐진 상세 영역 (#16 다크모드 엘리베이션, #29 KB/입주상태/활성 편집) */}
                  {isExpanded && (
                    <div
                      className="flex flex-col gap-3 px-4 pb-4 pt-3"
                      style={{
                        borderTop: '1px solid var(--apple-separator)',
                        background: 'var(--apple-bg-elevated-secondary)',
                      }}
                    >
                      <div
                        className="flex items-center justify-between gap-2"
                        style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}
                      >
                        <span>
                          {getDataSourceLabel(item.dataSource)} · {getOccupancyLabel(item.occupancyStatus)} ·{' '}
                          {formatKstShort(item.observedAtKst)}
                        </span>
                        {safeUrl && (
                          <a
                            href={safeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => saveSessionState(window.scrollY)}
                            className="inline-flex shrink-0 items-center gap-0.5 font-medium"
                          >
                            원문
                            <ExternalLink size={11} strokeWidth={1.5} aria-hidden="true" />
                          </a>
                        )}
                      </div>

                      {item.priceHistory.length > 0 && (
                        <div>
                          <PriceSparkline item={item} />
                          <table className="apple-table" aria-label="호가 변동 이력">
                            <tbody>
                              {item.priceHistory.slice(-5).map((pt, i) => (
                                <tr
                                  key={i}
                                  style={{ borderTop: i === 0 ? 'none' : '1px solid var(--apple-separator)' }}
                                >
                                  <td
                                    className="py-1"
                                    style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}
                                  >
                                    {formatKstShort(pt.observedAtKst)}
                                  </td>
                                  <td className="numeric py-1 font-medium" style={{ fontSize: 'var(--text-caption)' }}>
                                    {pt.priceManwon.toLocaleString()}만
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}

                      {/* #29 KB 시가 / 입주 상태 / 활성 토글 인라인 편집 */}
                      {!isOfflineReadOnly && (
                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                          <NumericManwonInput
                            label="KB 시가 (25억 절벽 판정)"
                            value={kbValue}
                            onChange={(val) => setDraftKbMap((prev) => ({ ...prev, [item.id]: val }))}
                          />
                          <div className="flex flex-col gap-1.5">
                            <span style={{ fontSize: 'var(--text-subhead)', fontWeight: 500 }}>입주 상태</span>
                            <AppleSelectMenu
                              ariaLabel="입주 상태 변경"
                              value={item.occupancyStatus}
                              options={OCCUPANCY_SELECT_OPTIONS}
                              onChange={(nextOcc) => void onUpdateListing(item.id, { occupancyStatus: nextOcc })}
                            />
                          </div>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center" role="group" aria-label={`${item.building} 별점`}>
                          {([1, 2, 3, 4, 5] as const).map((star) => (
                            <button
                              key={star}
                              type="button"
                              disabled={isOfflineReadOnly}
                              onClick={() => {
                                triggerHaptic('light');
                                void onUpdateListing(item.id, { rating: star });
                              }}
                              aria-label={`${star}점`}
                              aria-pressed={item.rating >= star}
                              className="apple-pressable flex h-11 w-9 items-center justify-center border-0 bg-transparent p-0"
                            >
                              <Star
                                size={17}
                                strokeWidth={1.5}
                                fill={item.rating >= star ? 'var(--apple-orange-graphic)' : 'none'}
                                style={{
                                  color:
                                    item.rating >= star
                                      ? 'var(--apple-orange-graphic)'
                                      : 'var(--apple-border-control)',
                                }}
                                aria-hidden="true"
                              />
                            </button>
                          ))}
                        </div>

                        <div className="flex items-center gap-1.5">
                          {!isOfflineReadOnly && (
                            <button
                              type="button"
                              onClick={() => handleToggleActive(item)}
                              className="apple-btn-secondary apple-pressable px-3"
                              style={{ fontSize: 'var(--text-caption)', whiteSpace: 'nowrap' }}
                            >
                              {item.isActive ? '거래완료 처리' : '다시 활성화'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onApplyToSimulator(item)}
                            className="apple-btn-primary apple-pressable flex items-center gap-1 px-3.5"
                            style={{ fontSize: 'var(--text-caption)', whiteSpace: 'nowrap' }}
                          >
                            <span>시뮬레이터 대입</span>
                            <ArrowRight size={13} strokeWidth={1.75} aria-hidden="true" />
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          disabled={isOfflineReadOnly}
                          aria-label={`${item.building} 임장 메모`}
                          placeholder="임장 메모"
                          value={noteValue}
                          onChange={(e) =>
                            setDraftNotes((prev) => ({ ...prev, [item.id]: e.target.value }))
                          }
                          className="apple-input flex-1 px-3"
                          style={{ fontSize: 'var(--text-caption)' }}
                        />
                        {detailDirty && !isOfflineReadOnly && (
                          <button
                            type="button"
                            disabled={savingId === item.id}
                            onClick={() => void handleSaveDetailEdits(item)}
                            className="apple-btn-primary apple-pressable shrink-0 px-3.5"
                            style={{ fontSize: 'var(--text-caption)' }}
                          >
                            {savingId === item.id ? '저장 중' : '저장'}
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {displayedListings.length > visibleCount && (
            <div style={{ borderTop: '1px solid var(--apple-separator)' }}>
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + 20)}
                className="apple-pressable flex w-full items-center justify-center border-0 bg-transparent px-4 py-3 font-semibold"
                style={{
                  minHeight: 'var(--touch-min)',
                  fontSize: 'var(--text-subhead)',
                  color: 'var(--apple-blue-text)',
                }}
              >
                더보기 (남은 {(displayedListings.length - visibleCount).toLocaleString()}건)
              </button>
            </div>
          )}
        </section>
      ))}

      {/* #34 플로팅 매물 비교 바 */}
      {compareItems.length >= 2 && (
        <div
          className="fixed left-4 right-4 z-30 flex justify-center"
          style={{ bottom: 'calc(4.75rem + env(safe-area-inset-bottom))' }}
        >
          <div
            className="flex w-full max-w-[520px] items-center justify-between gap-2 rounded-full px-4 py-2 text-white shadow-xl"
            style={{ background: 'var(--apple-blue-button)' }}
          >
            <span className="truncate font-semibold" style={{ fontSize: 'var(--text-subhead)' }}>
              매물 {compareItems.length}건 선택됨
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setCompareIds([])}
                className="apple-pressable rounded-full border-0 bg-white/15 px-3 font-medium text-white"
                style={{ minHeight: 'var(--touch-min)', fontSize: 'var(--text-caption)' }}
              >
                해제
              </button>
              <button
                type="button"
                onClick={() => setCompareSheetOpen(true)}
                className="apple-pressable rounded-full border-0 bg-white px-3.5 font-bold"
                style={{ minHeight: 'var(--touch-min)', fontSize: 'var(--text-caption)', color: 'var(--apple-blue-button)' }}
              >
                나란히 비교
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4. 비교군 벤치마크 (#40 포레온 84㎡ 대비 비율 & 호가-실거래 스프레드 자동 표시) */}
      <section className="card w-full overflow-hidden">
        <button
          type="button"
          onClick={() => setBenchmarkOpen((v) => !v)}
          aria-expanded={benchmarkOpen}
          className="apple-pressable flex w-full items-center justify-between border-0 bg-transparent px-4 py-3 text-left"
          style={{ color: 'var(--apple-label-primary)' }}
        >
          <span className="font-semibold" style={{ fontSize: 'var(--text-subhead)' }}>
            송파·잠실 비교군
          </span>
          <span className="flex items-center gap-1" style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}>
            3단지
            {benchmarkOpen ? <ChevronUp size={15} strokeWidth={1.5} aria-hidden="true" /> : <ChevronDown size={15} strokeWidth={1.5} aria-hidden="true" />}
          </span>
        </button>

        {benchmarkOpen && (
          <div className="flex flex-col gap-4 px-4 pb-4 pt-3" style={{ borderTop: '1px solid var(--apple-separator)' }}>
            {draftBenchmarks.map((item, idx) => {
              const ratioPct =
                foreon84Baseline > 0 && item.askingPriceManwon > 0
                  ? Math.round((item.askingPriceManwon / foreon84Baseline) * 100)
                  : null;
              const spreadManwon =
                item.askingPriceManwon > 0 && item.recentDealManwon > 0
                  ? item.askingPriceManwon - item.recentDealManwon
                  : null;

              return (
                <div
                  key={item.complex}
                  className="flex flex-col gap-2 pt-3"
                  style={{ borderTop: idx === 0 ? 'none' : '1px solid var(--apple-separator)' }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold" style={{ fontSize: 'var(--text-subhead)' }}>
                      {item.label}
                    </span>
                    <div className="flex items-center gap-1.5" style={{ fontSize: 'var(--text-caption)' }}>
                      {ratioPct !== null && (
                        <span className="apple-pill-blue numeric rounded-full px-2 py-0.5 font-semibold">
                          포레온84 대비 {ratioPct}%
                        </span>
                      )}
                      {spreadManwon !== null && (
                        <span className="apple-pill-neutral numeric rounded-full px-2 py-0.5 font-medium">
                          괴리 {formatCompactEok(spreadManwon, true)}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <NumericManwonInput
                      label="호가"
                      value={item.askingPriceManwon}
                      onChange={(val) => handleBenchmarkChange(idx, { askingPriceManwon: val })}
                      disabled={isOfflineReadOnly}
                    />
                    <NumericManwonInput
                      label="실거래"
                      value={item.recentDealManwon}
                      onChange={(val) => handleBenchmarkChange(idx, { recentDealManwon: val })}
                      disabled={isOfflineReadOnly}
                    />
                  </div>
                  <input
                    type="text"
                    disabled={isOfflineReadOnly}
                    aria-label={`${item.label} 메모`}
                    placeholder="메모"
                    value={item.memo}
                    onChange={(e) => handleBenchmarkChange(idx, { memo: e.target.value })}
                    className="apple-input px-3"
                    style={{ fontSize: 'var(--text-caption)' }}
                  />
                </div>
              );
            })}

            {!isOfflineReadOnly && (
              <button
                type="button"
                disabled={!benchmarkDirty || benchmarkSaving}
                onClick={() => void handleSaveBenchmarks()}
                className="apple-btn-primary apple-pressable w-full"
                style={{ fontSize: 'var(--text-subhead)' }}
              >
                {benchmarkSaving ? '저장 중...' : '저장'}
              </button>
            )}
          </div>
        )}
      </section>

      {/* #33 확장 조건 필터 시트 */}
      <SheetDialog open={filterSheetOpen} title="상세 필터" onClose={() => setFilterSheetOpen(false)}>
        <div className="flex flex-col gap-3">
          <div className="card overflow-hidden">
            {[
              { label: '실거주 가능만', checked: liveInOnly, onToggle: () => setLiveInOnly((v) => !v) },
              { label: '호가 인하만', checked: priceDropOnly, onToggle: () => setPriceDropOnly((v) => !v) },
              { label: '4★ 이상 관심 매물만', checked: minRating === 4, onToggle: () => setMinRating((v) => (v === 4 ? 0 : 4)) },
              { label: '완료·제외 포함', checked: includeInactive, onToggle: () => setIncludeInactive((v) => !v) },
            ].map((opt, idx) => (
              <label
                key={opt.label}
                className="apple-pressable flex items-center justify-between gap-3 px-4 py-3.5"
                style={{ borderTop: idx === 0 ? 'none' : '1px solid var(--apple-separator)' }}
              >
                <span className="font-medium" style={{ fontSize: 'var(--text-body)' }}>
                  {opt.label}
                </span>
                <input
                  type="checkbox"
                  checked={opt.checked}
                  onChange={opt.onToggle}
                  className="h-5 w-5 shrink-0"
                  style={{ accentColor: 'var(--apple-blue-button)' }}
                />
              </label>
            ))}
          </div>

          <div className="card flex flex-col gap-3 p-4">
            <span className="font-semibold" style={{ fontSize: 'var(--text-subhead)' }}>
              층수 · 출처 · 가격 범위
            </span>
            <div className="grid grid-cols-4 gap-1.5">
              {(
                [
                  { id: 'ALL', label: '전체 층' },
                  { id: 'LOW', label: '저층' },
                  { id: 'MID', label: '중층' },
                  { id: 'HIGH', label: '고층' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFloorTier(f.id)}
                  className="apple-pressable rounded-lg border-0 font-semibold"
                  style={{
                    minHeight: 'var(--touch-min)',
                    fontSize: 'var(--text-caption)',
                    background: floorTier === f.id ? 'var(--apple-blue-button)' : 'var(--apple-bg-tertiary)',
                    color: floorTier === f.id ? 'var(--apple-on-accent)' : 'var(--apple-label-primary)',
                  }}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <AppleSelectMenu
              ariaLabel="데이터 출처 필터"
              value={sourceFilter}
              options={[
                { value: 'ALL', label: '출처 전체' },
                { value: 'NAVER_LOCAL_BRIDGE', label: '네이버 호가' },
                { value: 'MOLIT_OFFICIAL', label: '국토부 실거래' },
                { value: 'PARSED_ASKING', label: '텍스트 등록 호가' },
                { value: 'FIELD_VISIT', label: '현장 임장 기록' },
              ]}
              onChange={setSourceFilter}
            />

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <NumericManwonInput label="최소 가격" value={minPriceManwon} onChange={setMinPriceManwon} />
              <NumericManwonInput label="최대 가격" value={maxPriceManwon} onChange={setMaxPriceManwon} />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={resetAllFilters} className="apple-btn-secondary apple-pressable">
              초기화
            </button>
            <button type="button" onClick={() => setFilterSheetOpen(false)} className="apple-btn-primary apple-pressable">
              {filteredListings.length}건 보기
            </button>
          </div>
        </div>
      </SheetDialog>

      {/* #34 매물 나란히 비교 시트 */}
      <SheetDialog
        open={compareSheetOpen}
        title="매물 나란히 비교"
        onClose={() => setCompareSheetOpen(false)}
        maxWidthClass="sm:max-w-[680px]"
      >
        <div className="card overflow-x-auto p-3">
          <table className="apple-table" style={{ fontSize: 'var(--text-caption)' }}>
            <thead>
              <tr>
                <th className="py-2 text-left font-medium" style={{ color: 'var(--apple-label-tertiary)' }}>
                  항목
                </th>
                {compareItems.map((it) => (
                  <th key={it.id} className="py-2 text-right font-bold">
                    {it.building} ({it.areaM2}㎡)
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[
                { label: '호가', render: (it: ListingItem) => formatCompactEok(it.priceManwon) },
                {
                  label: 'KB 시가',
                  render: (it: ListingItem) =>
                    it.kbAssessedPriceManwon > 0 ? formatCompactEok(it.kbAssessedPriceManwon) : '미입력',
                },
                { label: '층·향', render: (it: ListingItem) => it.floorInfo },
                { label: '입주', render: (it: ListingItem) => OCCUPANCY_SHORT[it.occupancyStatus] },
                {
                  label: '25억 절벽',
                  render: (it: ListingItem) =>
                    (it.kbAssessedPriceManwon > 0 ? it.kbAssessedPriceManwon : it.priceManwon) > 250000
                      ? '초과 (한도 2억)'
                      : '이하',
                },
                {
                  label: '과부족',
                  render: (it: ListingItem) => {
                    const ev = evalCache.get(it.id);
                    return ev ? formatCompactEok(ev.surplusOrShortfallManwon, true) : '—';
                  },
                },
                {
                  label: '월 납입',
                  render: (it: ListingItem) => {
                    const ev = evalCache.get(it.id);
                    return ev ? formatManwonShort(ev.actualMonthlyPaymentManwon) : '—';
                  },
                },
              ].map((row, idx) => (
                <tr key={row.label} style={{ borderTop: idx === 0 ? '1px solid var(--apple-separator)' : '1px solid var(--apple-separator)' }}>
                  <td className="py-2 font-medium" style={{ color: 'var(--apple-label-secondary)' }}>
                    {row.label}
                  </td>
                  {compareItems.map((it) => (
                    <td key={it.id} className="numeric py-2 font-semibold">
                      {row.render(it)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SheetDialog>

      {/* 매물 텍스트 등록 시트 (#13 AppleSelectMenu, #36 클립보드 붙여넣기 + DONE 시뮬레이션 CTA) */}
      <SheetDialog open={addSheetOpen} title="매물 등록" onClose={() => setAddSheetOpen(false)} fullHeight>
        {formStep !== 'DONE' && (
          <div className="mb-3 flex flex-col gap-1.5 px-0.5">
            <div className="flex items-center justify-between" style={{ fontSize: 'var(--text-caption)' }}>
              <span className="font-semibold" style={{ color: 'var(--apple-blue-text)' }}>
                {formStep === 'PASTE' ? '1 / 2 단계' : '2 / 2 단계'}
              </span>
              <span style={{ color: 'var(--apple-label-tertiary)' }}>
                {formStep === 'PASTE' ? '텍스트 입력' : '정보 확인'}
              </span>
            </div>
            <div className="apple-progress-track" aria-hidden="true">
              <div
                className="apple-progress-fill"
                style={{
                  transform: formStep === 'PASTE' ? 'scaleX(0.5)' : 'scaleX(1)',
                  background: 'var(--apple-blue-button)',
                }}
              />
            </div>
          </div>
        )}

        {formStep === 'DONE' ? (
          <div className="card flex flex-col items-center gap-4 px-5 py-8 text-center">
            <CheckCircle2 size={36} strokeWidth={1.6} style={{ color: 'var(--apple-green-graphic)' }} aria-hidden="true" />
            <div>
              <p className="m-0 font-bold" style={{ fontSize: 'var(--text-title)' }}>
                등록 완료
              </p>
              {lastCreatedSummary && (
                <p
                  className="numeric m-0 mt-1"
                  style={{ fontSize: 'var(--text-subhead)', color: 'var(--apple-label-secondary)', textAlign: 'center' }}
                >
                  {lastCreatedSummary}
                </p>
              )}
            </div>
            <div className="flex w-full flex-col gap-2 pt-2">
              {lastCreatedItem && (
                <button
                  type="button"
                  onClick={() => {
                    setAddSheetOpen(false);
                    onApplyToSimulator(lastCreatedItem);
                  }}
                  className="apple-btn-primary apple-pressable flex w-full items-center justify-center gap-1.5"
                  style={{ fontSize: 'var(--text-subhead)' }}
                >
                  <span>방금 등록한 매물로 시뮬레이션</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </button>
              )}
              <div className="grid w-full grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleOpenAddSheet}
                  className="apple-btn-secondary apple-pressable"
                  style={{ fontSize: 'var(--text-subhead)' }}
                >
                  추가 등록
                </button>
                <button
                  type="button"
                  onClick={() => setAddSheetOpen(false)}
                  className="apple-btn-secondary apple-pressable"
                  style={{ fontSize: 'var(--text-subhead)' }}
                >
                  목록으로 돌아가기
                </button>
              </div>
            </div>
          </div>
        ) : formStep === 'PASTE' ? (
          <div className="flex flex-col gap-3 pb-6">
            <div className="card p-4">
              <div className="mb-2 flex items-center justify-between">
                <span style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}>
                  부동산 문자·네이버 텍스트
                </span>
                <button
                  type="button"
                  onClick={() => void handlePasteFromClipboard()}
                  className="apple-pressable inline-flex items-center gap-1 rounded-full border-0 px-2.5 font-semibold"
                  style={{
                    minHeight: 'var(--touch-min)',
                    fontSize: 'var(--text-caption)',
                    background: 'var(--apple-blue-tint)',
                    color: 'var(--apple-blue-text)',
                  }}
                >
                  <ClipboardPaste size={13} aria-hidden="true" />
                  <span>클립보드 붙여넣기</span>
                </button>
              </div>
              <textarea
                rows={4}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder="예: 포레온 305동 59A 18층 남향 23억 5,000 공실"
                className="apple-input w-full resize-y p-3"
                style={{ fontSize: 'var(--text-subhead)' }}
              />
              {formError && (
                <p role="alert" className="m-0 mt-2" style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-red-text)' }}>
                  {formError}
                </p>
              )}
              <button
                type="button"
                onClick={handleParseText}
                className="apple-btn-primary apple-pressable mt-3 flex w-full items-center justify-center gap-1.5"
                style={{ fontSize: 'var(--text-subhead)' }}
              >
                <span>자동 추출</span>
                <ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                setParseNotes([]);
                setFormStep('CONFIRM');
              }}
              className="apple-btn-secondary apple-pressable w-full"
              style={{ fontSize: 'var(--text-subhead)' }}
            >
              직접 입력
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmitNewListing} noValidate className="flex flex-col gap-3 pb-6">
            {parseNotes.length > 0 && (
              <p className="m-0 px-1" style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-blue-text)' }}>
                {parseNotes.join(' · ')}
              </p>
            )}

            <div className="card flex flex-col gap-3.5 p-4">
              <div className="flex flex-col gap-1">
                <span style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}>단지</span>
                <AppleSelectMenu
                  ariaLabel="단지 선택"
                  value={formComplex}
                  options={COMPLEX_SELECT_OPTIONS}
                  onChange={setFormComplex}
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="flex flex-col gap-1">
                  <span style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}>동</span>
                  <input
                    type="text"
                    value={formBuilding}
                    aria-invalid={fieldErrors.building ? 'true' : undefined}
                    onChange={(e) => {
                      setFormBuilding(e.target.value);
                      if (fieldErrors.building) setFieldErrors((prev) => ({ ...prev, building: undefined }));
                    }}
                    onBlur={() => {
                      const clean = normalizeBuildingInput(formBuilding);
                      setFormBuilding(clean);
                      setFieldErrors((prev) => ({
                        ...prev,
                        building: clean ? undefined : '동 번호를 입력해 주세요 (예: 305동).',
                      }));
                    }}
                    placeholder="305동"
                    className={`apple-input px-3 ${fieldErrors.building ? 'input-error' : ''}`}
                  />
                  {fieldErrors.building && (
                    <span role="alert" style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-red-text)' }}>
                      {fieldErrors.building}
                    </span>
                  )}
                </label>
                <label className="flex flex-col gap-1">
                  <span style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}>전용(㎡)</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    value={formAreaM2}
                    aria-invalid={fieldErrors.areaM2 ? 'true' : undefined}
                    onChange={(e) => {
                      setFormAreaM2(e.target.value);
                      if (fieldErrors.areaM2) setFieldErrors((prev) => ({ ...prev, areaM2: undefined }));
                    }}
                    onBlur={() => {
                      const num = Number(formAreaM2);
                      setFieldErrors((prev) => ({
                        ...prev,
                        areaM2: Number.isFinite(num) && num >= 20 && num <= 200 ? undefined : '20~200㎡ 숫자로 입력해 주세요.',
                      }));
                    }}
                    className={`apple-input px-3 text-right ${fieldErrors.areaM2 ? 'input-error' : ''}`}
                  />
                  {fieldErrors.areaM2 && (
                    <span role="alert" style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-red-text)' }}>
                      {fieldErrors.areaM2}
                    </span>
                  )}
                </label>
              </div>

              <label className="flex flex-col gap-1">
                <span style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}>층·향</span>
                <input
                  type="text"
                  value={formFloorInfo}
                  onChange={(e) => setFormFloorInfo(e.target.value)}
                  placeholder="18층 · 남향"
                  className="apple-input px-3"
                />
              </label>

              <NumericManwonInput
                label="호가"
                value={formPriceManwon}
                onChange={setFormPriceManwon}
                quickSteps={[-5000, -1000, 1000, 5000]}
                required
              />

              <NumericManwonInput label="KB 시가 (선택)" value={formKbManwon} onChange={setFormKbManwon} />

              <div className="flex flex-col gap-1">
                <span style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}>입주 상태</span>
                <AppleSelectMenu
                  ariaLabel="입주 상태 선택"
                  value={formOccupancy}
                  options={OCCUPANCY_SELECT_OPTIONS}
                  onChange={setFormOccupancy}
                />
              </div>

              <label className="flex flex-col gap-1">
                <span style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}>메모</span>
                <input
                  type="text"
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="수리 상태·특이사항"
                  className="apple-input px-3"
                />
              </label>
            </div>

            {formError && (
              <p role="alert" className="m-0 px-1" style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-red-text)' }}>
                {formError}
              </p>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setFormStep('PASTE')} className="apple-btn-secondary apple-pressable">
                다시 추출
              </button>
              <button type="submit" disabled={submittingNew} className="apple-btn-primary apple-pressable">
                {submittingNew ? '정보 확인 및 등록 중...' : '등록'}
              </button>
            </div>
          </form>
        )}
      </SheetDialog>

      {/* #20 포레온 동별 단지·역·학교 안내 시트 */}
      <SheetDialog
        open={buildingInfoSheet !== null}
        title={buildingInfoSheet ? `올림픽파크포레온 ${buildingInfoSheet.buildingNumber}동` : '동 정보'}
        onClose={() => setBuildingInfoSheet(null)}
      >
        {buildingInfoSheet && (
          <div className="flex flex-col gap-3">
            <div className="card divide-y" style={{ borderColor: 'var(--apple-separator)' }}>
              <div className="flex items-center justify-between px-4 py-3">
                <span style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}>소속 단지</span>
                <span className="font-semibold" style={{ fontSize: 'var(--text-subhead)' }}>
                  {buildingInfoSheet.complexLabel}
                </span>
              </div>
              <div className="flex items-center justify-between px-4 py-3">
                <span style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}>가까운 역</span>
                <span className="font-semibold text-right" style={{ fontSize: 'var(--text-subhead)' }}>
                  {buildingInfoSheet.nearestStation} · {buildingInfoSheet.stationWalkNote}
                </span>
              </div>
              <div className="flex items-center justify-between px-4 py-3">
                <span style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}>초등학교</span>
                <span className="font-semibold" style={{ fontSize: 'var(--text-subhead)' }}>
                  {buildingInfoSheet.elementarySchool}
                </span>
              </div>
              <div className="px-4 py-3">
                <span
                  className="block mb-1"
                  style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}
                >
                  동·단지 특징
                </span>
                <ul className="m-0 flex flex-col gap-1 pl-4" style={{ fontSize: 'var(--text-subhead)' }}>
                  {buildingInfoSheet.highlights.map((h) => (
                    <li key={h}>{h}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}
      </SheetDialog>
    </div>
  );
}
