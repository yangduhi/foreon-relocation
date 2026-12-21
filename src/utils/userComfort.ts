import type {
  ActivityLogItem,
  ChecklistItem,
  DeltaBriefingSummary,
  PermitDocItem,
  PolicyAlert,
  TimelineDates,
} from '../types/domain';
import { formatCompactEok, formatKoreanManwon, formatSpouseName } from './format';
import { evaluateTimelineDeadlines } from './timeline';

export type PreferredUnit = 'ALL' | 'FOREON_59' | 'FOREON_84';
export type ViewDensity = 'simple' | 'detailed';
export type CoupleReaction = 'LIKE' | 'HOLD' | 'PASS';
export type CoupleConsensus = 'BOTH_LIKE' | 'DISAGREE' | 'NONE';

export interface CoupleReactionsMap {
  양두희?: CoupleReaction;
  최수인?: CoupleReaction;
}

const REACTION_TAG_REGEX = /\s*\[반응:([^\]]+)\]\s*$/;

/**
 * #24 ListingItem.notes 끝에 인코딩된 부부 반응 태그 파싱 (서버 스키마 무변경 실시간 동기화).
 */
export function parseCoupleReactions(notes: string | undefined | null): CoupleReactionsMap {
  if (!notes) return {};
  const match = REACTION_TAG_REGEX.exec(notes);
  if (!match) return {};
  const result: CoupleReactionsMap = {};
  for (const part of match[1].split(',')) {
    const [rawKey, rawVal] = part.split('=').map((s) => s.trim());
    if (
      (rawKey === '양두희' || rawKey === '최수인') &&
      (rawVal === 'LIKE' || rawVal === 'HOLD' || rawVal === 'PASS')
    ) {
      result[rawKey] = rawVal;
    }
  }
  return result;
}

export function stripCoupleReactionTag(notes: string | undefined | null): string {
  if (!notes) return '';
  return notes.replace(REACTION_TAG_REGEX, '').trimEnd();
}

export function setCoupleReaction(
  notes: string | undefined | null,
  spouseLabel: string,
  reaction: CoupleReaction | null
): string {
  const cleanNotes = stripCoupleReactionTag(notes);
  const current = parseCoupleReactions(notes);
  const normalized = formatSpouseName(spouseLabel);
  const key: '양두희' | '최수인' = normalized.includes('최수인') ? '최수인' : '양두희';

  if (reaction === null || current[key] === reaction) {
    delete current[key];
  } else {
    current[key] = reaction;
  }

  const entries = (['양두희', '최수인'] as const)
    .filter((k) => Boolean(current[k]))
    .map((k) => `${k}=${current[k]}`);

  if (entries.length === 0) return cleanNotes;
  const tag = `[반응:${entries.join(',')}]`;
  return cleanNotes ? `${cleanNotes} ${tag}` : tag;
}

export function getCoupleConsensus(reactions: CoupleReactionsMap): CoupleConsensus {
  const a = reactions['양두희'];
  const b = reactions['최수인'];
  if (!a || !b) return 'NONE';
  if (a === 'LIKE' && b === 'LIKE') return 'BOTH_LIKE';
  if (a !== b) return 'DISAGREE';
  return 'NONE';
}

/**
 * #1 자연어 1줄 브리핑 생성
 */
export function buildNaturalBriefingSentence(params: {
  preferredUnit: PreferredUnit;
  surplus59Manwon: number;
  surplus84Manwon: number;
  deltaBriefing: DeltaBriefingSummary;
}): string {
  const { preferredUnit, surplus59Manwon, surplus84Manwon, deltaBriefing } = params;
  const describeSurplus = (val: number) =>
    val >= 0
      ? `${formatKoreanManwon(val)} 여유`
      : `${formatKoreanManwon(Math.abs(val))} 부족`;

  let mainSentence: string;
  if (preferredUnit === 'FOREON_59') {
    mainSentence = `오늘 주력 포레온 59㎡는 ${describeSurplus(surplus59Manwon)} 상태예요.`;
  } else if (preferredUnit === 'FOREON_84') {
    mainSentence = `오늘 주력 포레온 84㎡는 ${describeSurplus(surplus84Manwon)} 상태예요.`;
  } else {
    mainSentence = `오늘 포레온 59㎡는 ${describeSurplus(surplus59Manwon)}, 84㎡는 ${describeSurplus(surplus84Manwon)}해요.`;
  }

  const parts: string[] = [];
  if (deltaBriefing.priceDropCount > 0) {
    parts.push(`가격 인하 ${deltaBriefing.priceDropCount}건`);
  }
  if (deltaBriefing.newListingsCount > 0) {
    parts.push(`신규 매물 ${deltaBriefing.newListingsCount}건`);
  }
  if (deltaBriefing.newRealDealsCount > 0) {
    parts.push(`새 실거래 ${deltaBriefing.newRealDealsCount}건`);
  }

  if (parts.length > 0) {
    return `${mainSentence} 어제보다 ${parts.join(' · ')}이 새로 잡혔어요.`;
  }
  return mainSentence;
}

/**
 * #4 이전 세션/어제 대비 KPI 스냅샷 저장 및 변화량 계산
 */
