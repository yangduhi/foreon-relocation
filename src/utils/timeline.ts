import type { TimelineDates } from '../types/domain';

export interface DeadlineItem {
  id: string;
  title: string;
  ruleSummary: string;
  dueDateIso: string | null;
  dDay: number | null;
  status: 'GUIDE' | 'OK' | 'SOON' | 'OVERDUE';
}

export interface TimelineConflict {
  level: 'HIGH' | 'MEDIUM';
  message: string;
}

function parseIsoDate(iso: string | null): Date | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m, d] = iso.split('-').map((n) => Number.parseInt(n, 10));
  const dt = new Date(Date.UTC(y, m - 1, d));
  return Number.isNaN(dt.getTime()) ? null : dt;
}

function addMonthsIso(date: Date, months: number): string {
  const next = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, date.getUTCDate()));
  return next.toISOString().slice(0, 10);
}

function addYearsIso(date: Date, years: number): string {
  const next = new Date(Date.UTC(date.getUTCFullYear() + years, date.getUTCMonth(), date.getUTCDate()));
  return next.toISOString().slice(0, 10);
}

function diffDaysFromBase(targetIso: string, baseDate: Date): number {
  const t = parseIsoDate(targetIso);
  if (!t) return 0;
  const b = new Date(Date.UTC(baseDate.getUTCFullYear(), baseDate.getUTCMonth(), baseDate.getUTCDate()));
  return Math.round((t.getTime() - b.getTime()) / (24 * 60 * 60 * 1000));
}

function toDeadlineStatus(dDay: number): DeadlineItem['status'] {
  if (dDay < 0) return 'OVERDUE';
  if (dDay <= 30) return 'SOON';
  return 'OK';
}

/**
 * 4대 법정·금융 기한 D-Day 역산 및 잔금일 선후 충돌 검사 순수 함수
 */
export function evaluateTimelineDeadlines(
  dates: TimelineDates,
  disposalYearsRegulated = 2,
  todayOverride?: Date
): { items: DeadlineItem[]; conflicts: TimelineConflict[]; allEmpty: boolean } {
  const today = todayOverride ?? new Date();
  const godeokClosing = parseIsoDate(dates.godeokClosingDate);
  const foreonPermit = parseIsoDate(dates.foreonPermitDate);
  const foreonClosing = parseIsoDate(dates.foreonClosingDate);

  const allEmpty =
    !dates.godeokPermitDate &&
    !dates.godeokClosingDate &&
    !dates.foreonPermitDate &&
    !dates.foreonClosingDate;

  const permitMoveInIso = foreonPermit ? addMonthsIso(foreonPermit, 4) : null;
  const permitMoveInDDay = permitMoveInIso ? diffDaysFromBase(permitMoveInIso, today) : null;

  const liveIn2yIso = foreonClosing ? addYearsIso(foreonClosing, 2) : null;
  const liveIn2yDDay = liveIn2yIso ? diffDaysFromBase(liveIn2yIso, today) : null;

  const loan6mIso = foreonClosing ? addMonthsIso(foreonClosing, 6) : null;
  const loan6mDDay = loan6mIso ? diffDaysFromBase(loan6mIso, today) : null;

  const tax2yIso = foreonClosing ? addYearsIso(foreonClosing, disposalYearsRegulated) : null;
  const tax2yDDay = tax2yIso ? diffDaysFromBase(tax2yIso, today) : null;

  const items: DeadlineItem[] = [
    {
      id: 'permit-move-in',
      title: '토지거래허가 입주 기한',
      ruleSummary: '허가일로부터 4개월 이내 전입 및 입주 의무',
      dueDateIso: permitMoveInIso,
      dDay: permitMoveInDDay,
      status: permitMoveInDDay === null ? 'GUIDE' : toDeadlineStatus(permitMoveInDDay),
    },
    {
      id: 'live-in-2y',
      title: '실거주 의무 유지 기간',
      ruleSummary: '취득일(잔금일)로부터 2년간 실거주 유지 의무',
      dueDateIso: liveIn2yIso,
      dDay: liveIn2yDDay,
      status: liveIn2yDDay === null ? 'GUIDE' : toDeadlineStatus(liveIn2yDDay),
    },
    {
      id: 'loan-disposal-6m',
      title: '처분조건부 주담대 기한',
      ruleSummary: '대출 실행일로부터 6개월 이내 기존주택 처분등기·전입 완료',
      dueDateIso: loan6mIso,
      dDay: loan6mDDay,
      status: loan6mDDay === null ? 'GUIDE' : toDeadlineStatus(loan6mDDay),
    },
    {
      id: 'temp-two-house-tax',
      title: '일시적 2주택 양도세 처분 기한',
      ruleSummary: `세법상 조정지역 ${disposalYearsRegulated}년 이내 기존주택 처분 (은행 약정 6개월 별도)`,
      dueDateIso: tax2yIso,
      dDay: tax2yDDay,
      status: tax2yDDay === null ? 'GUIDE' : toDeadlineStatus(tax2yDDay),
    },
  ];

  const conflicts: TimelineConflict[] = [];
  if (godeokClosing && foreonClosing) {
    const gapDays = Math.round((godeokClosing.getTime() - foreonClosing.getTime()) / (24 * 60 * 60 * 1000));
    if (gapDays > 0) {
      conflicts.push({
        level: 'HIGH',
        message: `고덕 매도 잔금일이 포레온 매수 잔금일보다 ${gapDays}일 늦습니다. 잔금 공백 브릿지 자금·처분조건부 주담대 약정을 반드시 확인하세요.`,
      });
    } else if (gapDays === 0) {
      conflicts.push({
        level: 'MEDIUM',
        message: '고덕 매도와 포레온 매수 잔금일이 당일 동일합니다. 등기 말소·송금 순서 지연 위험이 있어 시간대 조율이 필요합니다.',
      });
    }
  }
  if (foreonPermit && foreonClosing) {
    const permitToClosingDays = Math.round(
      (foreonClosing.getTime() - foreonPermit.getTime()) / (24 * 60 * 60 * 1000)
    );
    if (permitToClosingDays > 120) {
      conflicts.push({
        level: 'HIGH',
        message: `포레온 허가일부터 잔금일까지 ${permitToClosingDays}일로 4개월 입주 기한을 초과할 수 있습니다.`,
      });
    }
  }

  return { items, conflicts, allEmpty };
}

export function formatDDay(dDay: number | null): string {
  if (dDay === null) return '원칙 기준';
  if (dDay === 0) return 'D-Day';
  return dDay > 0 ? `D-${dDay}` : `D+${Math.abs(dDay)}`;
}
