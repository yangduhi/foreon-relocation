import type { OccupancyStatus, PrimaryComplexCode } from '../types/domain';

export interface ParsedListingDraft {
  complex: PrimaryComplexCode;
  building: string;
  areaM2: number;
  floorInfo: string;
  priceManwon: number;
  occupancyStatus: OccupancyStatus;
  confidenceNotes: string[];
}

/**
 * 붙여넣은 부동산 매물 텍스트에서 단지·동·면적·층/향·가격·전세승계 여부를 추출하는 순수 정규식 파서.
 * 추출된 값은 항상 사용자 확인 폼에서 수정·검증 후 등록한다.
 */
export function parseListingText(rawText: string): ParsedListingDraft {
  const text = rawText.replace(/\s+/g, ' ').trim();
  const confidenceNotes: string[] = [];

  // 1. 단지 판별
  let complex: PrimaryComplexCode = 'OLYMPIC_PARK_FOREON';
  if (/고덕\s*자이|고자/i.test(text)) {
    complex = 'GODEOK_XI_REFERENCE';
    confidenceNotes.push('단지: 고덕자이 (참고) 감지');
  } else if (/고덕\s*센트럴|고덕센트럴|고센아|74\s*A/i.test(text)) {
    complex = 'GODEOK_CENTRAL_IPARK';
    confidenceNotes.push('단지: 고덕센트럴아이파크 감지');
  } else if (/포레온|올림픽\s*파크|둔촌/i.test(text)) {
    complex = 'OLYMPIC_PARK_FOREON';
    confidenceNotes.push('단지: 올림픽파크포레온 감지');
  } else {
    confidenceNotes.push('단지: 기본값(올림픽파크포레온) 적용 — 확인 필요');
  }

  // 2. 동 번호 추출 (예: 103동, 305 동)
  const buildingMatch = text.match(/(\d{3,4})\s*동/);
  const building = buildingMatch ? `${buildingMatch[1]}동` : '';
  if (building) {
    confidenceNotes.push(`동: ${building} 추출`);
  }

  // 3. 전용면적 추출 (㎡ / m2 / 평형 힌트)
  let areaM2 =
    complex === 'GODEOK_CENTRAL_IPARK' || complex === 'GODEOK_XI_REFERENCE' ? 74 : 59;
  const areaMatch = text.match(/(?:전용\s*)?(59|74|84|95|109|134)(?:\.\d{1,2})?\s*(?:㎡|m2|m²|제곱|타입|[A-D]\b)?/i);
  if (areaMatch) {
    areaM2 = Number.parseInt(areaMatch[1], 10);
    confidenceNotes.push(`면적: 전용 ${areaM2}㎡ 추정`);
  } else if (/25\s*평/.test(text)) {
    areaM2 = 59;
    confidenceNotes.push('면적: 25평 -> 전용 59㎡ 추정');
  } else if (/30\s*평|31\s*평/.test(text)) {
    areaM2 = 74;
    confidenceNotes.push('면적: 30평대 -> 전용 74㎡ 추정');
  } else if (/34\s*평|33\s*평/.test(text)) {
    areaM2 = 84;
    confidenceNotes.push('면적: 34평대 -> 전용 84㎡ 추정');
  }

  // 4. 층 / 향 추출 (예: 15/35층 남동향, 중층 남향, 로얄층)
  const floorParts: string[] = [];
  const floorRatioMatch = text.match(/(\d{1,2}\s*\/\s*\d{1,2}\s*층|저층|중층|고층|로얄층|\d{1,2}\s*층)/);
  if (floorRatioMatch) {
    floorParts.push(floorRatioMatch[1].replace(/\s+/g, ''));
  }
  const dirMatch = text.match(/(남동향|남서향|정남향|남향|동향|서향|북향)/);
  if (dirMatch) {
    floorParts.push(dirMatch[1]);
  }
  const floorInfo = floorParts.join(' · ');

  // 5. 가격 추출 (예: 23억 5,000, 23억5000만, 21.5억, 215,000만)
  let priceManwon = 0;
  const eokManMatch = text.match(/(\d{1,2})\s*억\s*(?:(\d{1,4}(?:,\d{3})?)\s*만?\s*원?)?/);
  const decimalEokMatch = text.match(/(\d{1,2}\.\d{1,2})\s*억/);
  const manOnlyMatch = text.match(/(\d{2,3},\d{3}|\d{5,6})\s*만\s*원?/);

  if (decimalEokMatch) {
    priceManwon = Math.round(Number.parseFloat(decimalEokMatch[1]) * 10000);
    confidenceNotes.push(`가격: ${decimalEokMatch[1]}억 -> ${priceManwon.toLocaleString()}만 원`);
  } else if (eokManMatch) {
    const eok = Number.parseInt(eokManMatch[1], 10);
    const manRaw = eokManMatch[2] ? Number.parseInt(eokManMatch[2].replace(/,/g, ''), 10) : 0;
    const man = manRaw > 0 && manRaw < 10 ? manRaw * 1000 : manRaw;
    priceManwon = eok * 10000 + man;
    confidenceNotes.push(`가격: ${priceManwon.toLocaleString()}만 원 추출`);
  } else if (manOnlyMatch) {
    priceManwon = Number.parseInt(manOnlyMatch[1].replace(/,/g, ''), 10);
    confidenceNotes.push(`가격: ${priceManwon.toLocaleString()}만 원 추출`);
  }

  // 6. 입주/전세승계 여부 판별
  let occupancyStatus: OccupancyStatus = 'MOVE_OUT_AGREED';
  if (/전세\s*승계|갭\s*투자|세입자\s*승계|만기\s*승계|임차인\s*거주\s*중|실거주\s*불가|세안고|세\s*안고/i.test(text)) {
    occupancyStatus = 'TENANT_BLOCKED';
    confidenceNotes.push('입주상태: 전세 승계 매물로 감지 (실거주 불가 경고)');
  } else if (/공실|즉시\s*입주|입주\s*가능|빈집|주인\s*거주/i.test(text)) {
    occupancyStatus = 'VACANT';
    confidenceNotes.push('입주상태: 공실/즉시입주 가능 감지');
  } else if (/협의\s*입주|퇴거\s*합의|만기\s*퇴거|이사\s*협의/i.test(text)) {
    occupancyStatus = 'MOVE_OUT_AGREED';
    confidenceNotes.push('입주상태: 퇴거 합의 가능 감지');
  }

  return {
    complex,
    building,
    areaM2,
    floorInfo,
    priceManwon,
    occupancyStatus,
    confidenceNotes,
  };
}
