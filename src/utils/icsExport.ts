import type { ChecklistItem, TimelineDates } from '../types/domain';

function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function formatYmdBasic(ymd: string): string {
  return ymd.replace(/-/g, '');
}

function nextDayYmdBasic(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + 1));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}${mm}${dd}`;
}

export function buildRelocationIcs(
  timelineDates: TimelineDates,
  checklist: ChecklistItem[]
): { content: string; eventCount: number } {
  const nowStamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const events: string[] = [];

  const milestoneSpecs: Array<{
    id: string;
    date: string | null;
    summary: string;
    description: string;
  }> = [
    {
      id: 'godeok-permit',
      date: timelineDates.godeokPermitDate,
      summary: '[갈아타기] 고덕센트럴아이파크 토지거래허가일',
      description: '고덕 매도 토지거래허가 예정일',
    },
    {
      id: 'godeok-closing',
      date: timelineDates.godeokClosingDate,
      summary: '[갈아타기] 고덕센트럴아이파크 매도 잔금일',
      description: '고덕 매도 잔금 정산 및 등기 이전일',
    },
    {
      id: 'foreon-permit',
      date: timelineDates.foreonPermitDate,
      summary: '[갈아타기] 올림픽파크포레온 토지거래허가일',
      description: '포레온 매수 토지거래허가 예정일 (허가 후 4개월 이내 실입주)',
    },
    {
      id: 'foreon-closing',
      date: timelineDates.foreonClosingDate,
      summary: '[갈아타기] 올림픽파크포레온 매수 잔금·입주일',
      description: '포레온 매수 잔금 및 입주 예정일',
    },
  ];

  for (const m of milestoneSpecs) {
    if (!m.date || !/^\d{4}-\d{2}-\d{2}$/.test(m.date)) continue;
    events.push(
      [
        'BEGIN:VEVENT',
        `UID:foreon-${m.id}-${formatYmdBasic(m.date)}@foreon-relocation`,
        `DTSTAMP:${nowStamp}`,
        `DTSTART;VALUE=DATE:${formatYmdBasic(m.date)}`,
        `DTEND;VALUE=DATE:${nextDayYmdBasic(m.date)}`,
        `SUMMARY:${escapeIcsText(m.summary)}`,
        `DESCRIPTION:${escapeIcsText(m.description)}`,
        'END:VEVENT',
      ].join('\r\n')
    );
  }

  for (const item of checklist) {
    if (item.completed || !item.dueDate || !/^\d{4}-\d{2}-\d{2}$/.test(item.dueDate)) continue;
    events.push(
      [
        'BEGIN:VEVENT',
        `UID:foreon-chk-${item.id}@foreon-relocation`,
        `DTSTAMP:${nowStamp}`,
        `DTSTART;VALUE=DATE:${formatYmdBasic(item.dueDate)}`,
        `DTEND;VALUE=DATE:${nextDayYmdBasic(item.dueDate)}`,
        `SUMMARY:${escapeIcsText(`[체크리스트] ${item.title}`)}`,
        `DESCRIPTION:${escapeIcsText(item.memo || '올림픽파크포레온 갈아타기 실행 항목')}`,
        'END:VEVENT',
      ].join('\r\n')
    );
  }

  const content = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Foreon Relocation//Couple Dashboard//KO',
    'CALSCALE:GREGORIAN',
    'X-WR-CALNAME:올림픽파크포레온 갈아타기 일정',
    ...events,
    'END:VCALENDAR',
    '',
  ].join('\r\n');

  return { content, eventCount: events.length };
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
