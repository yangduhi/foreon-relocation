import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowUpDown,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Plus,
  SlidersHorizontal,
  Star,
} from 'lucide-react';
import { type AreaBandKey, isForeonComplex, isInAreaBand } from '../domain/schema';
import type { CreateListingInput } from '../ports';
import { parseListingText } from '../services/regexListingParser';
import type {
  AssetProfile,
  BenchmarkPriceItem,
  DeltaBriefingSummary,
  ListingItem,
  OccupancyStatus,
  PrimaryComplexCode,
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
  formatCompactEok,
  formatKstShort,
  formatManwonShort,
  getDataSourceLabel,
  getOccupancyLabel,
  getSyncStatusLabel,
  sanitizeExternalUrl,
} from '../utils/format';
import {
  getListingSortLabel,
  LISTING_SORT_OPTIONS,
  type ListingSortKey,
  sortListings,
} from '../utils/listingSort';
import { NumericManwonInput } from './shared/NumericManwonInput';
import { SheetDialog } from './shared/SheetDialog';

type ComplexSegment = 'ALL' | 'GODEOK_74' | 'FOREON_59' | 'FOREON_84' | 'GODEOK_XI_REF';
type XiAreaSub = 'ALL' | '59' | '74' | '84';

interface Tab2ListingsProps {
  assetProfile: AssetProfile;
  deltaBriefing: DeltaBriefingSummary;
  listings: ListingItem[];
  syncStatus: SyncStatusItem[];
  benchmarkPrices: BenchmarkPriceItem[];
  isOfflineReadOnly: boolean;
  onCreateListing: (input: CreateListingInput) => Promise<void>;
  onUpdateListing: (
    id: string,
    patch: Partial<Pick<ListingItem, 'notes' | 'rating' | 'kbAssessedPriceManwon' | 'occupancyStatus' | 'isActive'>>
  ) => Promise<void>;
  onApplyToSimulator: (listing: ListingItem) => void;
  onSaveBenchmarkPrices: (nextItems: BenchmarkPriceItem[]) => Promise<void>;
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

function PriceSparkline({ item }: { item: ListingItem }) {
  const pts = item.priceHistory;
  if (pts.length < 4) return null;

  const prices = pts.map((p) => p.priceManwon);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const range = Math.max(1, max - min);
  const width = 280;
  const height = 48;
  const padX = 6;
  const padY = 6;

  const coords = pts.map((p, idx) => {
    const x = padX + (idx / Math.max(1, pts.length - 1)) * (width - padX * 2);
    const y = height - padY - ((p.priceManwon - min) / range) * (height - padY * 2);
    return { x, y };
  });

  const pathD = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');
  const summaryText = `최근 ${pts.length}회 호가 추이: 최저 ${min.toLocaleString()}만원, 최고 ${max.toLocaleString()}만원`;

  return (
    <div className="mb-2">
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
          <circle key={i} cx={c.x} cy={c.y} r={i === coords.length - 1 ? 3 : 2} fill="var(--apple-blue)" />
        ))}
      </svg>
      <span className="sr-only">{summaryText}</span>
    </div>
  );
}

const OCCUPANCY_SHORT: Record<OccupancyStatus, string> = {
  VACANT: '공실',
  MOVE_OUT_AGREED: '입주 협의',
  TENANT_BLOCKED: '전세 승계',
};

