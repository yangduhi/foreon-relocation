import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarPlus,
  ChevronDown,
  ChevronUp,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { ShowToastOptions } from '../hooks/useDashboardController';
import type {
  AssetProfile,
  BankConsultLogItem,
  ChecklistItem,
  InterestType,
  MovingBudgetItem,
  PermitDocItem,
  RuleConfig,
  StockScheduleState,
  StockTrancheItem,
  TimelineDates,
} from '../types/domain';
import { getInterestTypeLabel } from '../utils/format';
import { triggerHaptic } from '../utils/haptics';
import { buildRelocationIcs, downloadTextFile } from '../utils/icsExport';
import { evaluateTimelineDeadlines, formatDDay } from '../utils/timeline';
import { AppleSelectMenu } from './shared/AppleSelectMenu';

interface Tab4ExecutionProps {
  assetProfile: AssetProfile;
  ruleConfig: RuleConfig;
  timelineDates: TimelineDates;
  checklist: ChecklistItem[];
  stockSchedule: StockScheduleState;
  docBoard: PermitDocItem[];
  movingBudgetSheet: MovingBudgetItem[];
  bankConsultLogs: BankConsultLogItem[];
  isOfflineReadOnly: boolean;
  onSaveTimelineDates: (next: TimelineDates) => Promise<boolean>;
  onUpdateChecklistItem: (
    id: string,
    patch: Partial<Pick<ChecklistItem, 'owner' | 'completed' | 'dueDate' | 'memo'>>
  ) => Promise<void>;
  onSaveStockSchedule: (next: StockScheduleState) => Promise<boolean>;
  onSaveDocBoard: (next: PermitDocItem[]) => Promise<boolean>;
  onSaveMovingBudgetAndSync: (
    nextItems: MovingBudgetItem[],
    syncTotals?: {
      movingAndStorageManwon: number;
      interiorReserve59Manwon: number;
      interiorReserve84Manwon: number;
    }
  ) => Promise<boolean>;
  onSaveBankConsultLogs: (next: BankConsultLogItem[]) => Promise<boolean>;
  onApplyBankQuote?: (quotedRatePct: number, interestType: InterestType, bankName: string) => void;
  onShowToast?: (message: string, opts?: ShowToastOptions) => void;
}

const OWNER_OPTIONS = [
  { value: 'SPOUSE_A' as const, label: '양두희' },
  { value: 'SPOUSE_B' as const, label: '최수인' },
  { value: 'JOINT' as const, label: '공동' },
];

const STOCK_OWNER_OPTIONS = [
  { value: 'SPOUSE_A' as const, label: '양두희' },
  { value: 'SPOUSE_B' as const, label: '최수인' },
];

const OWNER_SHORT: Record<'SPOUSE_A' | 'SPOUSE_B' | 'JOINT', string> = {
  SPOUSE_A: '양두희',
  SPOUSE_B: '최수인',
  JOINT: '공동',
};

const BUDGET_CATEGORY_LABEL: Record<MovingBudgetItem['category'], string> = {
  MOVING: '이사',
  STORAGE: '보관이사',
  TEMP_STAY: '임시거주',
  INTERIOR_59: '인테리어 59',
  INTERIOR_84: '인테리어 84',
  ETC: '기타',
};

const BUDGET_CATEGORY_OPTIONS = (Object.keys(BUDGET_CATEGORY_LABEL) as MovingBudgetItem['category'][]).map(
  (c) => ({ value: c, label: BUDGET_CATEGORY_LABEL[c] })
);

const BANK_TYPE_OPTIONS = [
  { value: 'PERIODIC_5Y' as const, label: '5년 주기형' },
  { value: 'MIXED_5Y' as const, label: '5년 혼합형' },
  { value: 'VARIABLE' as const, label: '변동형' },
];

const PHASE_CHUNKS = [
  { id: 'prep', label: '사전', phases: [1, 2] },
  { id: 'contract', label: '계약', phases: [3, 4, 5] },
  { id: 'closing', label: '잔금', phases: [6, 7] },
] as const;

type CheckFilterKey = 'ALL' | 'INCOMPLETE' | 'SPOUSE_A' | 'SPOUSE_B' | 'JOINT';

function isDocExpiringOrOld(issuedDate: string | null): boolean {
  if (!issuedDate || !/^\d{4}-\d{2}-\d{2}$/.test(issuedDate)) return false;
  const ts = Date.parse(`${issuedDate}T00:00:00+09:00`);
  if (!Number.isFinite(ts)) return false;
  const ageDays = Math.floor((Date.now() - ts) / (24 * 60 * 60 * 1000));
  return ageDays >= 60;
}

