export interface ForeonBuildingInfo {
  buildingNumber: number;
  complexNum: 1 | 2 | 3 | 4;
  complexLabel: string;
  nearestStation: string;
  stationWalkNote: string;
  elementarySchool: string;
  highlights: string[];
}

/**
 * 올림픽파크포레온 동 번호(101~436동) → 단지·최근접 지하철역·초등학교·입지 특징 매핑.
 */
export function lookupForeonBuildingInfo(buildingRaw: string): ForeonBuildingInfo | null {
  const match = /(\d{3})/.exec(buildingRaw ?? '');
  if (!match) return null;
  const num = Number(match[1]);
  if (!Number.isFinite(num) || num < 101 || num > 499) return null;

  const complexDigit = Math.floor(num / 100);
  if (complexDigit === 1) {
    const nearStation = num <= 112;
    return {
      buildingNumber: num,
      complexNum: 1,
      complexLabel: '1단지 (북서측)',
      nearestStation: '둔촌동역 (5호선)',
      stationWalkNote: nearStation ? '도보 약 5~7분 초역세권' : '도보 약 8~10분',
      elementarySchool: '둔촌초 배정권',
      highlights: [
        nearStation ? '5호선 초역세권' : '1단지 조용한 주거 라인',
        '둔촌초 통학 편리',
        '상가·전통시장 접근 우수',
      ],
    };
  }
  if (complexDigit === 2) {
    const nearSubway = num >= 210;
    return {
      buildingNumber: num,
      complexNum: 2,
      complexLabel: '2단지 (북동측)',
      nearestStation: '둔촌오륜역 (9호선)',
      stationWalkNote: nearSubway ? '도보 약 5~8분' : '도보 약 8~11분',
      elementarySchool: '위례초 배정권',
      highlights: [
        '9호선 급행 환승 라인',
        '위례초·한산중 학군 인접',
        '보훈병원·일자산 녹지 근접',
      ],
    };
  }
  if (complexDigit === 3) {
    const nearSubway = num >= 312;
    return {
      buildingNumber: num,
      complexNum: 3,
      complexLabel: '3단지 (남동측)',
      nearestStation: '둔촌오륜역 (9호선)',
      stationWalkNote: nearSubway ? '도보 약 3~6분 초역세권' : '도보 약 6~9분',
      elementarySchool: '위례초·둔촌초 인접',
      highlights: [
        nearSubway ? '9호선 초역세권' : '중앙광장·스카이라운지 인접',
        '대단지 핵심 커뮤니티 동선',
        '올림픽공원 도보 접근 우수',
      ],
    };
  }
  if (complexDigit === 4) {
    return {
      buildingNumber: num,
      complexNum: 4,
      complexLabel: '4단지 (남서측)',
      nearestStation: '둔촌동역 (5호선) · 둔촌오륜역 (9호선)',
      stationWalkNote: '도보 약 7~10분 더블역세권',
      elementarySchool: '둔촌초 배정권',
      highlights: [
        '5·9호선 더블역세권',
        '올림픽공원 조망·산책 인접',
        '강남·잠실 진입 동선 우수',
      ],
    };
  }
  return null;
}