export function Tab2Listings({
  assetProfile,
  deltaBriefing,
  listings,
  syncStatus,
  benchmarkPrices,
  isOfflineReadOnly,
  onCreateListing,
  onUpdateListing,
  onApplyToSimulator,
  onSaveBenchmarkPrices,
}: Tab2ListingsProps) {
  const [segment, setSegment] = useState<ComplexSegment>('ALL');
  const [xiAreaSub, setXiAreaSub] = useState<XiAreaSub>('ALL');
  const [liveInOnly, setLiveInOnly] = useState(true);
  const [priceDropOnly, setPriceDropOnly] = useState(false);
  const [includeInactive, setIncludeInactive] = useState(false);
  const [sortKey, setSortKey] = useState<ListingSortKey>('PRICE_ASC');
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [visibleCount, setVisibleCount] = useState(20);

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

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
    (liveInOnly ? 1 : 0) + (priceDropOnly ? 1 : 0) + (includeInactive ? 1 : 0);

  const summaryPrices = useMemo(
    () => resolveBaselinePrices({ assetProfile, deltaBriefing, listings }),
    [assetProfile, deltaBriefing, listings]
  );

  // 매물 탭 상단 가격 요약은 실거주 필터·호가 인하 필터와 무관하게 전체 활성 매물 기준
  const allSummaryPrices = useMemo(
    () => computeAllListingsSummaryPrices(listings),
    [listings]
  );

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

  // 고덕자이 참고 단지(GODEOK_XI_REFERENCE) 전용 집계 — 브리핑/세금/대출 계산과 완전 분리
  // 가격 요약은 실거주 필터와 무관하게 전체 활성 매물 기준
  const xiStats = useMemo(() => {
    const allActive = listings.filter((item) => {
      if (!isGodeokXiListing(item)) return false;
      if (!includeInactive && !item.isActive) return false;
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
    const filteredBase = allActive.filter((item) => {
      if (liveInOnly && item.occupancyStatus === 'TENANT_BLOCKED') return false;
      if (priceDropOnly && getPriceDelta(item).tone !== 'down') return false;
      return true;
    });
    return {
      all: filteredBase.length,
      a59: pickBand('A59'),
      a74: pickBand('A74'),
      a84: pickBand('A84'),
    };
  }, [listings, includeInactive, liveInOnly, priceDropOnly]);

  const filteredListings = useMemo(() => {
    const filtered = listings.filter((item) => {
      if (!includeInactive && !item.isActive) return false;
      if (liveInOnly && item.occupancyStatus === 'TENANT_BLOCKED') return false;
      if (priceDropOnly && getPriceDelta(item).tone !== 'down') return false;

      const isXi = isGodeokXiListing(item);
      if (segment === 'GODEOK_XI_REF') {
        if (!isXi) return false;
        if (xiAreaSub === '59') return isInAreaBand(item.areaM2, 'A59');
        if (xiAreaSub === '74') return isInAreaBand(item.areaM2, 'A74');
        if (xiAreaSub === '84') return isInAreaBand(item.areaM2, 'A84');
        return true;
      }

      // 기존 세그먼트(전체 / 고덕74 / 포레59 / 포레84)에는 참고 단지를 섞지 않음
      if (isXi) return false;

      if (segment === 'GODEOK_74') {
        return isGodeok74Listing(item);
      }
      if (segment === 'FOREON_59') {
        return isForeonComplex(item.complex) && isInAreaBand(item.areaM2, 'A59');
      }
      if (segment === 'FOREON_84') {
        return isForeonComplex(item.complex) && isInAreaBand(item.areaM2, 'A84');
      }
      return true;
    });
    return sortListings(filtered, sortKey);
  }, [listings, segment, xiAreaSub, liveInOnly, priceDropOnly, includeInactive, sortKey]);

  useEffect(() => {
    setVisibleCount(20);
  }, [segment, xiAreaSub, liveInOnly, priceDropOnly, includeInactive, sortKey]);

  const visibleListings = useMemo(
    () => filteredListings.slice(0, visibleCount),
    [filteredListings, visibleCount]
  );

  const activeFilterChips = useMemo(() => {
    const items: string[] = [];
    if (segment === 'GODEOK_74') items.push('고덕74');
    else if (segment === 'FOREON_59') items.push('포레59');
    else if (segment === 'FOREON_84') items.push('포레84');
    else if (segment === 'GODEOK_XI_REF') items.push(xiAreaSub === 'ALL' ? '자이 참고' : `자이 ${xiAreaSub}㎡`);
    if (priceDropOnly) items.push('호가 인하');
    if (includeInactive) items.push('완료 포함');
    if (!liveInOnly) items.push('전세 승계 포함');
    if (sortKey !== 'PRICE_ASC') items.push(getListingSortLabel(sortKey));
    return items;
  }, [segment, xiAreaSub, liveInOnly, priceDropOnly, includeInactive, sortKey]);

  const resetAllFilters = () => {
    setSegment('ALL');
    setXiAreaSub('ALL');
    setLiveInOnly(true);
    setPriceDropOnly(false);
    setIncludeInactive(false);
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
    // 테슬러의 법칙: 현재 보고 있는 세그먼트에 맞춰 단지·평형 기본값 자동 설정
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
    if (!cleanBuilding) {
      nextFieldErrors.building = '동 번호를 입력해 주세요 (예: 305동).';
    }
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
      await onCreateListing({
        complex: formComplex,
        dataSource: 'PARSED_ASKING',
        building: formBuilding.trim(),
        areaM2: areaNum,
        floorInfo: formFloorInfo.trim() || '층 미기재',
        priceManwon: formPriceManwon,
        kbAssessedPriceManwon: formKbManwon,
        occupancyStatus: formOccupancy,
        isActive: true,
        notes: formNotes.trim(),
        rating: 3,
      });
      const complexShort =
        formComplex === 'GODEOK_XI_REFERENCE'
          ? '고덕자이'
          : formComplex === 'GODEOK_CENTRAL_IPARK'
            ? '고센아'
            : '포레온';
      setLastCreatedSummary(`${complexShort} ${formBuilding.trim()} ${areaNum}㎡ · ${formatCompactEok(formPriceManwon)}`);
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

  const handleSaveNote = async (item: ListingItem) => {
    setSavingId(item.id);
    try {
      await onUpdateListing(item.id, { notes: draftNotes[item.id] ?? item.notes });
    } finally {
      setSavingId(null);
    }
  };

  const handleBenchmarkChange = (idx: number, patch: Partial<BenchmarkPriceItem>) => {
    setDraftBenchmarks((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
    setBenchmarkDirty(true);
  };

  const handleSaveBenchmarks = async () => {
    setBenchmarkSaving(true);
    try {
      await onSaveBenchmarkPrices(draftBenchmarks);
      setBenchmarkDirty(false);
    } finally {
      setBenchmarkSaving(false);
    }
  };

  return (
    <div className="flex w-full min-w-0 flex-col gap-4 pb-4">
      {/* 1. 슬림 3대 최저가 요약 스트립 (중첩 박스 없음, 실거주 필터 무관 전체 활성 매물 기준) */}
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

      {/* 2. 단지·평형 세그먼트 + 별도 '자이 참고' 세그먼트 */}
      <section className="flex w-full min-w-0 flex-col gap-2" aria-label="매물 필터">
        <div className="flex w-full min-w-0 items-center gap-1.5">
          <div
            role="tablist"
            aria-label="단지 및 평형 필터"
            className="grid min-w-0 flex-1 gap-0.5 rounded-[0.625rem] p-0.5"
            style={{
              background: 'var(--apple-bg-tertiary)',
              gridTemplateColumns: '0.82fr 1fr 1fr 1fr 1.24fr',
            }}
          >
            {(
              [
                { id: 'ALL', label: '전체' },
                { id: 'GODEOK_74', label: '고덕74' },
                { id: 'FOREON_59', label: '포레59' },
                { id: 'FOREON_84', label: '포레84' },
                { id: 'GODEOK_XI_REF', label: '자이 참고' },
              ] as Array<{ id: ComplexSegment; label: string }>
            ).map((tab) => {
              const active = segment === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSegment(tab.id)}
                  className="apple-pressable min-w-0 overflow-hidden rounded-[0.5rem] border-0 px-1 font-semibold"
                  style={{
                    minHeight: '2.15rem',
                    fontSize: '0.72rem',
                    background: active ? 'var(--apple-bg-secondary)' : 'transparent',
                    color: active ? 'var(--apple-label-primary)' : 'var(--apple-label-secondary)',
                    boxShadow: active ? 'var(--shadow-card)' : 'none',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setFilterSheetOpen(true)}
            aria-label={`조건 필터 (${activeFilterCount})`}
            className="apple-pressable flex h-[2.75rem] shrink-0 items-center gap-1 rounded-[0.625rem] border-0 px-2.5 font-medium"
            style={{
              background: 'var(--apple-bg-tertiary)',
              color: 'var(--apple-label-primary)',
              fontSize: 'var(--text-caption)',
              whiteSpace: 'nowrap',
            }}
          >
            <SlidersHorizontal size={14} strokeWidth={1.6} aria-hidden="true" />
            <span className="numeric">{activeFilterCount}</span>
          </button>
        </div>

        {/* 자이 참고 전용 요약 + 전용면적 필터 (59 / 74 / 84) */}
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

            <div className="flex items-center justify-between gap-2 px-0.5">
              <div
                role="tablist"
                aria-label="고덕자이 전용면적"
                className="grid flex-1 grid-cols-4 gap-0.5 rounded-[0.5625rem] p-[3px]"
                style={{ background: 'var(--apple-bg-tertiary)' }}
              >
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
                      role="tab"
                      aria-selected={active}
                      onClick={() => setXiAreaSub(sub.id)}
                      className="apple-pressable numeric rounded-[0.4rem] border-0 px-1 font-medium"
                      style={{
                        minHeight: '1.9rem',
                        fontSize: 'var(--text-caption)',
                        textAlign: 'center',
                        background: active ? 'var(--apple-bg-secondary)' : 'transparent',
                        color: active ? 'var(--apple-label-primary)' : 'var(--apple-label-secondary)',
                        boxShadow: active ? 'var(--shadow-card)' : 'none',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {sub.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <p className="m-0 px-1" style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}>
              참고 비교용 · 브리핑 최저가 미포함
            </p>
          </div>
        )}

        <div className="flex w-full items-center justify-between gap-2 px-0.5">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span
              className="min-w-0 truncate numeric"
              style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)', textAlign: 'left' }}
            >
              {activeFilterChips.length > 0
                ? `${activeFilterChips.join(' · ')} · ${filteredListings.length}건`
                : `전체 ${filteredListings.length}건`}
            </span>
            {activeFilterChips.length > 0 && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="apple-pressable shrink-0 border-0 bg-transparent px-1 font-semibold"
                style={{
                  minHeight: 'var(--touch-min)',
                  fontSize: 'var(--text-caption)',
                  color: 'var(--apple-blue-text)',
                  whiteSpace: 'nowrap',
                }}
              >
                초기화
              </button>
            )}
          </div>

          <label
            className="relative flex shrink-0 items-center gap-1 rounded-[0.625rem] px-2.5"
            style={{
              minHeight: 'var(--touch-min)',
              background: 'var(--apple-bg-tertiary)',
              color: 'var(--apple-label-primary)',
            }}
          >
            <ArrowUpDown size={13} strokeWidth={1.7} style={{ color: 'var(--apple-label-secondary)' }} aria-hidden="true" />
            <select
              aria-label="매물 정렬 기준"
              value={sortKey}
              onChange={(e) => setSortKey(e.target.value as ListingSortKey)}
              className="cursor-pointer appearance-none border-0 bg-transparent pr-1 font-medium outline-none"
              style={{
                minHeight: 'var(--touch-min)',
                fontSize: 'var(--text-caption)',
                color: 'var(--apple-label-primary)',
              }}
            >
              {LISTING_SORT_OPTIONS.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      {/* 3. Apple Stocks 스타일 매물 그룹 리스트 (행 탭 시 확장) */}
      {filteredListings.length === 0 ? (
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
              const noteDirty = noteValue !== item.notes;
              const isXi = isGodeokXiListing(item);
              const shortComplex = isXi
                ? '고덕자이'
                : isGodeokIparkListing(item)
                  ? '고센아'
                  : '포레온';

              return (
                <li
                  key={item.id}
                  style={{ borderTop: idx === 0 ? 'none' : '1px solid var(--apple-separator)' }}
                >
                  {/* 2줄 요약 행 (탭해서 상세/메모/대입 펼치기) */}
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() => setExpandedId(isExpanded ? null : item.id)}
                    className="apple-pressable flex w-full items-center justify-between gap-3 border-0 bg-transparent px-4 py-3 text-left"
                    style={{ color: 'var(--apple-label-primary)' }}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-1.5">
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
                      </div>
                      <p
                        className="m-0 mt-0.5 truncate"
                        style={{
                          fontSize: 'var(--text-caption)',
                          color: 'var(--apple-label-secondary)',
                        }}
                      >
                        {item.floorInfo} ·{' '}
                        <span style={{ color: isBlocked ? 'var(--apple-red-text)' : undefined }}>
                          {OCCUPANCY_SHORT[item.occupancyStatus]}
                        </span>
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

                  {/* 펼쳐진 상세 영역 */}
                  {isExpanded && (
                    <div
                      className="flex flex-col gap-3 px-4 pb-4 pt-3"
                      style={{
                        borderTop: '1px solid var(--apple-separator)',
                        background: 'var(--apple-bg-grouped)',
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

                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center" role="group" aria-label={`${item.building} 별점`}>
                          {([1, 2, 3, 4, 5] as const).map((star) => (
                            <button
                              key={star}
                              type="button"
                              disabled={isOfflineReadOnly}
                              onClick={() => void onUpdateListing(item.id, { rating: star })}
                              aria-label={`${star}점`}
                              aria-pressed={item.rating >= star}
                              className="apple-pressable flex h-11 w-9 items-center justify-center border-0 bg-transparent p-0"
                              style={{ minHeight: 'var(--touch-min)' }}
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

                        <button
                          type="button"
                          onClick={() => onApplyToSimulator(item)}
                          className="apple-btn-primary apple-pressable flex items-center gap-1 px-3.5"
                          style={{ minHeight: 'var(--touch-min)', fontSize: 'var(--text-caption)', whiteSpace: 'nowrap' }}
                        >
                          <span>시뮬레이터 대입</span>
                          <ArrowRight size={13} strokeWidth={1.75} aria-hidden="true" />
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          disabled={isOfflineReadOnly}
                          aria-label={`${item.building} 임장 메모`}
                          placeholder="메모"
                          value={noteValue}
                          onChange={(e) =>
                            setDraftNotes((prev) => ({ ...prev, [item.id]: e.target.value }))
                          }
                          className="apple-input flex-1 px-3"
                          style={{ minHeight: 'var(--touch-min)', fontSize: 'var(--text-caption)' }}
                        />
                        {noteDirty && !isOfflineReadOnly && (
                          <button
                            type="button"
                            disabled={savingId === item.id}
                            onClick={() => void handleSaveNote(item)}
                            className="apple-btn-secondary apple-pressable shrink-0 px-3"
                            style={{ minHeight: 'var(--touch-min)', fontSize: 'var(--text-caption)' }}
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
          {filteredListings.length > visibleCount && (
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
                더보기 (남은 {(filteredListings.length - visibleCount).toLocaleString()}건)
              </button>
            </div>
          )}
        </section>
      )}

      {/* 4. 비교군 벤치마크 (기본 접힘) */}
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
            {draftBenchmarks.map((item, idx) => (
              <div
                key={item.complex}
                className="flex flex-col gap-2 pt-3"
                style={{ borderTop: idx === 0 ? 'none' : '1px solid var(--apple-separator)' }}
              >
                <span className="font-semibold" style={{ fontSize: 'var(--text-subhead)' }}>
                  {item.label}
                </span>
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
                  style={{ minHeight: '2.4rem', fontSize: 'var(--text-caption)' }}
                />
              </div>
            ))}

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

      {/* 조건 필터 시트 */}
      <SheetDialog open={filterSheetOpen} title="필터" onClose={() => setFilterSheetOpen(false)}>
        <div className="card overflow-hidden">
          {[
            { label: '실거주 가능만', checked: liveInOnly, onToggle: () => setLiveInOnly((v) => !v) },
            { label: '호가 인하만', checked: priceDropOnly, onToggle: () => setPriceDropOnly((v) => !v) },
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
      </SheetDialog>

      {/* 매물 텍스트 등록 시트 — 목표 그라데이션(2단계 진행 표시) + 피크엔드(완료 화면) */}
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
            <CheckCircle2
              size={36}
              strokeWidth={1.6}
              style={{ color: 'var(--apple-green-graphic)' }}
              aria-hidden="true"
            />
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
            <div className="grid w-full grid-cols-2 gap-2 pt-2">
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
                className="apple-btn-primary apple-pressable"
                style={{ fontSize: 'var(--text-subhead)' }}
              >
                목록으로 돌아가기
              </button>
            </div>
          </div>
        ) : formStep === 'PASTE' ? (
          <div className="flex flex-col gap-3 pb-6">
            <div className="card p-4">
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
              <label className="flex flex-col gap-1">
                <span style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}>단지</span>
                <select
                  value={formComplex}
                  onChange={(e) => setFormComplex(e.target.value as PrimaryComplexCode)}
                  className="apple-input px-3"
                >
                  <option value="OLYMPIC_PARK_FOREON">올림픽파크포레온</option>
                  <option value="GODEOK_CENTRAL_IPARK">고덕센트럴아이파크</option>
                  <option value="GODEOK_XI_REFERENCE">고덕자이 (참고)</option>
                </select>
              </label>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="flex flex-col gap-1">
                  <span style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}>동</span>
                  <input
                    type="text"
                    value={formBuilding}
                    aria-invalid={fieldErrors.building ? 'true' : undefined}
                    onChange={(e) => {
                      setFormBuilding(e.target.value);
                      if (fieldErrors.building) {
                        setFieldErrors((prev) => ({ ...prev, building: undefined }));
                      }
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
                    <span role="alert" style={{ fontSize: 'var(--text-micro)', color: 'var(--apple-red-text)' }}>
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
                      if (fieldErrors.areaM2) {
                        setFieldErrors((prev) => ({ ...prev, areaM2: undefined }));
                      }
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
                    <span role="alert" style={{ fontSize: 'var(--text-micro)', color: 'var(--apple-red-text)' }}>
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

              <NumericManwonInput
                label="KB 시가 (선택)"
                value={formKbManwon}
                onChange={setFormKbManwon}
              />

              <label className="flex flex-col gap-1">
                <span style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}>입주 상태</span>
                <select
                  value={formOccupancy}
                  onChange={(e) => setFormOccupancy(e.target.value as OccupancyStatus)}
                  className="apple-input px-3"
                >
                  <option value="VACANT">공실 · 즉시 입주</option>
                  <option value="MOVE_OUT_AGREED">퇴거 협의</option>
                  <option value="TENANT_BLOCKED">전세 승계 (실거주 불가)</option>
                </select>
              </label>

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
              <button
                type="button"
                onClick={() => setFormStep('PASTE')}
                className="apple-btn-secondary apple-pressable"
              >
                다시 추출
              </button>
              <button
                type="submit"
                disabled={submittingNew}
                className="apple-btn-primary apple-pressable"
              >
                {submittingNew ? '정보 확인 및 등록 중...' : '등록'}
              </button>
            </div>
          </form>
        )}
      </SheetDialog>
    </div>
  );
}