export function Tab4Execution({
  assetProfile,
  ruleConfig,
  timelineDates,
  checklist,
  stockSchedule,
  docBoard,
  movingBudgetSheet,
  bankConsultLogs,
  isOfflineReadOnly,
  onSaveTimelineDates,
  onUpdateChecklistItem,
  onSaveStockSchedule,
  onSaveDocBoard,
  onSaveMovingBudgetAndSync,
  onSaveBankConsultLogs,
  onApplyBankQuote,
  onShowToast,
}: Tab4ExecutionProps) {
  // 1. Timeline dates
  const [draftDates, setDraftDates] = useState<TimelineDates>(timelineDates);
  const [datesDirty, setDatesDirty] = useState(false);
  const [savingDates, setSavingDates] = useState(false);
  const [showDateInputs, setShowDateInputs] = useState(false);

  useEffect(() => {
    if (!datesDirty) setDraftDates(timelineDates);
  }, [timelineDates, datesDirty]);

  const timelineEval = useMemo(
    () => evaluateTimelineDeadlines(draftDates, ruleConfig.tempTwoHouseDisposalYearsRegulated),
    [draftDates, ruleConfig.tempTwoHouseDisposalYearsRegulated]
  );

  // #55 연대기 마일스톤 바 데이터
  const chronologicalMilestones = useMemo(() => {
    const raw = [
      { id: 'gp', label: '고덕 허가', date: draftDates.godeokPermitDate },
      { id: 'gc', label: '고덕 잔금', date: draftDates.godeokClosingDate },
      { id: 'fp', label: '포레온 허가', date: draftDates.foreonPermitDate },
      { id: 'fc', label: '포레온 잔금', date: draftDates.foreonClosingDate },
    ].filter((m): m is { id: string; label: string; date: string } => Boolean(m.date));
    return raw.sort((a, b) => a.date.localeCompare(b.date));
  }, [draftDates]);

  // 2. Checklist UI (#56 단계별 완료 카운트 + 담당자/미완료 필터)
  const [activeChunk, setActiveChunk] = useState<'prep' | 'contract' | 'closing'>('prep');
  const [checkFilter, setCheckFilter] = useState<CheckFilterKey>('ALL');
  const [expandedCheckId, setExpandedCheckId] = useState<string | null>(null);
  const [draftMemos, setDraftMemos] = useState<Record<string, string>>({});
  const [savingCheckId, setSavingCheckId] = useState<string | null>(null);

  const completedCheckCount = checklist.filter((c) => c.completed).length;
  const checklistPct = checklist.length > 0 ? Math.round((completedCheckCount / checklist.length) * 100) : 0;

  // 3. Collapsible execution boards (4 boards: stock, docs, budget, bank)
  const [openBoard, setOpenBoard] = useState<'stock' | 'docs' | 'budget' | 'bank' | null>(null);

  // #53 해외주식 분할매도 상태
  const [draftStock, setDraftStock] = useState<StockScheduleState>(stockSchedule);
  const [stockDirty, setStockDirty] = useState(false);
  const [savingStock, setSavingStock] = useState(false);
  const [newTrancheOwner, setNewTrancheOwner] = useState<'SPOUSE_A' | 'SPOUSE_B'>('SPOUSE_A');
  const [newTrancheYear, setNewTrancheYear] = useState(2027);
  const [newTrancheAccount, setNewTrancheAccount] = useState('');
  const [newTrancheEval, setNewTrancheEval] = useState(0);
  const [newTrancheCost, setNewTrancheCost] = useState(0);

  useEffect(() => {
    if (!stockDirty) setDraftStock(stockSchedule);
  }, [stockSchedule, stockDirty]);

  const stockSummary = useMemo(() => {
    const totalEval = draftStock.tranches.reduce((s, t) => s + t.plannedEvalManwon, 0);
    const totalCost = draftStock.tranches.reduce((s, t) => s + t.costBasisManwon, 0);
    const executedCount = draftStock.tranches.filter((t) => t.executed).length;
    return { totalEval, totalGain: Math.max(0, totalEval - totalCost), executedCount };
  }, [draftStock.tranches]);

  // Permit docs state
  const [draftDocs, setDraftDocs] = useState<PermitDocItem[]>(docBoard);
  const [docsDirty, setDocsDirty] = useState(false);
  const [savingDocs, setSavingDocs] = useState(false);
  const [expandedDocId, setExpandedDocId] = useState<string | null>(null);

  useEffect(() => {
    if (!docsDirty) setDraftDocs(docBoard);
  }, [docBoard, docsDirty]);

  const docsPreparedCount = draftDocs.filter((d) => d.prepared).length;
  const docsPct = draftDocs.length > 0 ? Math.round((docsPreparedCount / draftDocs.length) * 100) : 0;

  // Moving & interior budget state (#57 계약금 입력 + 인라인 수정 + 요약 바)
  const [draftBudget, setDraftBudget] = useState<MovingBudgetItem[]>(movingBudgetSheet);
  const [budgetDirty, setBudgetDirty] = useState(false);
  const [savingBudget, setSavingBudget] = useState(false);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [editingBudgetId, setEditingBudgetId] = useState<string | null>(null);
  const [newBudgetCat, setNewBudgetCat] = useState<MovingBudgetItem['category']>('MOVING');
  const [newBudgetTitle, setNewBudgetTitle] = useState('');
  const [newBudgetVendor, setNewBudgetVendor] = useState('');
  const [newBudgetEst, setNewBudgetEst] = useState(0);
  const [newBudgetDeposit, setNewBudgetDeposit] = useState(0);

  useEffect(() => {
    if (!budgetDirty) setDraftBudget(movingBudgetSheet);
  }, [movingBudgetSheet, budgetDirty]);

  const budgetSubtotals = useMemo(() => {
    let movingAndStorageManwon = 0;
    let interiorReserve59Manwon = 0;
    let interiorReserve84Manwon = 0;
    let totalEstimated = 0;
    let totalDepositPaid = 0;
    for (const item of draftBudget) {
      totalEstimated += item.estimatedManwon;
      totalDepositPaid += item.depositPaidManwon ?? 0;
      if (item.category === 'INTERIOR_59') interiorReserve59Manwon += item.estimatedManwon;
      else if (item.category === 'INTERIOR_84') interiorReserve84Manwon += item.estimatedManwon;
      else movingAndStorageManwon += item.estimatedManwon;
    }
    return {
      movingAndStorageManwon,
      interiorReserve59Manwon,
      interiorReserve84Manwon,
      totalEstimated,
      totalDepositPaid,
      remainingBalance: Math.max(0, totalEstimated - totalDepositPaid),
    };
  }, [draftBudget]);

  // Bank consult logs state (#58 최저 금리 하이라이트 + 인라인 수정 + 시뮬레이터 적용)
  const [draftBanks, setDraftBanks] = useState<BankConsultLogItem[]>(bankConsultLogs);
  const [bankDirty, setBankDirty] = useState(false);
  const [savingBank, setSavingBank] = useState(false);
  const [editingBankId, setEditingBankId] = useState<string | null>(null);
  const [newBankDate, setNewBankDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [newBankBranch, setNewBankBranch] = useState('');
  const [newBankCounselor, setNewBankCounselor] = useState('');
  const [newBankRate, setNewBankRate] = useState('4.5');
  const [newBankType, setNewBankType] = useState<InterestType>('PERIODIC_5Y');
  const [newBankCombined, setNewBankCombined] = useState(true);
  const [newBankDisposalMonths, setNewBankDisposalMonths] = useState('6');
  const [newBankMemo, setNewBankMemo] = useState('');

  useEffect(() => {
    if (!bankDirty) setDraftBanks(bankConsultLogs);
  }, [bankConsultLogs, bankDirty]);

  const lowestBankRate = useMemo(() => {
    const valid = draftBanks.map((b) => b.quotedRatePct).filter((r) => r > 0);
    return valid.length > 0 ? Math.min(...valid) : null;
  }, [draftBanks]);

  // #60 .ics 캘린더 내보내기
  const handleExportIcs = () => {
    const { content, eventCount } = buildRelocationIcs(draftDates, checklist);
    if (eventCount === 0) {
      onShowToast?.('내보낼 일정 또는 목표일이 없습니다. 먼저 날짜를 입력해 주세요.', { severity: 'warning' });
      return;
    }
    downloadTextFile('foreon-relocation-schedule.ics', content, 'text/calendar;charset=utf-8');
    triggerHaptic('success');
    onShowToast?.(`캘린더 일정 ${eventCount}건을 .ics 파일로 저장했습니다.`, { severity: 'success' });
  };

  const handleSaveDates = async () => {
    setSavingDates(true);
    try {
      const ok = await onSaveTimelineDates(draftDates);
      if (ok) {
        setDatesDirty(false);
        setShowDateInputs(false);
      }
    } finally {
      setSavingDates(false);
    }
  };

  const handleSaveChecklistMemo = async (item: ChecklistItem) => {
    setSavingCheckId(item.id);
    try {
      await onUpdateChecklistItem(item.id, { memo: draftMemos[item.id] ?? item.memo });
    } finally {
      setSavingCheckId(null);
    }
  };

  const handleAddTranche = () => {
    if (!newTrancheAccount.trim() && newTrancheEval <= 0) return;
    const item: StockTrancheItem = {
      id: `tranche-${Date.now()}`,
      owner: newTrancheOwner,
      sellYear: newTrancheYear,
      tickerOrAccount: newTrancheAccount.trim() || '해외주식 분할매도',
      plannedEvalManwon: newTrancheEval,
      costBasisManwon: newTrancheCost,
      executed: false,
      fxConverted: false,
      memo: '',
    };
    setDraftStock((prev) => ({ ...prev, tranches: [...prev.tranches, item] }));
    setNewTrancheAccount('');
    setNewTrancheEval(0);
    setNewTrancheCost(0);
    setStockDirty(true);
  };

  const handleSaveStock = async () => {
    setSavingStock(true);
    try {
      const ok = await onSaveStockSchedule(draftStock);
      if (ok) setStockDirty(false);
    } finally {
      setSavingStock(false);
    }
  };

  const handleSaveDocs = async () => {
    setSavingDocs(true);
    try {
      const ok = await onSaveDocBoard(draftDocs);
      if (ok) setDocsDirty(false);
    } finally {
      setSavingDocs(false);
    }
  };

  const handleAddBudgetItem = () => {
    if (!newBudgetTitle.trim() && newBudgetEst <= 0) return;
    const next: MovingBudgetItem = {
      id: `bud-${Date.now()}`,
      category: newBudgetCat,
      title: newBudgetTitle.trim() || BUDGET_CATEGORY_LABEL[newBudgetCat],
      vendor: newBudgetVendor.trim(),
      estimatedManwon: newBudgetEst,
      depositPaidManwon: newBudgetDeposit,
      memo: '',
    };
    setDraftBudget((prev) => [...prev, next]);
    setNewBudgetTitle('');
    setNewBudgetVendor('');
    setNewBudgetEst(0);
    setNewBudgetDeposit(0);
    setBudgetDirty(true);
  };

  const handleSaveBudget = async (syncToProfile: boolean) => {
    setSavingBudget(true);
    try {
      const ok = await onSaveMovingBudgetAndSync(
        draftBudget,
        syncToProfile
          ? {
              movingAndStorageManwon: budgetSubtotals.movingAndStorageManwon,
              interiorReserve59Manwon: budgetSubtotals.interiorReserve59Manwon,
              interiorReserve84Manwon: budgetSubtotals.interiorReserve84Manwon,
            }
          : undefined
      );
      if (ok) setBudgetDirty(false);
    } finally {
      setSavingBudget(false);
    }
  };

  const handleAddBankLog = () => {
    if (!newBankBranch.trim()) return;
    const item: BankConsultLogItem = {
      id: `bank-${Date.now()}`,
      consultDate: newBankDate || new Date().toISOString().slice(0, 10),
      bankAndBranch: newBankBranch.trim(),
      counselorName: newBankCounselor.trim(),
      quotedRatePct: Number(newBankRate) || 0,
      interestType: newBankType,
      combinedIncomeAllowed: newBankCombined,
      prepaymentFeeNote: '',
      disposalConditionMonths: Math.max(0, Number(newBankDisposalMonths) || 6),
      memo: newBankMemo.trim(),
    };
    setDraftBanks((prev) => [item, ...prev]);
    setNewBankBranch('');
    setNewBankCounselor('');
    setNewBankMemo('');
    setBankDirty(true);
  };

  const handleSaveBanks = async () => {
    setSavingBank(true);
    try {
      const ok = await onSaveBankConsultLogs(draftBanks);
      if (ok) setBankDirty(false);
    } finally {
      setSavingBank(false);
    }
  };

  const activeChunkObj = PHASE_CHUNKS.find((c) => c.id === activeChunk) ?? PHASE_CHUNKS[0];
  const chunkBaseItems = checklist.filter((item) =>
    (activeChunkObj.phases as readonly number[]).includes(item.phase)
  );
  const chunkItems = chunkBaseItems.filter((item) => {
    if (checkFilter === 'INCOMPLETE') return !item.completed;
    if (checkFilter === 'SPOUSE_A' || checkFilter === 'SPOUSE_B' || checkFilter === 'JOINT') {
      return item.owner === checkFilter;
    }
    return true;
  });
  const chunkDoneCount = chunkBaseItems.filter((i) => i.completed).length;
  const isActiveChunkComplete = chunkBaseItems.length > 0 && chunkDoneCount === chunkBaseItems.length;

  return (
    <div className="flex w-full min-w-0 flex-col gap-5 pb-6 lg:grid lg:grid-cols-12 lg:items-start lg:gap-5">
      {/* 좌측: 핵심 기한 + 체크리스트 */}
      <div className="flex flex-col gap-5 lg:col-span-7">
        {/* 1. 4대 기한 — Inset Grouped List + #55 타임라인 바 + #60 .ics 내보내기 */}
        <section className="flex flex-col gap-1.5" aria-label="핵심 기한">
          <div className="flex items-center justify-between px-1">
            <h2
              className="m-0 font-semibold"
              style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}
            >
              핵심 기한
            </h2>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleExportIcs}
                className="apple-pressable inline-flex items-center gap-1 rounded-full border-0 px-2.5 font-medium"
                style={{
                  height: '2rem',
                  fontSize: 'var(--text-caption)',
                  background: 'var(--apple-fill-tertiary)',
                  color: 'var(--apple-label-secondary)',
                }}
              >
                <CalendarPlus size={14} aria-hidden="true" />
                <span>캘린더(.ics)</span>
              </button>
              <button
                type="button"
                onClick={() => setShowDateInputs((v) => !v)}
                className="apple-pressable rounded-full border-0 px-2.5 font-medium"
                style={{
                  height: '2rem',
                  fontSize: 'var(--text-caption)',
                  background: 'var(--apple-blue-tint)',
                  color: 'var(--apple-blue-text)',
                }}
              >
                {showDateInputs ? '닫기' : '일정 수정'}
              </button>
            </div>
          </div>

          {timelineEval.conflicts.length > 0 && (
            <div className="flex flex-col gap-1.5">
              {timelineEval.conflicts.map((conflict, idx) => (
                <div
                  key={idx}
                  role="alert"
                  className="flex items-start gap-2 rounded-[0.75rem] px-3.5 py-2.5"
                  style={{
                    background: conflict.level === 'HIGH' ? 'var(--apple-red-tint)' : 'var(--apple-orange-tint)',
                    color: conflict.level === 'HIGH' ? 'var(--apple-red-text)' : 'var(--apple-orange-text)',
                    fontSize: 'var(--text-caption)',
                  }}
                >
                  <AlertTriangle size={14} strokeWidth={1.75} className="mt-0.5 shrink-0" aria-hidden="true" />
                  <span>{conflict.message}</span>
                </div>
              ))}
            </div>
          )}

          {/* #55 시각적 연대기 타임라인 바 */}
          {chronologicalMilestones.length >= 2 && (
            <div className="card px-4 py-3" aria-label="핵심 일정 타임라인">
              <div className="relative flex items-center justify-between gap-2">
                <div
                  className="absolute right-4 left-4 top-2.5 h-0.5"
                  style={{
                    background:
                      timelineEval.conflicts.length > 0
                        ? 'var(--apple-red-graphic)'
                        : 'var(--apple-blue-tint)',
                  }}
                  aria-hidden="true"
                />
                {chronologicalMilestones.map((m) => (
                  <div key={m.id} className="relative z-10 flex flex-col items-center gap-1 text-center">
                    <span
                      className="h-3 w-3 rounded-full border-2"
                      style={{
                        background: 'var(--apple-bg-secondary)',
                        borderColor:
                          timelineEval.conflicts.length > 0
                            ? 'var(--apple-red-graphic)'
                            : 'var(--apple-blue)',
                      }}
                    />
                    <span className="font-semibold" style={{ fontSize: '0.6875rem' }}>
                      {m.label}
                    </span>
                    <span className="numeric" style={{ fontSize: '0.6875rem', color: 'var(--apple-label-tertiary)' }}>
                      {m.date.slice(2)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="card overflow-hidden">
            <ul className="m-0 flex list-none flex-col p-0">
              {timelineEval.items.map((dl, idx) => {
                const statusColor =
                  dl.status === 'OVERDUE'
                    ? 'var(--apple-red-text)'
                    : dl.status === 'SOON'
                      ? 'var(--apple-orange-text)'
                      : dl.status === 'OK'
                        ? 'var(--apple-green-text)'
                        : 'var(--apple-label-tertiary)';
                return (
                  <li
                    key={dl.id}
                    className="flex items-center justify-between gap-3 px-4 py-3"
                    style={{ borderTop: idx === 0 ? 'none' : '1px solid var(--apple-separator)' }}
                  >
                    <div className="min-w-0">
                      <p className="m-0 truncate font-medium" style={{ fontSize: 'var(--text-subhead)' }}>
                        {dl.title}
                      </p>
                      <p
                        className="numeric m-0 mt-0.5 truncate"
                        style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)', textAlign: 'left' }}
                      >
                        {dl.dueDateIso ?? dl.ruleSummary}
                      </p>
                    </div>
                    <span
                      className="numeric shrink-0 font-semibold"
                      style={{ fontSize: 'var(--text-subhead)', color: statusColor, whiteSpace: 'nowrap' }}
                    >
                      {formatDDay(dl.dDay)}
                    </span>
                  </li>
                );
              })}
            </ul>

            {(showDateInputs || datesDirty) && (
              <div className="flex flex-col gap-3 px-4 pb-4 pt-3.5" style={{ borderTop: '1px solid var(--apple-separator)' }}>
                <div className="grid grid-cols-2 gap-2.5">
                  {(
                    [
                      { key: 'godeokPermitDate', label: '고덕 허가일' },
                      { key: 'godeokClosingDate', label: '고덕 잔금일' },
                      { key: 'foreonPermitDate', label: '포레온 허가일' },
                      { key: 'foreonClosingDate', label: '포레온 잔금일' },
                    ] as const
                  ).map((f) => (
                    <label key={f.key} className="flex flex-col gap-1">
                      <span style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}>
                        {f.label}
                      </span>
                      <input
                        type="date"
                        disabled={isOfflineReadOnly}
                        value={draftDates[f.key] ?? ''}
                        onChange={(e) => {
                          setDraftDates((p) => ({ ...p, [f.key]: e.target.value || null }));
                          setDatesDirty(true);
                        }}
                        className="apple-input w-full px-2"
                        style={{ fontSize: 'var(--text-caption)' }}
                      />
                    </label>
                  ))}
                </div>
                {datesDirty && (
                  <button
                    type="button"
                    disabled={isOfflineReadOnly || savingDates}
                    onClick={() => void handleSaveDates()}
                    className="apple-btn-primary apple-pressable w-full"
                    style={{ fontSize: 'var(--text-subhead)' }}
                  >
                    {savingDates ? '저장 중...' : '일정 저장'}
                  </button>
                )}
              </div>
            )}
          </div>
        </section>

        {/* 2. Checklist (#56 단계별 완료 카운트 + 담당자/미완료 필터 + #61 완료 축하 배너) */}
        <section className="flex flex-col gap-2" aria-label="체크리스트">
          <div className="flex items-center justify-between px-1">
            <h3 className="m-0 font-semibold" style={{ fontSize: 'var(--text-subhead)', color: 'var(--apple-label-secondary)' }}>
              체크리스트
            </h3>
            <span
              className="numeric font-semibold"
              style={{
                fontSize: 'var(--text-caption)',
                color: checklistPct === 100 ? 'var(--apple-green-text)' : 'var(--apple-blue-text)',
              }}
            >
              {checklistPct === 100
                ? `전체 완료 (${checklist.length}/${checklist.length})`
                : `${completedCheckCount}/${checklist.length} (${checklistPct}%)`}
            </span>
          </div>

          <div className="apple-progress-track" aria-hidden="true">
            <div
              className="apple-progress-fill"
              style={{
                transform: `scaleX(${checklistPct / 100})`,
                background: checklistPct === 100 ? 'var(--apple-green-graphic)' : 'var(--apple-blue-button)',
              }}
            />
          </div>

          {/* #61 완료 축하 배너 */}
          {(checklistPct === 100 || isActiveChunkComplete) && (
            <div
              className="flex items-center gap-2 rounded-xl px-3.5 py-2.5 font-medium"
              style={{
                background: 'var(--apple-green-tint)',
                color: 'var(--apple-green-text)',
                fontSize: 'var(--text-caption)',
              }}
            >
              <Sparkles size={15} aria-hidden="true" />
              <span>
                {checklistPct === 100
                  ? '축하합니다! 갈아타기 전체 체크리스트를 100% 완료했습니다.'
                  : `'${activeChunkObj.label}' 단계 항목을 모두 완료했습니다!`}
              </span>
            </div>
          )}

          <div
            role="tablist"
            aria-label="실행 단계"
            className="grid grid-cols-3 gap-0.5 rounded-full p-[3px]"
            style={{ background: 'var(--apple-fill-tertiary)' }}
          >
            {PHASE_CHUNKS.map((chunk) => {
              const selected = activeChunk === chunk.id;
              const itemsInChunk = checklist.filter((i) => (chunk.phases as readonly number[]).includes(i.phase));
              const doneInChunk = itemsInChunk.filter((i) => i.completed).length;
              return (
                <button
                  key={chunk.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveChunk(chunk.id)}
                  className="apple-pressable rounded-full border-0 font-semibold"
                  style={{
                    height: '2.125rem',
                    fontSize: 'var(--text-caption)',
                    background: selected ? 'var(--apple-bg-secondary)' : 'transparent',
                    color: selected ? 'var(--apple-label-primary)' : 'var(--apple-label-secondary)',
                    boxShadow: selected
                      ? '0 2px 6px rgba(0, 0, 0, 0.08), 0 0.5px 1px rgba(0, 0, 0, 0.05)'
                      : 'none',
                  }}
                >
                  {chunk.label} {doneInChunk}/{itemsInChunk.length}
                </button>
              );
            })}
          </div>

          {/* #56 담당자/미완료 필터 칩 */}
          <div className="apple-scroll-strip py-0.5">
            {(
              [
                { id: 'ALL', label: '전체' },
                { id: 'INCOMPLETE', label: '미완료만' },
                { id: 'SPOUSE_A', label: '양두희' },
                { id: 'SPOUSE_B', label: '최수인' },
                { id: 'JOINT', label: '공동' },
              ] as Array<{ id: CheckFilterKey; label: string }>
            ).map((f) => {
              const active = checkFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setCheckFilter(f.id)}
                  className="apple-pressable shrink-0 rounded-full border-0 px-3 font-semibold"
                  style={{
                    minHeight: '2rem',
                    fontSize: 'var(--text-caption)',
                    background: active ? 'var(--apple-blue-tint)' : 'var(--apple-bg-secondary)',
                    color: active ? 'var(--apple-blue-text)' : 'var(--apple-label-secondary)',
                    boxShadow: active ? 'none' : 'var(--shadow-card)',
                  }}
                >
                  {f.label}
                </button>
              );
            })}
          </div>

          <ul className="card m-0 flex list-none flex-col overflow-hidden p-0">
            {chunkItems.length === 0 ? (
              <li
                className="px-4 py-5 text-center"
                style={{ fontSize: 'var(--text-subhead)', color: 'var(--apple-label-secondary)' }}
              >
                조건에 맞는 항목이 없습니다.
              </li>
            ) : (
              chunkItems.map((item, idx) => {
                const isExpanded = expandedCheckId === item.id;
                const memoValue = draftMemos[item.id] ?? item.memo;
                const memoDirty = memoValue !== item.memo;
                return (
                  <li key={item.id} style={{ borderTop: idx === 0 ? 'none' : '1px solid var(--apple-separator)' }}>
                    <div className="flex items-center gap-2.5 px-4 py-3">
                      <input
                        type="checkbox"
                        id={`chk-${item.id}`}
                        aria-label={item.title}
                        disabled={isOfflineReadOnly}
                        checked={item.completed}
                        onChange={(e) => {
                          triggerHaptic(e.target.checked ? 'success' : 'light');
                          void onUpdateChecklistItem(item.id, { completed: e.target.checked });
                        }}
                        className="ios-check-circle shrink-0"
                      />
                      <button
                        type="button"
                        onClick={() => setExpandedCheckId((curr) => (curr === item.id ? null : item.id))}
                        aria-expanded={isExpanded}
                        className="apple-pressable flex min-w-0 flex-1 items-center justify-between gap-2 border-0 bg-transparent p-0 text-left"
                        style={{ minHeight: '2rem', color: 'var(--apple-label-primary)' }}
                      >
                        <span
                          className="truncate font-medium"
                          style={{
                            fontSize: 'var(--text-subhead)',
                            color: item.completed ? 'var(--apple-label-tertiary)' : 'var(--apple-label-primary)',
                            textDecoration: item.completed ? 'line-through' : 'none',
                          }}
                        >
                          {item.phase} · {item.title}
                        </span>
                        <span className="flex shrink-0 items-center gap-1.5">
                          <span style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}>
                            {OWNER_SHORT[item.owner]}
                          </span>
                          {isExpanded ? (
                            <ChevronUp size={15} strokeWidth={1.75} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
                          ) : (
                            <ChevronDown size={15} strokeWidth={1.75} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
                          )}
                        </span>
                      </button>
                    </div>

                    {isExpanded && (
                      <div
                        className="flex flex-col gap-2 px-4 pb-3.5 pl-11 pt-2.5"
                        style={{
                          borderTop: '1px solid var(--apple-separator)',
                          background: 'var(--apple-bg-elevated-secondary)',
                        }}
                      >
                        <div className="grid grid-cols-2 gap-2">
                          <AppleSelectMenu
                            ariaLabel={`${item.title} 담당자`}
                            disabled={isOfflineReadOnly}
                            value={item.owner}
                            options={OWNER_OPTIONS}
                            onChange={(owner) => void onUpdateChecklistItem(item.id, { owner })}
                          />
                          <input
                            type="date"
                            aria-label={`${item.title} 목표일`}
                            disabled={isOfflineReadOnly}
                            value={item.dueDate ?? ''}
                            onChange={(e) =>
                              void onUpdateChecklistItem(item.id, { dueDate: e.target.value || undefined })
                            }
                            className="apple-input px-2"
                            style={{ fontSize: 'var(--text-caption)' }}
                          />
                        </div>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            disabled={isOfflineReadOnly}
                            value={memoValue}
                            onChange={(e) => setDraftMemos((prev) => ({ ...prev, [item.id]: e.target.value }))}
                            placeholder="메모"
                            className="apple-input flex-1 px-2.5"
                            style={{ fontSize: 'var(--text-caption)' }}
                          />
                          {memoDirty && (
                            <button
                              type="button"
                              disabled={isOfflineReadOnly || savingCheckId === item.id}
                              onClick={() => void handleSaveChecklistMemo(item)}
                              className="apple-btn-primary apple-pressable shrink-0 px-3"
                              style={{ fontSize: 'var(--text-caption)' }}
                            >
                              {savingCheckId === item.id ? '저장 중' : '저장'}
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </li>
                );
              })
            )}
          </ul>
        </section>
      </div>

      {/* 우측(데스크톱에서 세부 관리 보드 4종: #53 해외주식 복구 + #54 첫 행 상단선 제거) */}
      <section className="flex flex-col gap-1.5 lg:col-span-5 lg:sticky lg:top-16" aria-label="세부 보드">
        <h3 className="m-0 px-1 font-semibold" style={{ fontSize: 'var(--text-subhead)', color: 'var(--apple-label-secondary)' }}>
          세부 관리
        </h3>

        <div className="card overflow-hidden">
          {/* 1) #53 해외주식 분할매도 보드 (첫 항목 borderTop: none #54) */}
          <button
            type="button"
            aria-expanded={openBoard === 'stock'}
            onClick={() => setOpenBoard((b) => (b === 'stock' ? null : 'stock'))}
            className="apple-pressable flex w-full items-center justify-between gap-2 border-0 bg-transparent px-4 py-3.5 text-left"
            style={{ borderTop: 'none', color: 'var(--apple-label-primary)' }}
          >
            <span className="font-medium" style={{ fontSize: 'var(--text-body)' }}>
              해외주식 분할매도
            </span>
            <span className="flex items-center gap-1.5">
              <span className="numeric" style={{ fontSize: 'var(--text-subhead)', color: 'var(--apple-label-secondary)' }}>
                {draftStock.tranches.length > 0 ? `${stockSummary.totalEval.toLocaleString()}만` : '0건'}
              </span>
              {openBoard === 'stock' ? (
                <ChevronUp size={16} strokeWidth={1.75} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
              ) : (
                <ChevronDown size={16} strokeWidth={1.75} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
              )}
            </span>
          </button>

          {openBoard === 'stock' && (
            <div className="flex flex-col gap-3 px-4 pb-4 pt-3" style={{ borderTop: '1px solid var(--apple-separator)' }}>
              <div className="grid grid-cols-3 gap-2 text-center" style={{ fontSize: 'var(--text-caption)' }}>
                <div>
                  <span className="block" style={{ color: 'var(--apple-label-tertiary)' }}>총 평가액</span>
                  <span className="numeric font-semibold">{stockSummary.totalEval.toLocaleString()}만</span>
                </div>
                <div>
                  <span className="block" style={{ color: 'var(--apple-label-tertiary)' }}>예상 차익</span>
                  <span className="numeric font-semibold">{stockSummary.totalGain.toLocaleString()}만</span>
                </div>
                <div>
                  <span className="block" style={{ color: 'var(--apple-label-tertiary)' }}>매도 완료</span>
                  <span className="numeric font-semibold">
                    {stockSummary.executedCount}/{draftStock.tranches.length}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  disabled={isOfflineReadOnly}
                  value={draftStock.taxReserveAccountName}
                  onChange={(e) => {
                    setDraftStock((p) => ({ ...p, taxReserveAccountName: e.target.value }));
                    setStockDirty(true);
                  }}
                  placeholder="양도세 유보 계좌명"
                  className="apple-input px-2.5"
                  style={{ fontSize: 'var(--text-caption)' }}
                />
                <input
                  type="number"
                  inputMode="numeric"
                  disabled={isOfflineReadOnly}
                  value={draftStock.taxReserveConfirmedManwon || ''}
                  onChange={(e) => {
                    setDraftStock((p) => ({
                      ...p,
                      taxReserveConfirmedManwon: Math.max(0, Number(e.target.value) || 0),
                    }));
                    setStockDirty(true);
                  }}
                  placeholder="유보 확정액(만원)"
                  className="apple-input px-2.5 text-right"
                  style={{ fontSize: 'var(--text-caption)' }}
                />
              </div>

              {draftStock.tranches.length > 0 && (
                <ul className="m-0 flex list-none flex-col p-0">
                  {draftStock.tranches.map((tr) => (
                    <li
                      key={tr.id}
                      className="flex items-center justify-between gap-2 py-2"
                      style={{ borderTop: '1px solid var(--apple-separator)' }}
                    >
                      <div className="min-w-0">
                        <p className="m-0 truncate font-medium" style={{ fontSize: 'var(--text-subhead)' }}>
                          {tr.sellYear} · {OWNER_SHORT[tr.owner]} · {tr.tickerOrAccount}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-2" style={{ fontSize: 'var(--text-caption)' }}>
                          <span className="numeric" style={{ color: 'var(--apple-label-secondary)' }}>
                            평가 {tr.plannedEvalManwon.toLocaleString()}만 / 원가 {tr.costBasisManwon.toLocaleString()}만
                          </span>
                          <label className="inline-flex items-center gap-1.5">
                            <input
                              type="checkbox"
                              disabled={isOfflineReadOnly}
                              checked={tr.executed}
                              onChange={(e) => {
                                setDraftStock((p) => ({
                                  ...p,
                                  tranches: p.tranches.map((t) =>
                                    t.id === tr.id ? { ...t, executed: e.target.checked } : t
                                  ),
                                }));
                                setStockDirty(true);
                              }}
                              className="ios-check-circle shrink-0"
                            />
                            매도
                          </label>
                          <label className="inline-flex items-center gap-1.5">
                            <input
                              type="checkbox"
                              disabled={isOfflineReadOnly}
                              checked={tr.fxConverted}
                              onChange={(e) => {
                                setDraftStock((p) => ({
                                  ...p,
                                  tranches: p.tranches.map((t) =>
                                    t.id === tr.id ? { ...t, fxConverted: e.target.checked } : t
                                  ),
                                }));
                                setStockDirty(true);
                              }}
                              className="ios-check-circle shrink-0"
                            />
                            환전
                          </label>
                        </div>
                      </div>
                      {!isOfflineReadOnly && (
                        <button
                          type="button"
                          aria-label="트랜치 삭제"
                          onClick={() => {
                            const prevStock = draftStock;
                            setDraftStock((p) => ({
                              ...p,
                              tranches: p.tranches.filter((t) => t.id !== tr.id),
                            }));
                            setStockDirty(true);
                            onShowToast?.(`${tr.tickerOrAccount} 항목 삭제됨`, {
                              severity: 'info',
                              actionLabel: '실행 취소',
                              onAction: () => {
                                setDraftStock(prevStock);
                                setStockDirty(true);
                              },
                            });
                          }}
                          className="apple-pressable flex h-11 w-11 shrink-0 items-center justify-center border-0 bg-transparent"
                          style={{ color: 'var(--apple-red-text)' }}
                        >
                          <Trash2 size={15} aria-hidden="true" />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}

              {!isOfflineReadOnly && (
                <div className="flex flex-col gap-2 pt-2" style={{ borderTop: '1px solid var(--apple-separator)' }}>
                  <div className="grid grid-cols-2 gap-2">
                    <AppleSelectMenu
                      ariaLabel="소유자"
                      value={newTrancheOwner}
                      options={STOCK_OWNER_OPTIONS}
                      onChange={setNewTrancheOwner}
                    />
                    <input
                      type="number"
                      value={newTrancheYear}
                      onChange={(e) => setNewTrancheYear(Number(e.target.value) || 2027)}
                      placeholder="매도연도"
                      className="apple-input px-2.5 text-right"
                      style={{ fontSize: 'var(--text-caption)' }}
                    />
                  </div>
                  <input
                    type="text"
                    value={newTrancheAccount}
                    onChange={(e) => setNewTrancheAccount(e.target.value)}
                    placeholder="종목/계좌명 (예: QQQM 토스)"
                    className="apple-input px-2.5"
                    style={{ fontSize: 'var(--text-caption)' }}
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      inputMode="numeric"
                      value={newTrancheEval || ''}
                      onChange={(e) => setNewTrancheEval(Math.max(0, Number(e.target.value) || 0))}
                      placeholder="평가액(만원)"
                      className="apple-input px-2.5 text-right"
                      style={{ fontSize: 'var(--text-caption)' }}
                    />
                    <input
                      type="number"
                      inputMode="numeric"
                      value={newTrancheCost || ''}
                      onChange={(e) => setNewTrancheCost(Math.max(0, Number(e.target.value) || 0))}
                      placeholder="취득원가(만원)"
                      className="apple-input px-2.5 text-right"
                      style={{ fontSize: 'var(--text-caption)' }}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleAddTranche}
                    className="apple-btn-secondary apple-pressable flex items-center justify-center gap-1"
                    style={{ fontSize: 'var(--text-caption)' }}
                  >
                    <Plus size={14} aria-hidden="true" />
                    분할매도 항목 추가
                  </button>
                </div>
              )}

              {stockDirty && (
                <button
                  type="button"
                  disabled={isOfflineReadOnly || savingStock}
                  onClick={() => void handleSaveStock()}
                  className="apple-btn-primary apple-pressable w-full"
                  style={{ fontSize: 'var(--text-subhead)' }}
                >
                  {savingStock ? '저장 중...' : '분할매도 일정 저장'}
                </button>
              )}
            </div>
          )}

          {/* 2) 허가 서류 (#59 60일 초과 만료 경고 배지) */}
          <button
            type="button"
            aria-expanded={openBoard === 'docs'}
            onClick={() => setOpenBoard((b) => (b === 'docs' ? null : 'docs'))}
            className="apple-pressable flex w-full items-center justify-between gap-2 border-0 bg-transparent px-4 py-3.5 text-left"
            style={{ borderTop: '1px solid var(--apple-separator)', color: 'var(--apple-label-primary)' }}
          >
            <span className="font-medium" style={{ fontSize: 'var(--text-body)' }}>
              토지거래허가 서류
            </span>
            <span className="flex items-center gap-1.5">
              <span className="numeric" style={{ fontSize: 'var(--text-subhead)', color: 'var(--apple-label-secondary)' }}>
                {docsPreparedCount}/{draftDocs.length}
              </span>
              {openBoard === 'docs' ? (
                <ChevronUp size={16} strokeWidth={1.75} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
              ) : (
                <ChevronDown size={16} strokeWidth={1.75} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
              )}
            </span>
          </button>

          {openBoard === 'docs' && (
            <div className="flex flex-col gap-3 px-4 pb-4 pt-3" style={{ borderTop: '1px solid var(--apple-separator)' }}>
              <div className="apple-progress-track" aria-hidden="true">
                <div
                  className="apple-progress-fill"
                  style={{ transform: `scaleX(${docsPct / 100})`, background: 'var(--apple-green-graphic)' }}
                />
              </div>

              <ul className="m-0 flex list-none flex-col p-0">
                {draftDocs.map((doc, idx) => {
                  const exp = expandedDocId === doc.id;
                  const staleDoc = isDocExpiringOrOld(doc.issuedDate);
                  return (
                    <li key={doc.id} style={{ borderTop: idx === 0 ? 'none' : '1px solid var(--apple-separator)' }}>
                      <div className="flex items-center gap-2.5 py-2.5">
                        <input
                          type="checkbox"
                          aria-label={doc.title}
                          disabled={isOfflineReadOnly}
                          checked={doc.prepared}
                          onChange={(e) => {
                            triggerHaptic('light');
                            setDraftDocs((prev) =>
                              prev.map((d) => (d.id === doc.id ? { ...d, prepared: e.target.checked } : d))
                            );
                            setDocsDirty(true);
                          }}
                          className="ios-check-circle shrink-0"
                        />
                        <button
                          type="button"
                          onClick={() => setExpandedDocId((c) => (c === doc.id ? null : doc.id))}
                          className="apple-pressable flex min-w-0 flex-1 items-center justify-between gap-2 border-0 bg-transparent p-0 text-left"
                          style={{ minHeight: '2rem', color: 'var(--apple-label-primary)' }}
                        >
                          <span className="truncate font-medium" style={{ fontSize: 'var(--text-subhead)' }}>
                            {doc.title}
                          </span>
                          <span className="flex shrink-0 items-center gap-1.5">
                            {staleDoc && (
                              <span className="apple-pill-orange rounded-full px-1.5 py-0.5 font-semibold" style={{ fontSize: '0.6875rem' }}>
                                재발급 확인
                              </span>
                            )}
                            <span style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}>
                              {doc.issuedDate ?? doc.issuer}
                            </span>
                          </span>
                        </button>
                      </div>
                      {exp && (
                        <div className="grid grid-cols-2 gap-2 pb-2.5 pl-7">
                          <input
                            type="date"
                            aria-label={`${doc.title} 발급일`}
                            disabled={isOfflineReadOnly}
                            value={doc.issuedDate ?? ''}
                            onChange={(e) => {
                              setDraftDocs((prev) =>
                                prev.map((d) => (d.id === doc.id ? { ...d, issuedDate: e.target.value || null } : d))
                              );
                              setDocsDirty(true);
                            }}
                            className="apple-input px-2"
                            style={{ fontSize: 'var(--text-caption)' }}
                          />
                          <input
                            type="text"
                            aria-label={`${doc.title} 메모`}
                            disabled={isOfflineReadOnly}
                            value={doc.memo}
                            onChange={(e) => {
                              setDraftDocs((prev) =>
                                prev.map((d) => (d.id === doc.id ? { ...d, memo: e.target.value } : d))
                              );
                              setDocsDirty(true);
                            }}
                            placeholder="비고"
                            className="apple-input px-2.5"
                            style={{ fontSize: 'var(--text-caption)' }}
                          />
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>

              {docsDirty && (
                <button
                  type="button"
                  disabled={isOfflineReadOnly || savingDocs}
                  onClick={() => void handleSaveDocs()}
                  className="apple-btn-primary apple-pressable w-full"
                  style={{ fontSize: 'var(--text-subhead)' }}
                >
                  {savingDocs ? '저장 중...' : '저장'}
                </button>
              )}
            </div>
          )}

          {/* 3) 이사·인테리어 예산 (#57 계약금 입력 + 인라인 편집 + 잔금 요약 바) */}
          <button
            type="button"
            aria-expanded={openBoard === 'budget'}
            onClick={() => setOpenBoard((b) => (b === 'budget' ? null : 'budget'))}
            className="apple-pressable flex w-full items-center justify-between gap-2 border-0 bg-transparent px-4 py-3.5 text-left"
            style={{ borderTop: '1px solid var(--apple-separator)', color: 'var(--apple-label-primary)' }}
          >
            <span className="font-medium" style={{ fontSize: 'var(--text-body)' }}>
              이사 · 인테리어 예산
            </span>
            <span className="flex items-center gap-1.5">
              <span className="numeric" style={{ fontSize: 'var(--text-subhead)', color: 'var(--apple-label-secondary)' }}>
                {draftBudget.length}건
              </span>
              {openBoard === 'budget' ? (
                <ChevronUp size={16} strokeWidth={1.75} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
              ) : (
                <ChevronDown size={16} strokeWidth={1.75} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
              )}
            </span>
          </button>

          {openBoard === 'budget' && (
            <div className="flex flex-col gap-3 px-4 pb-4 pt-3" style={{ borderTop: '1px solid var(--apple-separator)' }}>
              <div className="grid grid-cols-3 gap-2 rounded-xl p-2.5 text-center" style={{ background: 'var(--apple-bg-elevated-secondary)', fontSize: 'var(--text-caption)' }}>
                <div>
                  <span className="block" style={{ color: 'var(--apple-label-tertiary)' }}>총 예산</span>
                  <span className="numeric font-bold">{budgetSubtotals.totalEstimated.toLocaleString()}만</span>
                </div>
                <div>
                  <span className="block" style={{ color: 'var(--apple-label-tertiary)' }}>기지급 계약금</span>
                  <span className="numeric font-bold" style={{ color: 'var(--apple-blue-text)' }}>
                    {budgetSubtotals.totalDepositPaid.toLocaleString()}만
                  </span>
                </div>
                <div>
                  <span className="block" style={{ color: 'var(--apple-label-tertiary)' }}>남은 잔금</span>
                  <span className="numeric font-bold" style={{ color: 'var(--apple-orange-text)' }}>
                    {budgetSubtotals.remainingBalance.toLocaleString()}만
                  </span>
                </div>
              </div>

              {draftBudget.length > 0 && (
                <ul className="m-0 flex list-none flex-col p-0">
                  {draftBudget.map((item) => {
                    const isEditing = editingBudgetId === item.id;
                    return (
                      <li
                        key={item.id}
                        className="flex flex-col gap-2 py-2.5"
                        style={{ borderTop: '1px solid var(--apple-separator)' }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="block truncate font-medium" style={{ fontSize: 'var(--text-subhead)' }}>
                              {BUDGET_CATEGORY_LABEL[item.category]} · {item.title}
                            </span>
                            <span className="numeric block" style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)', textAlign: 'left' }}>
                              {item.vendor ? `${item.vendor} · ` : ''}계약금 {(item.depositPaidManwon ?? 0).toLocaleString()}만
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <span className="numeric mr-1 font-semibold" style={{ fontSize: 'var(--text-caption)' }}>
                              {item.estimatedManwon.toLocaleString()}만
                            </span>
                            {!isOfflineReadOnly && (
                              <button
                                type="button"
                                aria-label="항목 수정"
                                onClick={() => setEditingBudgetId(isEditing ? null : item.id)}
                                className="apple-pressable flex h-10 w-10 items-center justify-center rounded-lg border-0 bg-transparent"
                                style={{ color: 'var(--apple-label-secondary)' }}
                              >
                                <Pencil size={14} aria-hidden="true" />
                              </button>
                            )}
                            {confirmDeleteKey === `budget:${item.id}` ? (
                              <div className="flex shrink-0 items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteKey(null)}
                                  className="apple-btn-secondary apple-pressable px-2.5"
                                  style={{ fontSize: 'var(--text-caption)' }}
                                >
                                  삭제 취소
                                </button>
                                <button
                                  type="button"
                                  disabled={isOfflineReadOnly}
                                  onClick={() => {
                                    const prevBudget = draftBudget;
                                    setDraftBudget((p) => p.filter((b) => b.id !== item.id));
                                    setBudgetDirty(true);
                                    setConfirmDeleteKey(null);
                                    triggerHaptic('warning');
                                    onShowToast?.(`${item.title} 항목 삭제됨`, {
                                      severity: 'info',
                                      actionLabel: '실행 취소',
                                      onAction: () => {
                                        setDraftBudget(prevBudget);
                                        setBudgetDirty(true);
                                      },
                                    });
                                  }}
                                  className="apple-pressable rounded-lg border-0 px-2.5 font-semibold text-white"
                                  style={{ minHeight: 'var(--touch-min)', background: 'var(--apple-red-graphic)', fontSize: 'var(--text-caption)' }}
                                >
                                  삭제
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={isOfflineReadOnly}
                                aria-label="삭제"
                                onClick={() => setConfirmDeleteKey(`budget:${item.id}`)}
                                className="apple-pressable flex h-10 w-10 shrink-0 items-center justify-center border-0 bg-transparent"
                                style={{ color: 'var(--apple-red-text)' }}
                              >
                                <Trash2 size={15} strokeWidth={1.6} aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </div>
                        {isEditing && !isOfflineReadOnly && (
                          <div className="grid grid-cols-2 gap-2 rounded-xl p-2" style={{ background: 'var(--apple-bg-elevated-secondary)' }}>
                            <label className="flex flex-col gap-0.5">
                              <span style={{ fontSize: '0.6875rem', color: 'var(--apple-label-tertiary)' }}>견적(만원)</span>
                              <input
                                type="number"
                                inputMode="numeric"
                                value={item.estimatedManwon || ''}
                                onChange={(e) => {
                                  const val = Math.max(0, Number(e.target.value) || 0);
                                  setDraftBudget((p) => p.map((b) => (b.id === item.id ? { ...b, estimatedManwon: val } : b)));
                                  setBudgetDirty(true);
                                }}
                                className="apple-input px-2 text-right"
                                style={{ fontSize: 'var(--text-caption)' }}
                              />
                            </label>
                            <label className="flex flex-col gap-0.5">
                              <span style={{ fontSize: '0.6875rem', color: 'var(--apple-label-tertiary)' }}>기지급 계약금(만원)</span>
                              <input
                                type="number"
                                inputMode="numeric"
                                value={item.depositPaidManwon || ''}
                                onChange={(e) => {
                                  const val = Math.max(0, Number(e.target.value) || 0);
                                  setDraftBudget((p) => p.map((b) => (b.id === item.id ? { ...b, depositPaidManwon: val } : b)));
                                  setBudgetDirty(true);
                                }}
                                className="apple-input px-2 text-right"
                                style={{ fontSize: 'var(--text-caption)' }}
                              />
                            </label>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}

              {!isOfflineReadOnly && (
                <div className="flex flex-col gap-2 pt-2" style={{ borderTop: '1px solid var(--apple-separator)' }}>
                  <div className="grid grid-cols-2 gap-2">
                    <AppleSelectMenu
                      ariaLabel="예산 분류"
                      value={newBudgetCat}
                      options={BUDGET_CATEGORY_OPTIONS}
                      onChange={setNewBudgetCat}
                    />
                    <input
                      type="number"
                      inputMode="numeric"
                      value={newBudgetEst || ''}
                      onChange={(e) => setNewBudgetEst(Math.max(0, Number(e.target.value) || 0))}
                      placeholder="견적 금액(만원)"
                      className="apple-input px-2.5 text-right"
                      style={{ fontSize: 'var(--text-caption)' }}
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={newBudgetTitle}
                      onChange={(e) => setNewBudgetTitle(e.target.value)}
                      placeholder="항목명"
                      className="apple-input px-2.5"
                      style={{ fontSize: 'var(--text-caption)' }}
                    />
                    <input
                      type="text"
                      value={newBudgetVendor}
                      onChange={(e) => setNewBudgetVendor(e.target.value)}
                      placeholder="업체(선택)"
                      className="apple-input px-2.5"
                      style={{ fontSize: 'var(--text-caption)' }}
                    />
                    <input
                      type="number"
                      inputMode="numeric"
                      value={newBudgetDeposit || ''}
                      onChange={(e) => setNewBudgetDeposit(Math.max(0, Number(e.target.value) || 0))}
                      placeholder="계약금"
                      className="apple-input px-2 text-right"
                      style={{ fontSize: 'var(--text-caption)' }}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleAddBudgetItem}
                    className="apple-btn-secondary apple-pressable flex items-center justify-center gap-1"
                    style={{ fontSize: 'var(--text-caption)' }}
                  >
                    <Plus size={14} strokeWidth={1.5} aria-hidden="true" />
                    추가
                  </button>
                </div>
              )}

              <p className="numeric m-0" style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)', textAlign: 'left' }}>
                반영값: 이사 {assetProfile.movingAndStorageManwon.toLocaleString()} · 59 {assetProfile.interiorReserve59Manwon.toLocaleString()} · 84 {assetProfile.interiorReserve84Manwon.toLocaleString()}만
              </p>

              <div className="grid grid-cols-2 gap-2">
                {budgetDirty && (
                  <button
                    type="button"
                    disabled={isOfflineReadOnly || savingBudget}
                    onClick={() => void handleSaveBudget(false)}
                    className="apple-btn-secondary apple-pressable w-full"
                    style={{ fontSize: 'var(--text-caption)' }}
                  >
                    예산만 저장
                  </button>
                )}
                <button
                  type="button"
                  disabled={isOfflineReadOnly || savingBudget}
                  onClick={() => void handleSaveBudget(true)}
                  className={`apple-btn-primary apple-pressable w-full ${budgetDirty ? '' : 'col-span-2'}`}
                  style={{ fontSize: 'var(--text-caption)' }}
                >
                  {savingBudget ? '반영 중...' : '공유 기준값 반영'}
                </button>
              </div>
            </div>
          )}

          {/* 4) 은행 상담 (#58 최저 금리 배지 + 인라인 수정 + 시뮬레이터 원탭 적용) */}
          <button
            type="button"
            aria-expanded={openBoard === 'bank'}
            onClick={() => setOpenBoard((b) => (b === 'bank' ? null : 'bank'))}
            className="apple-pressable flex w-full items-center justify-between gap-2 border-0 bg-transparent px-4 py-3.5 text-left"
            style={{ borderTop: '1px solid var(--apple-separator)', color: 'var(--apple-label-primary)' }}
          >
            <span className="font-medium" style={{ fontSize: 'var(--text-body)' }}>
              은행 상담 기록
            </span>
            <span className="flex items-center gap-1.5">
              <span className="numeric" style={{ fontSize: 'var(--text-subhead)', color: 'var(--apple-label-secondary)' }}>
                {draftBanks.length}건
              </span>
              {openBoard === 'bank' ? (
                <ChevronUp size={16} strokeWidth={1.75} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
              ) : (
                <ChevronDown size={16} strokeWidth={1.75} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
              )}
            </span>
          </button>

          {openBoard === 'bank' && (
            <div className="flex flex-col gap-3 px-4 pb-4 pt-3" style={{ borderTop: '1px solid var(--apple-separator)' }}>
              {draftBanks.length > 0 && (
                <ul className="m-0 flex list-none flex-col p-0">
                  {draftBanks.map((log, i) => {
                    const isLowest = lowestBankRate !== null && log.quotedRatePct === lowestBankRate && draftBanks.length > 1;
                    const isEditing = editingBankId === log.id;
                    return (
                      <li
                        key={log.id}
                        className="flex flex-col gap-1.5 py-2.5"
                        style={{ borderTop: i === 0 ? 'none' : '1px solid var(--apple-separator)' }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span className="truncate font-semibold" style={{ fontSize: 'var(--text-subhead)' }}>
                              {log.bankAndBranch}
                            </span>
                            {isLowest && (
                              <span className="apple-pill-green shrink-0 rounded-full px-1.5 py-0.5 font-semibold" style={{ fontSize: '0.6875rem' }}>
                                최저 금리
                              </span>
                            )}
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            {!isOfflineReadOnly && (
                              <button
                                type="button"
                                aria-label="상담 수정"
                                onClick={() => setEditingBankId(isEditing ? null : log.id)}
                                className="apple-pressable flex h-10 w-10 items-center justify-center border-0 bg-transparent"
                                style={{ color: 'var(--apple-label-secondary)' }}
                              >
                                <Pencil size={14} aria-hidden="true" />
                              </button>
                            )}
                            {confirmDeleteKey === `bank:${log.id}` ? (
                              <div className="flex shrink-0 items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteKey(null)}
                                  className="apple-btn-secondary apple-pressable px-2.5"
                                  style={{ fontSize: 'var(--text-caption)' }}
                                >
                                  삭제 취소
                                </button>
                                <button
                                  type="button"
                                  disabled={isOfflineReadOnly}
                                  onClick={() => {
                                    const prevBanks = draftBanks;
                                    setDraftBanks((p) => p.filter((b) => b.id !== log.id));
                                    setBankDirty(true);
                                    setConfirmDeleteKey(null);
                                    triggerHaptic('warning');
                                    onShowToast?.(`${log.bankAndBranch} 기록 삭제됨`, {
                                      severity: 'info',
                                      actionLabel: '실행 취소',
                                      onAction: () => {
                                        setDraftBanks(prevBanks);
                                        setBankDirty(true);
                                      },
                                    });
                                  }}
                                  className="apple-pressable rounded-lg border-0 px-2.5 font-semibold text-white"
                                  style={{ minHeight: 'var(--touch-min)', background: 'var(--apple-red-graphic)', fontSize: 'var(--text-caption)' }}
                                >
                                  삭제
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={isOfflineReadOnly}
                                aria-label="삭제"
                                onClick={() => setConfirmDeleteKey(`bank:${log.id}`)}
                                className="apple-pressable flex h-10 w-10 shrink-0 items-center justify-center border-0 bg-transparent"
                                style={{ color: 'var(--apple-red-text)' }}
                              >
                                <Trash2 size={15} strokeWidth={1.6} aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </div>
                        <span className="numeric" style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)', textAlign: 'left' }}>
                          {log.consultDate} · {log.quotedRatePct}% {getInterestTypeLabel(log.interestType).replace('5년 ', '')} · 처분 {log.disposalConditionMonths}개월 · 합산 {log.combinedIncomeAllowed ? '가능' : '불가'}
                        </span>
                        {log.memo && (
                          <span style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}>
                            {log.counselorName ? `${log.counselorName} · ` : ''}
                            {log.memo}
                          </span>
                        )}
                        {isEditing && !isOfflineReadOnly && (
                          <div className="grid grid-cols-2 gap-2 rounded-xl p-2" style={{ background: 'var(--apple-bg-elevated-secondary)' }}>
                            <input
                              type="number"
                              step="0.05"
                              value={log.quotedRatePct}
                              onChange={(e) => {
                                const val = Math.max(0, Number(e.target.value) || 0);
                                setDraftBanks((p) => p.map((b) => (b.id === log.id ? { ...b, quotedRatePct: val } : b)));
                                setBankDirty(true);
                              }}
                              className="apple-input px-2 text-right"
                              style={{ fontSize: 'var(--text-caption)' }}
                            />
                            <input
                              type="text"
                              value={log.memo}
                              onChange={(e) => {
                                setDraftBanks((p) => p.map((b) => (b.id === log.id ? { ...b, memo: e.target.value } : b)));
                                setBankDirty(true);
                              }}
                              placeholder="메모 수정"
                              className="apple-input px-2"
                              style={{ fontSize: 'var(--text-caption)' }}
                            />
                          </div>
                        )}
                        {onApplyBankQuote && log.quotedRatePct > 0 && (
                          <button
                            type="button"
                            onClick={() => onApplyBankQuote(log.quotedRatePct, log.interestType, log.bankAndBranch)}
                            className="apple-pressable mt-0.5 inline-flex items-center justify-center gap-1 rounded-lg border-0 py-1.5 font-semibold"
                            style={{
                              minHeight: 'var(--touch-min)',
                              background: 'var(--apple-blue-tint)',
                              color: 'var(--apple-blue-text)',
                              fontSize: 'var(--text-caption)',
                            }}
                          >
                            <span>이 금리·유형 시뮬레이터 적용</span>
                            <ArrowRight size={13} aria-hidden="true" />
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}

              {!isOfflineReadOnly && (
                <div className="flex flex-col gap-2 pt-2" style={{ borderTop: '1px solid var(--apple-separator)' }}>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="date"
                      aria-label="상담일"
                      value={newBankDate}
                      onChange={(e) => setNewBankDate(e.target.value)}
                      className="apple-input px-2"
                      style={{ fontSize: 'var(--text-caption)' }}
                    />
                    <input
                      type="text"
                      value={newBankBranch}
                      onChange={(e) => setNewBankBranch(e.target.value)}
                      placeholder="은행·지점"
                      className="apple-input px-2.5"
                      style={{ fontSize: 'var(--text-caption)' }}
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="number"
                      step="0.05"
                      inputMode="decimal"
                      value={newBankRate}
                      onChange={(e) => setNewBankRate(e.target.value)}
                      placeholder="금리%"
                      className="apple-input px-2 text-right"
                      style={{ fontSize: 'var(--text-caption)' }}
                    />
                    <AppleSelectMenu
                      ariaLabel="금리 유형"
                      value={newBankType}
                      options={BANK_TYPE_OPTIONS}
                      onChange={setNewBankType}
                    />
                    <input
                      type="number"
                      inputMode="numeric"
                      value={newBankDisposalMonths}
                      onChange={(e) => setNewBankDisposalMonths(e.target.value)}
                      placeholder="처분개월"
                      className="apple-input px-2 text-right"
                      style={{ fontSize: 'var(--text-caption)' }}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={newBankCounselor}
                      onChange={(e) => setNewBankCounselor(e.target.value)}
                      placeholder="담당자(선택)"
                      className="apple-input px-2.5"
                      style={{ fontSize: 'var(--text-caption)' }}
                    />
                    <label className="flex items-center gap-1.5 px-1" style={{ fontSize: 'var(--text-caption)' }}>
                      <input type="checkbox" checked={newBankCombined} onChange={(e) => setNewBankCombined(e.target.checked)} />
                      부부합산
                    </label>
                  </div>
                  <input
                    type="text"
                    value={newBankMemo}
                    onChange={(e) => setNewBankMemo(e.target.value)}
                    placeholder="메모"
                    className="apple-input px-2.5"
                    style={{ fontSize: 'var(--text-caption)' }}
                  />
                  <button
                    type="button"
                    onClick={handleAddBankLog}
                    className="apple-btn-secondary apple-pressable flex items-center justify-center gap-1"
                    style={{ fontSize: 'var(--text-caption)' }}
                  >
                    <Plus size={14} strokeWidth={1.5} aria-hidden="true" />
                    추가
                  </button>
                </div>
              )}

              {bankDirty && (
                <button
                  type="button"
                  disabled={isOfflineReadOnly || savingBank}
                  onClick={() => void handleSaveBanks()}
                  className="apple-btn-primary apple-pressable w-full"
                  style={{ fontSize: 'var(--text-subhead)' }}
                >
                  {savingBank ? '저장 중...' : '저장'}
                </button>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