export interface KpiSnapshot {
  dateKey: string; // YYYY-MM-DD
  godeokSellManwon: number;
  foreon59BuyManwon: number;
  foreon84BuyManwon: number;
  surplus59Manwon: number;
  surplus84Manwon: number;
}

export interface KpiDeltas {
  godeokSellDelta: number;
  foreon59Delta: number;
  foreon84Delta: number;
  surplus59Delta: number;
  surplus84Delta: number;
  hasAnyChange: boolean;
}

const KPI_SNAPSHOT_KEY = 'foreon_kpi_snapshot_v1';

export function computeKpiDeltas(
  prev: KpiSnapshot | null,
  curr: Omit<KpiSnapshot, 'dateKey'>
): KpiDeltas {
  if (!prev) {
    return {
      godeokSellDelta: 0,
      foreon59Delta: 0,
      foreon84Delta: 0,
      surplus59Delta: 0,
      surplus84Delta: 0,
      hasAnyChange: false,
    };
  }
  const godeokSellDelta = Math.round(curr.godeokSellManwon - prev.godeokSellManwon);
  const foreon59Delta = Math.round(curr.foreon59BuyManwon - prev.foreon59BuyManwon);
  const foreon84Delta = Math.round(curr.foreon84BuyManwon - prev.foreon84BuyManwon);
  const surplus59Delta = Math.round(curr.surplus59Manwon - prev.surplus59Manwon);
  const surplus84Delta = Math.round(curr.surplus84Manwon - prev.surplus84Manwon);
  return {
    godeokSellDelta,
    foreon59Delta,
    foreon84Delta,
    surplus59Delta,
    surplus84Delta,
    hasAnyChange:
      godeokSellDelta !== 0 ||
      foreon59Delta !== 0 ||
      foreon84Delta !== 0 ||
      surplus59Delta !== 0 ||
      surplus84Delta !== 0,
  };
}

export function loadAndRotateKpiSnapshot(
  todayKey: string,
  current: Omit<KpiSnapshot, 'dateKey'>
): KpiSnapshot | null {
  try {
    const raw = window.localStorage.getItem(KPI_SNAPSHOT_KEY);
    if (!raw) {
      window.localStorage.setItem(
        KPI_SNAPSHOT_KEY,
        JSON.stringify({ baseline: { ...current, dateKey: todayKey }, latest: { ...current, dateKey: todayKey } })
      );
      return null;
    }
    const parsed = JSON.parse(raw) as { baseline?: KpiSnapshot; latest?: KpiSnapshot };
    const baseline = parsed.baseline ?? null;
    const latest = parsed.latest ?? null;

    if (latest && latest.dateKey !== todayKey) {
      // New day: promote yesterday's latest to today's baseline
      window.localStorage.setItem(
        KPI_SNAPSHOT_KEY,
        JSON.stringify({ baseline: latest, latest: { ...current, dateKey: todayKey } })
      );
      return latest;
    }

    // Same day: keep baseline, update latest
    window.localStorage.setItem(
      KPI_SNAPSHOT_KEY,
      JSON.stringify({
        baseline: baseline ?? { ...current, dateKey: todayKey },
        latest: { ...current, dateKey: todayKey },
      })
    );
    return baseline;
  } catch {
    return null;
  }
}

/**
 * #7 오늘 챙길 한 가지 카드 선택기
 */
export interface TodayOneThing {
  title: string;
  subtitle: string;
  actionLabel: string;
  target: 'listings' | 'simulator' | 'execution' | 'policy';
  urgency: 'urgent' | 'normal' | 'calm';
}

