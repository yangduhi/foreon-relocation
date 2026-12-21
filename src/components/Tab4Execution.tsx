import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Plus,
  Trash2,
} from 'lucide-react';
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
import { evaluateTimelineDeadlines, formatDDay } from '../utils/timeline';
import { NumericManwonInput } from './shared/NumericManwonInput';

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
  onSaveTimelineDates: (next: TimelineDates) => Promise<void>;
  onUpdateChecklistItem: (
    id: string,
    patch: Partial<Pick<ChecklistItem, 'owner' | 'completed' | 'dueDate' | 'memo'>>
  ) => Promise<void>;
  onSaveStockSchedule: (next: StockScheduleState) => Promise<void>;
  onSaveDocBoard: (next: PermitDocItem[]) => Promise<void>;
  onSaveMovingBudgetAndSync: (
    nextItems: MovingBudgetItem[],
    syncTotals?: {
      movingAndStorageManwon: number;
      interiorReserve59Manwon: number;
      interiorReserve84Manwon: number;
    }
  ) => Promise<void>;
  onSaveBankConsultLogs: (next: BankConsultLogItem[]) => Promise<void>;
}

const OWNER_OPTIONS: Array<{ value: 'SPOUSE_A' | 'SPOUSE_B' | 'JOINT'; label: string }> = [
  { value: 'SPOUSE_A', label: '양두희' },
  { value: 'SPOUSE_B', label: '최수인' },
  { value: 'JOINT', label: '공동' },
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

const PHASE_CHUNKS = [
  { id: 'prep', label: '사전', phases: [1, 2] },
  { id: 'contract', label: '계약', phases: [3, 4, 5] },
  { id: 'closing', label: '잔금', phases: [6, 7] },
] as const;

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

  // 2. Checklist UI (Apple Reminders style — tap row to expand)
  const [activeChunk, setActiveChunk] = useState<'prep' | 'contract' | 'closing'>('prep');
  const [expandedCheckId, setExpandedCheckId] = useState<string | null>(null);
  const [draftMemos, setDraftMemos] = useState<Record<string, string>>({});
  const [savingCheckId, setSavingCheckId] = useState<string | null>(null);

  const completedCheckCount = checklist.filter((c) => c.completed).length;
  const checklistPct =
    checklist.length > 0 ? Math.round((completedCheckCount / checklist.length) * 100) : 0;

  // 3. Collapsible execution boards (4 boards in 1 Inset Grouped container)
  const [openBoard, setOpenBoard] = useState<'stock' | 'docs' | 'budget' | 'bank' | null>(null);

  // Stock schedule state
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

  // Moving & interior budget state
  const [draftBudget, setDraftBudget] = useState<MovingBudgetItem[]>(movingBudgetSheet);
  const [budgetDirty, setBudgetDirty] = useState(false);
  const [savingBudget, setSavingBudget] = useState(false);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [undoDelete, setUndoDelete] = useState<{ label: string; restore: () => void } | null>(null);
  const [newBudgetCat, setNewBudgetCat] = useState<MovingBudgetItem['category']>('MOVING');

  useEffect(() => {
    if (!undoDelete) return;
    const id = window.setTimeout(() => setUndoDelete(null), 5000);
    return () => window.clearTimeout(id);
  }, [undoDelete]);
  const [newBudgetTitle, setNewBudgetTitle] = useState('');
  const [newBudgetVendor, setNewBudgetVendor] = useState('');
  const [newBudgetEst, setNewBudgetEst] = useState(0);

  useEffect(() => {
    if (!budgetDirty) setDraftBudget(movingBudgetSheet);
  }, [movingBudgetSheet, budgetDirty]);

  const budgetSubtotals = useMemo(() => {
    let movingAndStorageManwon = 0;
    let interiorReserve59Manwon = 0;
    let interiorReserve84Manwon = 0;
    for (const item of draftBudget) {
      if (item.category === 'INTERIOR_59') {
        interiorReserve59Manwon += item.estimatedManwon;
      } else if (item.category === 'INTERIOR_84') {
        interiorReserve84Manwon += item.estimatedManwon;
      } else {
        movingAndStorageManwon += item.estimatedManwon;
      }
    }
    return { movingAndStorageManwon, interiorReserve59Manwon, interiorReserve84Manwon };
  }, [draftBudget]);

  // Bank consult logs state
  const [draftBanks, setDraftBanks] = useState<BankConsultLogItem[]>(bankConsultLogs);
  const [bankDirty, setBankDirty] = useState(false);
  const [savingBank, setSavingBank] = useState(false);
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

  const handleSaveDates = async () => {
    setSavingDates(true);
    try {
      await onSaveTimelineDates(draftDates);
      setDatesDirty(false);
      setShowDateInputs(false);
    } finally {
      setSavingDates(false);
    }
  };

  const handleSaveChecklistMemo = async (item: ChecklistItem) => {
    setSavingCheckId(item.id);
    try {
      await onUpdateChecklistItem(item.id, {
        memo: draftMemos[item.id] ?? item.memo,
      });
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
      await onSaveStockSchedule(draftStock);
      setStockDirty(false);
    } finally {
      setSavingStock(false);
    }
  };

  const handleSaveDocs = async () => {
    setSavingDocs(true);
    try {
      await onSaveDocBoard(draftDocs);
      setDocsDirty(false);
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
      depositPaidManwon: 0,
      memo: '',
    };
    setDraftBudget((prev) => [...prev, next]);
    setNewBudgetTitle('');
    setNewBudgetVendor('');
    setNewBudgetEst(0);
    setBudgetDirty(true);
  };

  const handleSaveBudget = async (syncToProfile: boolean) => {
    setSavingBudget(true);
    try {
      await onSaveMovingBudgetAndSync(
        draftBudget,
        syncToProfile
          ? {
              movingAndStorageManwon: budgetSubtotals.movingAndStorageManwon,
              interiorReserve59Manwon: budgetSubtotals.interiorReserve59Manwon,
              interiorReserve84Manwon: budgetSubtotals.interiorReserve84Manwon,
            }
          : undefined
      );
      setBudgetDirty(false);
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
      await onSaveBankConsultLogs(draftBanks);
      setBankDirty(false);
    } finally {
      setSavingBank(false);
    }
  };

  const activeChunkObj = PHASE_CHUNKS.find((c) => c.id === activeChunk) ?? PHASE_CHUNKS[0];
  const chunkItems = checklist.filter((item) =>
    (activeChunkObj.phases as readonly number[]).includes(item.phase)
  );

  return (
    <div className="flex w-full min-w-0 flex-col gap-5 pb-6">
      {/* 1. 4대 기한 — Inset Grouped List */}
      <section className="flex flex-col gap-1.5" aria-label="핵심 기한">
        <div className="flex items-center justify-between px-1">
          <h2
            className="m-0 font-semibold"
            style={{ fontSize: 'var(--text-title)', letterSpacing: 'var(--tracking-title)' }}
          >
            실행
          </h2>
          <button
            type="button"
            onClick={() => setShowDateInputs((v) => !v)}
            className="apple-pressable border-0 bg-transparent px-2 font-medium"
            style={{
              minHeight: 'var(--touch-min)',
              fontSize: 'var(--text-caption)',
              color: 'var(--apple-blue-text)',
            }}
          >
            {showDateInputs ? '닫기' : '일정 수정'}
          </button>
        </div>

        {timelineEval.conflicts.length > 0 && (
          <div className="flex flex-col gap-1.5">
            {timelineEval.conflicts.map((conflict, idx) => (
              <div
                key={idx}
                role="alert"
                className="flex items-start gap-2 rounded-[0.75rem] px-3.5 py-2.5"
                style={{
                  background:
                    conflict.level === 'HIGH' ? 'var(--apple-red-tint)' : 'var(--apple-orange-tint)',
                  color:
                    conflict.level === 'HIGH' ? 'var(--apple-red-text)' : 'var(--apple-orange-text)',
                  fontSize: 'var(--text-caption)',
                }}
              >
                <AlertTriangle size={14} strokeWidth={1.75} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span>{conflict.message}</span>
              </div>
            ))}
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
                      style={{
                        fontSize: 'var(--text-caption)',
                        color: 'var(--apple-label-tertiary)',
                        textAlign: 'left',
                      }}
                    >
                      {dl.dueDateIso ?? dl.ruleSummary}
                    </p>
                  </div>
                  <span
                    className="numeric shrink-0 font-semibold"
                    style={{
                      fontSize: 'var(--text-subhead)',
                      color: statusColor,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {formatDDay(dl.dDay)}
                  </span>
                </li>
              );
            })}
          </ul>

          {(showDateInputs || datesDirty) && (
            <div
              className="flex flex-col gap-3 px-4 pb-4 pt-3.5"
              style={{ borderTop: '1px solid var(--apple-separator)' }}
            >
              <div className="grid grid-cols-2 gap-2.5">
                <label className="flex flex-col gap-1">
                  <span style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}>
                    고덕 허가일
                  </span>
                  <input
                    type="date"
                    disabled={isOfflineReadOnly}
                    value={draftDates.godeokPermitDate ?? ''}
                    onChange={(e) => {
                      setDraftDates((p) => ({ ...p, godeokPermitDate: e.target.value || null }));
                      setDatesDirty(true);
                    }}
                    className="apple-input w-full px-2"
                    style={{ fontSize: 'var(--text-caption)' }}
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}>
                    고덕 잔금일
                  </span>
                  <input
                    type="date"
                    disabled={isOfflineReadOnly}
                    value={draftDates.godeokClosingDate ?? ''}
                    onChange={(e) => {
                      setDraftDates((p) => ({ ...p, godeokClosingDate: e.target.value || null }));
                      setDatesDirty(true);
                    }}
                    className="apple-input w-full px-2"
                    style={{ fontSize: 'var(--text-caption)' }}
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}>
                    포레온 허가일
                  </span>
                  <input
                    type="date"
                    disabled={isOfflineReadOnly}
                    value={draftDates.foreonPermitDate ?? ''}
                    onChange={(e) => {
                      setDraftDates((p) => ({ ...p, foreonPermitDate: e.target.value || null }));
                      setDatesDirty(true);
                    }}
                    className="apple-input w-full px-2"
                    style={{ fontSize: 'var(--text-caption)' }}
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}>
                    포레온 잔금일
                  </span>
                  <input
                    type="date"
                    disabled={isOfflineReadOnly}
                    value={draftDates.foreonClosingDate ?? ''}
                    onChange={(e) => {
                      setDraftDates((p) => ({ ...p, foreonClosingDate: e.target.value || null }));
                      setDatesDirty(true);
                    }}
                    className="apple-input w-full px-2"
                    style={{ fontSize: 'var(--text-caption)' }}
                  />
                </label>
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

      {/* 2. Checklist — Apple Reminders style tap-to-expand rows */}
      <section className="flex flex-col gap-2" aria-label="체크리스트">
        <div className="flex items-center justify-between px-1">
          <h3
            className="m-0 font-semibold"
            style={{ fontSize: 'var(--text-subhead)', color: 'var(--apple-label-secondary)' }}
          >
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

        <div
          role="tablist"
          aria-label="실행 단계"
          className="grid grid-cols-3 gap-1 rounded-[0.6875rem] p-[3px]"
          style={{ background: 'var(--apple-bg-tertiary)' }}
        >
          {PHASE_CHUNKS.map((chunk) => {
            const selected = activeChunk === chunk.id;
            return (
              <button
                key={chunk.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveChunk(chunk.id)}
                className="apple-pressable rounded-[0.5rem] border-0 font-semibold"
                style={{
                  minHeight: '2.125rem',
                  fontSize: 'var(--text-subhead)',
                  background: selected ? 'var(--apple-bg-secondary)' : 'transparent',
                  color: selected ? 'var(--apple-label-primary)' : 'var(--apple-label-secondary)',
                  boxShadow: selected ? 'var(--shadow-card)' : 'none',
                }}
              >
                {chunk.label}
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
              항목이 없습니다.
            </li>
          ) : (
            chunkItems.map((item, idx) => {
              const isExpanded = expandedCheckId === item.id;
              const memoValue = draftMemos[item.id] ?? item.memo;
              const memoDirty = memoValue !== item.memo;
              return (
                <li
                  key={item.id}
                  style={{ borderTop: idx === 0 ? 'none' : '1px solid var(--apple-separator)' }}
                >
                  <div className="flex items-center gap-2.5 px-4 py-3">
                    <input
                      type="checkbox"
                      id={`chk-${item.id}`}
                      aria-label={item.title}
                      disabled={isOfflineReadOnly}
                      checked={item.completed}
                      onChange={(e) =>
                        void onUpdateChecklistItem(item.id, { completed: e.target.checked })
                      }
                      className="h-5 w-5 shrink-0"
                      style={{ accentColor: 'var(--apple-blue-button)' }}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedCheckId((curr) => (curr === item.id ? null : item.id))
                      }
                      aria-expanded={isExpanded}
                      className="apple-pressable flex min-w-0 flex-1 items-center justify-between gap-2 border-0 bg-transparent p-0 text-left"
                      style={{ minHeight: '2rem', color: 'var(--apple-label-primary)' }}
                    >
                      <span
                        className="truncate font-medium"
                        style={{
                          fontSize: 'var(--text-subhead)',
                          color: item.completed
                            ? 'var(--apple-label-tertiary)'
                            : 'var(--apple-label-primary)',
                          textDecoration: item.completed ? 'line-through' : 'none',
                        }}
                      >
                        {item.phase} · {item.title}
                      </span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        <span
                          style={{
                            fontSize: 'var(--text-caption)',
                            color: 'var(--apple-label-tertiary)',
                          }}
                        >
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
                      style={{ borderTop: '1px solid var(--apple-separator)' }}
                    >
                      <div className="grid grid-cols-2 gap-2">
                        <select
                          aria-label={`${item.title} 담당자`}
                          disabled={isOfflineReadOnly}
                          value={item.owner}
                          onChange={(e) =>
                            void onUpdateChecklistItem(item.id, {
                              owner: e.target.value as 'SPOUSE_A' | 'SPOUSE_B' | 'JOINT',
                            })
                          }
                          className="apple-input px-2"
                          style={{ minHeight: 'var(--touch-min)', fontSize: 'var(--text-caption)' }}
                        >
                          {OWNER_OPTIONS.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </select>
                        <input
                          type="date"
                          aria-label={`${item.title} 목표일`}
                          disabled={isOfflineReadOnly}
                          value={item.dueDate ?? ''}
                          onChange={(e) =>
                            void onUpdateChecklistItem(item.id, { dueDate: e.target.value || undefined })
                          }
                          className="apple-input px-2"
                          style={{ minHeight: 'var(--touch-min)', fontSize: 'var(--text-caption)' }}
                        />
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          disabled={isOfflineReadOnly}
                          value={memoValue}
                          onChange={(e) =>
                            setDraftMemos((prev) => ({ ...prev, [item.id]: e.target.value }))
                          }
                          placeholder="메모"
                          className="apple-input flex-1 px-2.5"
                          style={{ minHeight: 'var(--touch-min)', fontSize: 'var(--text-caption)' }}
                        />
                        {memoDirty && (
                          <button
                            type="button"
                            disabled={isOfflineReadOnly || savingCheckId === item.id}
                            onClick={() => void handleSaveChecklistMemo(item)}
                            className="apple-btn-primary apple-pressable shrink-0 px-3"
                            style={{ minHeight: 'var(--touch-min)', fontSize: 'var(--text-caption)' }}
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

      {/* 3. Execution Boards — 1 Inset Grouped container */}
      <section className="flex flex-col gap-1.5" aria-label="세부 보드">
        <h3
          className="m-0 px-1 font-semibold"
          style={{ fontSize: 'var(--text-subhead)', color: 'var(--apple-label-secondary)' }}
        >
          세부 관리
        </h3>

        <div className="card overflow-hidden">
          {/* 해외주식 */}
          <button
            type="button"
            aria-expanded={openBoard === 'stock'}
            onClick={() => setOpenBoard((b) => (b === 'stock' ? null : 'stock'))}
            className="apple-pressable flex w-full items-center justify-between gap-2 border-0 bg-transparent px-4 py-3.5 text-left"
            style={{ color: 'var(--apple-label-primary)' }}
          >
            <span className="font-medium" style={{ fontSize: 'var(--text-body)' }}>
              해외주식 분할매도
            </span>
            <span className="flex items-center gap-1.5">
              <span className="numeric" style={{ fontSize: 'var(--text-subhead)', color: 'var(--apple-label-secondary)' }}>
                {draftStock.tranches.length}건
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
              <input
                type="text"
                aria-label="양도세 유보 계좌명"
                disabled={isOfflineReadOnly}
                value={draftStock.taxReserveAccountName}
                onChange={(e) => {
                  setDraftStock((p) => ({ ...p, taxReserveAccountName: e.target.value }));
                  setStockDirty(true);
                }}
                placeholder="유보 계좌명"
                className="apple-input w-full px-3"
                style={{ fontSize: 'var(--text-caption)' }}
              />
              <NumericManwonInput
                label="유보 적립액"
                value={draftStock.taxReserveConfirmedManwon}
                onChange={(v) => {
                  setDraftStock((p) => ({ ...p, taxReserveConfirmedManwon: v }));
                  setStockDirty(true);
                }}
                quickSteps={[-500, -100, 100, 500]}
                disabled={isOfflineReadOnly}
              />

              {draftStock.tranches.length > 0 && (
                <ul className="m-0 flex list-none flex-col p-0">
                  {draftStock.tranches.map((tr, i) => (
                    <li
                      key={tr.id}
                      className="flex flex-col gap-1.5 py-2.5"
                      style={{ borderTop: i === 0 ? 'none' : '1px solid var(--apple-separator)' }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-medium" style={{ fontSize: 'var(--text-caption)' }}>
                          {tr.sellYear} · {OWNER_SHORT[tr.owner]} · {tr.tickerOrAccount}
                        </span>
                        {confirmDeleteKey === `stock:${tr.id}` ? (
                          <div className="flex shrink-0 items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteKey(null)}
                              className="apple-pressable min-h-[44px] rounded-[0.5rem] border px-2.5 font-medium"
                              style={{
                                borderColor: 'var(--apple-separator)',
                                background: 'var(--apple-bg-secondary)',
                                color: 'var(--apple-label-secondary)',
                                fontSize: 'var(--text-caption)',
                              }}
                            >
                              취소
                            </button>
                            <button
                              type="button"
                              disabled={isOfflineReadOnly}
                              onClick={() => {
                                const prevTranches = draftStock.tranches;
                                setDraftStock((p) => ({
                                  ...p,
                                  tranches: p.tranches.filter((t) => t.id !== tr.id),
                                }));
                                setStockDirty(true);
                                setConfirmDeleteKey(null);
                                setUndoDelete({
                                  label: `${tr.tickerOrAccount} 항목 삭제됨`,
                                  restore: () => {
                                    setDraftStock((p) => ({ ...p, tranches: prevTranches }));
                                    setStockDirty(true);
                                  },
                                });
                              }}
                              className="apple-pressable min-h-[44px] rounded-[0.5rem] border-0 px-2.5 font-semibold text-white"
                              style={{
                                background: 'var(--apple-red)',
                                fontSize: 'var(--text-caption)',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              항목 삭제
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={isOfflineReadOnly}
                            aria-label="삭제"
                            onClick={() => setConfirmDeleteKey(`stock:${tr.id}`)}
                            className="apple-pressable flex h-11 w-11 shrink-0 items-center justify-center rounded-[0.5rem] border-0 bg-transparent p-0"
                            style={{ color: 'var(--apple-red-text)' }}
                          >
                            <Trash2 size={15} strokeWidth={1.6} aria-hidden="true" />
                          </button>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-2" style={{ fontSize: 'var(--text-caption)' }}>
                        <span className="numeric" style={{ color: 'var(--apple-label-tertiary)' }}>
                          {tr.plannedEvalManwon.toLocaleString()}만 / 원가 {tr.costBasisManwon.toLocaleString()}만
                        </span>
                        <div className="flex gap-3">
                          <label className="flex items-center gap-1">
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
                            />
                            매도
                          </label>
                          <label className="flex items-center gap-1">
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
                            />
                            환전
                          </label>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              {!isOfflineReadOnly && (
                <div className="flex flex-col gap-2 pt-2" style={{ borderTop: '1px solid var(--apple-separator)' }}>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      aria-label="명의자"
                      value={newTrancheOwner}
                      onChange={(e) => setNewTrancheOwner(e.target.value as 'SPOUSE_A' | 'SPOUSE_B')}
                      className="apple-input px-2"
                      style={{ fontSize: 'var(--text-caption)' }}
                    >
                      <option value="SPOUSE_A">양두희</option>
                      <option value="SPOUSE_B">최수인</option>
                    </select>
                    <select
                      aria-label="매도 연도"
                      value={newTrancheYear}
                      onChange={(e) => setNewTrancheYear(Number(e.target.value))}
                      className="apple-input px-2"
                      style={{ fontSize: 'var(--text-caption)' }}
                    >
                      <option value={2026}>2026년</option>
                      <option value={2027}>2027년</option>
                      <option value={2028}>2028년</option>
                    </select>
                  </div>
                  <input
                    type="text"
                    value={newTrancheAccount}
                    onChange={(e) => setNewTrancheAccount(e.target.value)}
                    placeholder="종목 / 계좌"
                    className="apple-input px-3"
                    style={{ fontSize: 'var(--text-caption)' }}
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      inputMode="numeric"
                      value={newTrancheEval || ''}
                      onChange={(e) => setNewTrancheEval(Math.max(0, Number(e.target.value) || 0))}
                      placeholder="매도(만원)"
                      className="apple-input px-2.5 text-right"
                      style={{ fontSize: 'var(--text-caption)' }}
                    />
                    <input
                      type="number"
                      inputMode="numeric"
                      value={newTrancheCost || ''}
                      onChange={(e) => setNewTrancheCost(Math.max(0, Number(e.target.value) || 0))}
                      placeholder="원가(만원)"
                      className="apple-input px-2.5 text-right"
                      style={{ fontSize: 'var(--text-caption)' }}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleAddTranche}
                    className="apple-btn-secondary apple-pressable flex items-center justify-center gap-1"
                    style={{ minHeight: 'var(--touch-min)', fontSize: 'var(--text-caption)' }}
                  >
                    <Plus size={14} strokeWidth={1.5} aria-hidden="true" />
                    추가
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
                  {savingStock ? '저장 중...' : '저장'}
                </button>
              )}
            </div>
          )}

          {/* 허가 서류 */}
          <button
            type="button"
            aria-expanded={openBoard === 'docs'}
            onClick={() => setOpenBoard((b) => (b === 'docs' ? null : 'docs'))}
            className="apple-pressable flex w-full items-center justify-between gap-2 border-0 bg-transparent px-4 py-3.5 text-left"
            style={{
              borderTop: '1px solid var(--apple-separator)',
              color: 'var(--apple-label-primary)',
            }}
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
                  style={{
                    transform: `scaleX(${docsPct / 100})`,
                    background: 'var(--apple-green-graphic)',
                  }}
                />
              </div>

              <ul className="m-0 flex list-none flex-col p-0">
                {draftDocs.map((doc, idx) => {
                  const exp = expandedDocId === doc.id;
                  return (
                    <li
                      key={doc.id}
                      style={{ borderTop: idx === 0 ? 'none' : '1px solid var(--apple-separator)' }}
                    >
                      <div className="flex items-center gap-2.5 py-2.5">
                        <input
                          type="checkbox"
                          aria-label={doc.title}
                          disabled={isOfflineReadOnly}
                          checked={doc.prepared}
                          onChange={(e) => {
                            setDraftDocs((prev) =>
                              prev.map((d) =>
                                d.id === doc.id ? { ...d, prepared: e.target.checked } : d
                              )
                            );
                            setDocsDirty(true);
                          }}
                          className="h-5 w-5 shrink-0"
                          style={{ accentColor: 'var(--apple-green-graphic)' }}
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
                          <span className="shrink-0" style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}>
                            {doc.issuedDate ?? doc.issuer}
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
                                prev.map((d) =>
                                  d.id === doc.id ? { ...d, issuedDate: e.target.value || null } : d
                                )
                              );
                              setDocsDirty(true);
                            }}
                            className="apple-input px-2"
                            style={{ minHeight: 'var(--touch-min)', fontSize: 'var(--text-caption)' }}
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
                            style={{ minHeight: 'var(--touch-min)', fontSize: 'var(--text-caption)' }}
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

          {/* 이사·인테리어 예산 */}
          <button
            type="button"
            aria-expanded={openBoard === 'budget'}
            onClick={() => setOpenBoard((b) => (b === 'budget' ? null : 'budget'))}
            className="apple-pressable flex w-full items-center justify-between gap-2 border-0 bg-transparent px-4 py-3.5 text-left"
            style={{
              borderTop: '1px solid var(--apple-separator)',
              color: 'var(--apple-label-primary)',
            }}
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
              <div className="grid grid-cols-3 gap-2 text-center" style={{ fontSize: 'var(--text-caption)' }}>
                <div>
                  <span className="block" style={{ color: 'var(--apple-label-tertiary)' }}>이사·보관</span>
                  <span className="numeric font-semibold">{budgetSubtotals.movingAndStorageManwon.toLocaleString()}만</span>
                </div>
                <div>
                  <span className="block" style={{ color: 'var(--apple-label-tertiary)' }}>59 인테리어</span>
                  <span className="numeric font-semibold">{budgetSubtotals.interiorReserve59Manwon.toLocaleString()}만</span>
                </div>
                <div>
                  <span className="block" style={{ color: 'var(--apple-label-tertiary)' }}>84 인테리어</span>
                  <span className="numeric font-semibold">{budgetSubtotals.interiorReserve84Manwon.toLocaleString()}만</span>
                </div>
              </div>

              {draftBudget.length > 0 && (
                <ul className="m-0 flex list-none flex-col p-0">
                  {draftBudget.map((item, i) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-2 py-2"
                      style={{ borderTop: i === 0 ? '1px solid var(--apple-separator)' : '1px solid var(--apple-separator)' }}
                    >
                      <div className="min-w-0">
                        <span className="block truncate font-medium" style={{ fontSize: 'var(--text-subhead)' }}>
                          {BUDGET_CATEGORY_LABEL[item.category]} · {item.title}
                        </span>
                        {item.vendor && (
                          <span style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}>
                            {item.vendor}
                          </span>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="numeric font-semibold" style={{ fontSize: 'var(--text-caption)' }}>
                          {item.estimatedManwon.toLocaleString()}만
                        </span>
                        {confirmDeleteKey === `budget:${item.id}` ? (
                          <div className="flex shrink-0 items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteKey(null)}
                              className="apple-pressable min-h-[44px] rounded-[0.5rem] border px-2.5 font-medium"
                              style={{
                                borderColor: 'var(--apple-separator)',
                                background: 'var(--apple-bg-secondary)',
                                color: 'var(--apple-label-secondary)',
                                fontSize: 'var(--text-caption)',
                              }}
                            >
                              취소
                            </button>
                            <button
                              type="button"
                              disabled={isOfflineReadOnly}
                              onClick={() => {
                                const prevBudget = draftBudget;
                                setDraftBudget((p) => p.filter((b) => b.id !== item.id));
                                setBudgetDirty(true);
                                setConfirmDeleteKey(null);
                                setUndoDelete({
                                  label: `${item.title} 항목 삭제됨`,
                                  restore: () => {
                                    setDraftBudget(prevBudget);
                                    setBudgetDirty(true);
                                  },
                                });
                              }}
                              className="apple-pressable min-h-[44px] rounded-[0.5rem] border-0 px-2.5 font-semibold text-white"
                              style={{
                                background: 'var(--apple-red)',
                                fontSize: 'var(--text-caption)',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              항목 삭제
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={isOfflineReadOnly}
                            aria-label="삭제"
                            onClick={() => setConfirmDeleteKey(`budget:${item.id}`)}
                            className="apple-pressable flex h-11 w-11 shrink-0 items-center justify-center rounded-[0.5rem] border-0 bg-transparent p-0"
                            style={{ color: 'var(--apple-red-text)' }}
                          >
                            <Trash2 size={15} strokeWidth={1.6} aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              {!isOfflineReadOnly && (
                <div className="flex flex-col gap-2 pt-2" style={{ borderTop: '1px solid var(--apple-separator)' }}>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      aria-label="예산 분류"
                      value={newBudgetCat}
                      onChange={(e) => setNewBudgetCat(e.target.value as MovingBudgetItem['category'])}
                      className="apple-input px-2"
                      style={{ fontSize: 'var(--text-caption)' }}
                    >
                      {(Object.keys(BUDGET_CATEGORY_LABEL) as MovingBudgetItem['category'][]).map((c) => (
                        <option key={c} value={c}>
                          {BUDGET_CATEGORY_LABEL[c]}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      inputMode="numeric"
                      value={newBudgetEst || ''}
                      onChange={(e) => setNewBudgetEst(Math.max(0, Number(e.target.value) || 0))}
                      placeholder="금액(만원)"
                      className="apple-input px-2.5 text-right"
                      style={{ fontSize: 'var(--text-caption)' }}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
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
                  </div>
                  <button
                    type="button"
                    onClick={handleAddBudgetItem}
                    className="apple-btn-secondary apple-pressable flex items-center justify-center gap-1"
                    style={{ minHeight: '2.5rem', fontSize: 'var(--text-caption)' }}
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
                    style={{ minHeight: 'var(--touch-min)', fontSize: 'var(--text-caption)' }}
                  >
                    예산만 저장
                  </button>
                )}
                <button
                  type="button"
                  disabled={isOfflineReadOnly || savingBudget}
                  onClick={() => void handleSaveBudget(true)}
                  className={`apple-btn-primary apple-pressable w-full ${budgetDirty ? '' : 'col-span-2'}`}
                  style={{ minHeight: 'var(--touch-min)', fontSize: 'var(--text-caption)' }}
                >
                  {savingBudget ? '반영 중...' : '공유 기준값 반영'}
                </button>
              </div>
            </div>
          )}

          {/* 은행 상담 */}
          <button
            type="button"
            aria-expanded={openBoard === 'bank'}
            onClick={() => setOpenBoard((b) => (b === 'bank' ? null : 'bank'))}
            className="apple-pressable flex w-full items-center justify-between gap-2 border-0 bg-transparent px-4 py-3.5 text-left"
            style={{
              borderTop: '1px solid var(--apple-separator)',
              color: 'var(--apple-label-primary)',
            }}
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
                  {draftBanks.map((log, i) => (
                    <li
                      key={log.id}
                      className="flex flex-col gap-0.5 py-2.5"
                      style={{ borderTop: i === 0 ? 'none' : '1px solid var(--apple-separator)' }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold" style={{ fontSize: 'var(--text-subhead)' }}>
                          {log.bankAndBranch}
                        </span>
                        {confirmDeleteKey === `bank:${log.id}` ? (
                          <div className="flex shrink-0 items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteKey(null)}
                              className="apple-pressable min-h-[44px] rounded-[0.5rem] border px-2.5 font-medium"
                              style={{
                                borderColor: 'var(--apple-separator)',
                                background: 'var(--apple-bg-secondary)',
                                color: 'var(--apple-label-secondary)',
                                fontSize: 'var(--text-caption)',
                              }}
                            >
                              취소
                            </button>
                            <button
                              type="button"
                              disabled={isOfflineReadOnly}
                              onClick={() => {
                                const prevBanks = draftBanks;
                                setDraftBanks((p) => p.filter((b) => b.id !== log.id));
                                setBankDirty(true);
                                setConfirmDeleteKey(null);
                                setUndoDelete({
                                  label: `${log.bankAndBranch} 기록 삭제됨`,
                                  restore: () => {
                                    setDraftBanks(prevBanks);
                                    setBankDirty(true);
                                  },
                                });
                              }}
                              className="apple-pressable min-h-[44px] rounded-[0.5rem] border-0 px-2.5 font-semibold text-white"
                              style={{
                                background: 'var(--apple-red)',
                                fontSize: 'var(--text-caption)',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              항목 삭제
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={isOfflineReadOnly}
                            aria-label="삭제"
                            onClick={() => setConfirmDeleteKey(`bank:${log.id}`)}
                            className="apple-pressable flex h-11 w-11 shrink-0 items-center justify-center rounded-[0.5rem] border-0 bg-transparent p-0"
                            style={{ color: 'var(--apple-red-text)' }}
                          >
                            <Trash2 size={15} strokeWidth={1.6} aria-hidden="true" />
                          </button>
                        )}
                      </div>
                      <span className="numeric" style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)', textAlign: 'left' }}>
                        {log.consultDate} · {log.quotedRatePct}% {getInterestTypeLabel(log.interestType).replace('5년 ', '')} · 처분 {log.disposalConditionMonths}개월 · 합산 {log.combinedIncomeAllowed ? '가능' : '불가'}
                      </span>
                      {log.memo && (
                        <span style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}>
                          {log.counselorName ? `${log.counselorName} · ` : ''}{log.memo}
                        </span>
                      )}
                    </li>
                  ))}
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
                    <select
                      aria-label="금리 유형"
                      value={newBankType}
                      onChange={(e) => setNewBankType(e.target.value as InterestType)}
                      className="apple-input px-1.5"
                      style={{ fontSize: 'var(--text-caption)' }}
                    >
                      <option value="PERIODIC_5Y">주기형</option>
                      <option value="MIXED_5Y">혼합형</option>
                      <option value="VARIABLE">변동형</option>
                    </select>
                    <input
                      type="number"
                      inputMode="numeric"
                      value={newBankDisposalMonths}
                      onChange={(e) => setNewBankDisposalMonths(e.target.value)}
                      placeholder="개월"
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
                      <input
                        type="checkbox"
                        checked={newBankCombined}
                        onChange={(e) => setNewBankCombined(e.target.checked)}
                      />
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
                    style={{ minHeight: 'var(--touch-min)', fontSize: 'var(--text-caption)' }}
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

      {undoDelete && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed left-4 right-4 z-40 flex justify-center"
          style={{ bottom: 'calc(5rem + env(safe-area-inset-bottom))' }}
        >
          <div
            className="flex max-w-[360px] items-center gap-3 rounded-full px-4 py-1.5 text-white shadow-lg"
            style={{
              background: 'rgba(28, 28, 30, 0.94)',
              fontSize: 'var(--text-caption)',
            }}
          >
            <span className="truncate">{undoDelete.label}</span>
            <button
              type="button"
              onClick={() => {
                undoDelete.restore();
                setUndoDelete(null);
              }}
              className="apple-pressable shrink-0 border-0 bg-transparent px-1 font-semibold"
              style={{
                minHeight: 'var(--touch-min)',
                color: '#7cc4ff',
                fontSize: 'var(--text-caption)',
                whiteSpace: 'nowrap',
              }}
            >
              실행 취소
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