export function pickTodayOneThing(params: {
  timelineDates?: TimelineDates;
  checklist?: ChecklistItem[];
  docBoard?: PermitDocItem[];
  policyAlerts?: PolicyAlert[];
  deltaBriefing: DeltaBriefingSummary;
  currentUserHash?: string;
  nowMs?: number;
}): TodayOneThing {
  const nowMs = params.nowMs ?? Date.now();

  // 1. Timeline conflict
  if (params.timelineDates) {
    const tl = evaluateTimelineDeadlines(params.timelineDates);
    const highConflict = tl.conflicts.find((c) => c.level === 'HIGH');
    if (highConflict) {
      return {
        title: '잔금·허가 일정 충돌 확인이 필요해요',
        subtitle: highConflict.message,
        actionLabel: '일정 조정',
        target: 'execution',
        urgency: 'urgent',
      };
    }
  }

  // 2. Expiring permit doc (>46 days old = expiring within 14 days of 60-day validity)
  if (params.docBoard) {
    const expiringDoc = params.docBoard.find((d) => {
      if (!d.prepared || !d.issuedDate) return false;
      const issuedMs = new Date(`${d.issuedDate}T00:00:00+09:00`).getTime();
      if (!Number.isFinite(issuedMs)) return false;
      const ageDays = Math.floor((nowMs - issuedMs) / 86_400_000);
      return ageDays >= 46;
    });
    if (expiringDoc) {
      return {
        title: `‘${expiringDoc.title}’ 유효기간을 확인해 보세요`,
        subtitle: `발급일(${expiringDoc.issuedDate}) 기준 60일 유효기간이 다가오고 있어요.`,
        actionLabel: '서류 보기',
        target: 'execution',
        urgency: 'urgent',
      };
    }
  }

  // 3. Checklist item due within 7 days
  if (params.checklist) {
    const urgentItem = params.checklist
      .filter((c) => !c.completed && Boolean(c.dueDate))
      .map((c) => ({
        item: c,
        diffDays: Math.ceil(
          (new Date(`${c.dueDate}T00:00:00+09:00`).getTime() - nowMs) / 86_400_000
        ),
      }))
      .filter((x) => Number.isFinite(x.diffDays) && x.diffDays <= 7)
      .sort((a, b) => a.diffDays - b.diffDays)[0];

    if (urgentItem) {
      const when =
        urgentItem.diffDays < 0
          ? `${Math.abs(urgentItem.diffDays)}일 지남`
          : urgentItem.diffDays === 0
            ? '오늘 마감'
            : `${urgentItem.diffDays}일 남음`;
      return {
        title: urgentItem.item.title,
        subtitle: `체크리스트 마감 ${when} (${urgentItem.item.dueDate})`,
        actionLabel: '실행 보드',
        target: 'execution',
        urgency: 'urgent',
      };
    }
  }

  // 4. Unread HIGH policy alert
  if (params.policyAlerts && params.currentUserHash) {
    const unreadHigh = params.policyAlerts.find(
      (a) =>
        a.impact === 'HIGH' && !a.acknowledgedHashes.includes(params.currentUserHash!)
    );
    if (unreadHigh) {
      return {
        title: '중요 정책 알림이 도착했어요',
        subtitle: unreadHigh.title,
        actionLabel: '정책 확인',
        target: 'policy',
        urgency: 'normal',
      };
    }
  }

  // 5. Price drop or new listings
  if (params.deltaBriefing.priceDropCount > 0 || params.deltaBriefing.newListingsCount > 0) {
    const label =
      params.deltaBriefing.priceDropCount > 0
        ? `가격 인하 매물 ${params.deltaBriefing.priceDropCount}건을 먼저 확인해 보세요`
        : `신규 매물 ${params.deltaBriefing.newListingsCount}건이 올라왔어요`;
    return {
      title: label,
      subtitle:
        params.deltaBriefing.foreon59LowestLiveInManwon != null
          ? `포레온 59㎡ 최저 ${formatCompactEok(params.deltaBriefing.foreon59LowestLiveInManwon)} · 매물 탭에서 바로 대입할 수 있어요.`
          : '관심 매물을 눌러 계산기에 바로 대입해 보세요.',
      actionLabel: '매물 보기',
      target: 'listings',
      urgency: 'normal',
    };
  }

  // 6. Calm fallback
  const nextTodo = params.checklist?.find((c) => !c.completed);
  if (nextTodo) {
    return {
      title: '오늘 급한 일정은 없어요',
      subtitle: `여유 될 때 다음 단계 ‘${nextTodo.title}’를 미리 살펴보세요.`,
      actionLabel: '할 일 보기',
      target: 'execution',
      urgency: 'calm',
    };
  }

  return {
    title: '모든 준비가 순조로워요',
    subtitle: '급한 일정이나 변동이 없습니다. 여유롭게 매물을 둘러보세요.',
    actionLabel: '매물 보기',
    target: 'listings',
    urgency: 'calm',
  };
}

/**
 * #26 배우자 최근 변경 1줄 안내
 */
export function inferActivityTargetTab(
  log: ActivityLogItem
): 'briefing' | 'listings' | 'simulator' | 'execution' {
  const hay = `${log.actionType} ${log.summary}`.toLowerCase();
  if (hay.includes('매물') || hay.includes('벤치마크') || hay.includes('listing')) {
    return 'listings';
  }
  if (
    hay.includes('체크리스트') ||
    hay.includes('일정') ||
    hay.includes('서류') ||
    hay.includes('예산') ||
    hay.includes('은행') ||
    hay.includes('해외주식')
  ) {
    return 'execution';
  }
  if (hay.includes('기준값') || hay.includes('대출') || hay.includes('자산') || hay.includes('금리')) {
    return 'simulator';
  }
  return 'briefing';
}

export function pickRecentSpouseActivity(params: {
  activityLog: ActivityLogItem[];
  currentUserLabel: string;
  lastSeenActivityId: number;
}): {
  log: ActivityLogItem;
  actorName: string;
  summary: string;
  targetTab: 'briefing' | 'listings' | 'simulator' | 'execution';
} | null {
  const me = formatSpouseName(params.currentUserLabel);
  const found = params.activityLog.find((item) => {
    const actor = formatSpouseName(item.actorLabel);
    return (
      item.id > params.lastSeenActivityId &&
      actor !== me &&
      actor !== 'system' &&
      actor !== '시스템'
    );
  });
  if (!found) return null;
  return {
    log: found,
    actorName: formatSpouseName(found.actorLabel),
    summary: formatSpouseName(found.summary),
    targetTab: inferActivityTargetTab(found),
  };
}
