# 04. Apple HIG 시스템 팔레트, UI UX Pro Max 및 Impeccable 기반 50선 UX 명세서 (v5 최종 확정판)

**연관 마스터 문서**: [00_master_spec_and_implementation_plan_v5.md](./00_master_spec_and_implementation_plan_v5.md)  
**Impeccable Assessment A + Apple HIG 비평 24건(`F1`~`F24`) 전수 반영 완료**:
- Light / Dark 전 텍스트·버튼·배지·입력창 경계 **WCAG AA 실측 명도비(`4.5:1` / UI `3.0:1`) 100% 통과**
- `@media (prefers-reduced-motion: reduce)` 전역 `transform: none` 제거 및 컴포넌트 단위 `opacity` 크로스페이드 + `prefers-contrast: more` 추가
- `rem` 비례 스케일 + `env(safe-area-inset-top/bottom)` + `viewport-fit=cover`
- `375px` 모바일 가로 스크롤 `0건` 보장 레이아웃(축약 금액·셀 2줄 스택·카드 스택·금리 세그먼트)
- Cowan's Law(`<=4` 동시 선택지) 준수, 탭 3 대상 주택 선택기(`59㎡`/`84㎡`/`대입 매물`) 추가, First-Run Empty State 온보딩, 전체 `#01`~`#50` 자족형 요구사항 추적 표 완비

---

## 1. Apple HIG 공식 시맨틱 컬러 팔레트 및 타이포그래피 토큰 (`src/styles/apple-hig-tokens.css`)

모든 텍스트·버튼·배지 색상은 Light(`#FFFFFF`, `#F2F2F7`, `#E5E5EA`)와 Dark(`#000000`, `#1C1C1E`, `#2C2C2E`) 전 표면 위에서 WCAG AA(`>= 4.5:1`, 비텍스트 UI `>= 3.0:1`)를 실측 계산으로 보장하도록 역할을 분리했습니다.

```css
:root {
  color-scheme: light dark;

  /* Typography — Pretendard Variable + Apple SF System Fallback */
  --font-sans: "Pretendard Variable", Pretendard, -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", system-ui, sans-serif;

  /* Fixed rem Type Scale (Operate Mode + Apple Optical Tracking) */
  --text-kpi: 1.5rem;          /* 24px — 핵심 금액 지표 */
  --tracking-kpi: -0.02em;
  --leading-kpi: 1.22;

  --text-title: 1.0625rem;     /* 17px — Apple iOS Headline */
  --tracking-title: -0.015em;
  --leading-title: 1.32;

  --text-body: 0.9375rem;      /* 15px — 본문 */
  --tracking-body: -0.005em;
  --leading-body: 1.55;

  --text-subhead: 0.8125rem;   /* 13px — 보조 설명·표 셀 */
  --tracking-subhead: 0em;
  --leading-subhead: 1.42;

  --text-caption: 0.75rem;     /* 12px — 타임스탬프·배지 (양수 트래킹) */
  --tracking-caption: 0.01em;
  --leading-caption: 1.35;

  /* Apple HIG System Grouped Backgrounds (Light) */
  --apple-bg-grouped: #F2F2F7;
  --apple-bg-secondary: #FFFFFF;
  --apple-bg-tertiary: #E5E5EA;
  --apple-bg-elevated: #FFFFFF;
  --apple-bg-elevated-secondary: #F2F2F7;
  --apple-scrim: rgba(0, 0, 0, 0.32);
  --apple-chrome-translucent: rgba(249, 249, 249, 0.84);

  /* Apple HIG System Labels & Controls (WCAG AA 실측 통과) */
  --apple-label-primary: #000000;       /* 21.0:1 on #FFFFFF */
  --apple-label-secondary: #545458;     /* 6.00:1 ~ 7.54:1 전 표면 통과 */
  --apple-label-tertiary: #5E5E63;      /* 5.14:1 on #E5E5EA, 6.45:1 on #FFFFFF */
  --apple-separator: rgba(60, 60, 67, 0.22);
  --apple-border-control: #76767C;      /* 입력창·체크박스·미선택 칩 경계 (3.60:1~4.46:1 >= 3:1) */

  /* Apple HIG System Accent (역할 분리: 아이콘/링 vs 채움 버튼 vs 텍스트/링크) */
  --apple-blue: #007AFF;                /* 포커스 링·아이콘·선택 보더 전용 (>= 3:1) */
  --apple-blue-button: #0055D4;         /* 흰색(#FFFFFF) 채움 버튼 배경 (6.46:1) */
  --apple-blue-text: #0055D4;           /* 활성 탭 라벨·링크·파란 배지 텍스트 (>= 5.12:1) */
  --apple-blue-tint: rgba(0, 122, 255, 0.10);

  /* Apple HIG Semantic Status Colors (전 Light 표면 #FFFFFF/#F2F2F7/#E5E5EA 틴트 위 >= 4.77:1) */
  --apple-green-graphic: #248A3D;       /* 게이지·아이콘 그래픽 (4.40:1) */
  --apple-green-text: #15682B;          /* 5.08:1 ~ 6.25:1 */
  --apple-green-tint: rgba(52, 199, 89, 0.12);

  --apple-orange-graphic: #B85000;      /* 별점·주의 아이콘 그래픽 (5.02:1) */
  --apple-orange-text: #943F00;         /* 5.15:1 ~ 6.32:1 */
  --apple-orange-tint: rgba(255, 149, 0, 0.14);

  --apple-red-graphic: #D70015;
  --apple-red-text: #B3150E;            /* 4.77:1 ~ 5.90:1 */
  --apple-red-tint: rgba(255, 59, 48, 0.12);

  /* Dynamic Type 대응 rem Spatial Grid & Touch Target */
  --space-1: 0.25rem;
  --space-2: 0.5rem;
  --space-3: 0.75rem;
  --space-4: 1rem;
  --space-6: 1.5rem;
  --space-8: 2rem;
  --touch-min: 2.75rem;                 /* 44px @ 16px root, 200% 확대 시 비례 확장 */
  --radius-control: 0.625rem;
  --radius-card: 0.875rem;
  --radius-sheet: 1.25rem;
  --shadow-card: 0 1px 3px rgba(0, 0, 0, 0.05), 0 1px 2px rgba(0, 0, 0, 0.03);
}

@media (prefers-color-scheme: dark) {
  :root {
    --apple-bg-grouped: #000000;
    --apple-bg-secondary: #1C1C1E;
    --apple-bg-tertiary: #2C2C2E;
    --apple-bg-elevated: #1C1C1E;
    --apple-bg-elevated-secondary: #2C2C2E;
    --apple-scrim: rgba(0, 0, 0, 0.55);
    --apple-chrome-translucent: rgba(28, 28, 30, 0.84);

    --apple-label-primary: #FFFFFF;
    --apple-label-secondary: #EBEBF5B8;
    --apple-label-tertiary: #EBEBF58F;
    --apple-separator: rgba(84, 84, 88, 0.65);
    --apple-border-control: #8E8E93;    /* #2C2C2E 위 4.27:1 */

    --apple-blue: #0A84FF;
    --apple-blue-button: #0055D4;       /* 흰색(#FFFFFF) 채움 버튼 대비 6.46:1 유지 */
    --apple-blue-text: #64B5FF;         /* #1C1C1E/#2C2C2E 파란 틴트 위 6.26:1 / 5.18:1 */
    --apple-blue-tint: rgba(10, 132, 255, 0.18);

    --apple-green-graphic: #30D158;
    --apple-green-text: #30D158;        /* 4.87:1 ~ 5.94:1 */
    --apple-green-tint: rgba(48, 209, 88, 0.18);

    --apple-orange-graphic: #FF9F0A;
    --apple-orange-text: #FFB340;       /* 5.51:1 ~ 6.72:1 */
    --apple-orange-tint: rgba(255, 159, 10, 0.18);

    --apple-red-graphic: #FF453A;
    --apple-red-text: #FF8A84;          /* #2C2C2E 적색 틴트 위 5.03:1, #1C1C1E 위 6.06:1 */
    --apple-red-tint: rgba(255, 69, 58, 0.18);

    --shadow-card: 0 1px 4px rgba(0, 0, 0, 0.45);
  }
}

/* Browser Surface Craft (Impeccable Craft Floor 6종 완비) */
::selection { background: var(--apple-blue-tint); color: var(--apple-blue-text); }
:focus-visible { outline: 2px solid var(--apple-blue); outline-offset: 2px; }
input, textarea { caret-color: var(--apple-blue); }
a { text-underline-offset: 0.18em; text-decoration-thickness: 1px; color: var(--apple-blue-text); }
* { scrollbar-width: thin; scrollbar-color: var(--apple-border-control) transparent; }

body {
  font-family: var(--font-sans);
  font-size: var(--text-body);
  letter-spacing: var(--tracking-body);
  line-height: var(--leading-body);
  word-break: keep-all;
  background: var(--apple-bg-grouped);
  color: var(--apple-label-primary);
  margin: 0;
  -webkit-font-smoothing: antialiased;
}

/* Apple Translucent Floating Chrome + Safe Area (Top Nav & Bottom Tab Bar ONLY) */
.apple-header-bar {
  padding-top: env(safe-area-inset-top);
  background: var(--apple-chrome-translucent);
  backdrop-filter: blur(20px) saturate(180%);
  -webkit-backdrop-filter: blur(20px) saturate(180%);
  border-bottom: 1px solid var(--apple-separator);
}
.apple-tab-bar {
  padding-bottom: env(safe-area-inset-bottom);
  background: var(--apple-chrome-translucent);
  backdrop-filter: blur(20px) saturate(180%);
  -webkit-backdrop-filter: blur(20px) saturate(180%);
  border-top: 1px solid var(--apple-separator);
}

.apple-sheet-scroll { overscroll-behavior-y: contain; -webkit-overflow-scrolling: touch; }

/* Interactive 7 States */
.apple-pressable {
  min-height: var(--touch-min);
  cursor: pointer;
  transition: transform 100ms ease-out, background-color 150ms ease-out, opacity 150ms ease-out;
}
.apple-pressable:hover:not(:disabled) { filter: brightness(0.97); }
.apple-pressable:active:not(:disabled) { transform: scale(0.98); }
.apple-pressable:disabled { opacity: 0.45; cursor: not-allowed; }

.input-error { border: 1.5px solid var(--apple-red-text) !important; }
.skeleton {
  background: linear-gradient(90deg, var(--apple-bg-tertiary) 25%, var(--apple-bg-grouped) 50%, var(--apple-bg-tertiary) 75%);
  background-size: 200% 100%;
  animation: skeleton-shimmer 1.4s ease-in-out infinite;
  border-radius: var(--radius-control);
}
@keyframes skeleton-shimmer { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }

.numeric { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }

/* Accessibility Media Queries (컴포넌트 단위 안전한 reduced-motion + contrast) */
@media (prefers-reduced-transparency: reduce) {
  .apple-header-bar, .apple-tab-bar {
    background: var(--apple-bg-secondary);
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
  }
}
@media (prefers-reduced-motion: reduce) {
  .apple-pressable:active:not(:disabled) { transform: none; }
  .skeleton { animation: none; }
  .apple-sheet-motion { transition: opacity 160ms ease-out !important; }
}
@media (prefers-contrast: more) {
  .card, input, select, button { border: 1.5px solid var(--apple-border-control); }
}

@media print {
  .no-print { display: none !important; }
  body { background: #FFFFFF; color: #000000; }
  .card, tr { break-inside: avoid; box-shadow: none; }
  table { border-collapse: collapse; width: 100%; }
  th, td { border-left: none; border-right: none; border-bottom: 1px solid #C6C6C8; }
}
```

---

## 2. 핵심 설계 규칙, 375px 레이아웃 보정 및 오버레이 규격

1. **금지 패턴 (`Craft Floor` 엄수)**: 장식 이모지 0개(1.5px stroke SVG 아이콘만 사용), 제목 위 아이브로우(Kicker) 라벨 금지, 카드 한쪽 측면 컬러 줄(`border-left: 4px`) 금지, 중첩 카드 금지, 섹션 제목 번호(`01`, `①`) 및 배지 텍스트 내 대괄호(`[]`) 금지(탭 4의 7단계 순서 체크리스트 번호만 예외), 데이터 카드 배경 블러 금지, 표 세로선 금지.
2. **375px 모바일 가로 스크롤 `0건` 레이아웃 규격**:
   - **탭 1 `#48` 59㎡ 대 84㎡ 2열 비교표**: 금액은 `23.50억` / `−1.20억`으로 축약 표기(세부 만원 단위는 하단 세그먼트 명세에 표시)하고, 보조 정보(`고덕 대비 갭`, `25억 절벽`/`고위험` 배지)는 셀 내부 **2줄 스택(`flex-col items-end`)**으로 분리합니다. 7개 행은 `판정 요약(3)` / `대출·상환(2)` / `총소요·양도세유보(2)` 3개 소그룹으로 청킹합니다.
   - **탭 3 부부 3안(`#50`) 및 양도세 연도별 비교**: 가로 다열 표 대신 **모바일 1열 추천 카드 스택**(최적 추천안 상단 강조 + 차선안과의 한도 차이 병기)으로 구성합니다.
   - **탭 3 민감도 매트릭스(`#18`)**: 상단에 **금리 세그먼트(`-0.5%p` / `기준` / `+0.5%p`)**를 두어 한 번에 `매도가(3) × 매수가(3)` 3열 그리드만 표시합니다.
3. **기준가 폴백 우선순위 (탭 1 · 탭 2 · 탭 3 공통)**:
   - `고덕 74A 매도가`: `assetProfile.godeokBaselineSellManwon > 0` → `deltaBriefing.godeok74LatestDealManwon` → `deltaBriefing.godeok74LowestAskingManwon` → `0`(미설정 온보딩 표시).
   - `포레온 59㎡ / 84㎡ 매수가`: `deltaBriefing.foreon59LowestLiveInManwon` / `foreon84LowestLiveInManwon` → 활성 매물 중 최저가 → `0`(시세 대기 안내).
4. **First-Run Empty State (초기 `0원` / `0건` 보호)**:
   - `AssetProfile` 핵심값(고덕 기준가·소득)이 모두 `0`일 때 탭 1에 허위 `진입 불가`를 띄우지 않고 `"부부 자산과 소득 기준값을 입력하면 포레온 59㎡·84㎡ 진입 판정이 시작됩니다"` 온보딩 카드와 `[자금·세금 탭에서 입력]` 버튼을 표시합니다.
   - 매물이 `0건`일 때 탭 2에 수집 대기 사유(한글 안내)와 `[+ 매물 텍스트 등록]` 버튼을 표시합니다.
5. **오버레이 및 설정 시트 규격**:
   - 모든 시트(`SettingsSheet`, `PolicyRadarSheet`, `AddListingSheet`)는 네이티브 `<dialog>` 또는 `document.body` Portal(`z-index` 최상위) + Focus Trap + `Esc`·배경 스크림 탭 닫기 + 닫힘 시 트리거 버튼 포커스 복귀를 구현합니다.
   - 중앙 모달 대신 전체 높이 **`설정 시트(SettingsSheet)`**를 사용하며 Apple Grouped List 4섹션(`보안·오프라인 캐시`, `데이터 백업·복원 및 A4 인쇄`, `변경 감사 로그(기본 접힘)`, `계산 엔진 무결성 11/11 PASS(기본 접힘)`)으로 구성합니다.
6. **모바일 고액 입력 보조 & 한글 라벨 매핑**:
   - 모든 `만원` 입력창(`inputmode="numeric"`) 아래에 실시간 한글 금액(`예: 24억 5,000만 원`)을 표시하고, 주요 시뮬레이션 항목에 `-5,000만 / -1,000만 / +1,000만 / +5,000만` 빠른 조절 칩을 제공합니다.
   - 내부 enum 코드는 UI에 직노출하지 않고 한글 라벨로 변환합니다(`KEY_PENDING` → `실거래 API 키 등록 대기`, `AUTH_REQUIRED` → `집 PC 네이버 재로그인 필요`, `STALE` → `수집 지연 확인 필요`, `TENANT_BLOCKED` → `전세 승계 매물 · 실거주 불가`, `FSC/MOEF/MOLIT/SEOUL_GANGDONG` → `금융위 / 재정경제부 / 국토부 / 강동구청`).

---

## 3. 모바일 4-Tab 화면 구조 (Cowan's `<=4` 선택지 준수)

- **하단 고정 4탭 (`BottomTabBar.tsx`, 최소 높이 `2.75rem`, 아이콘+한글 라벨 병기)**: `현황`, `매물`, `자금·세금`, `실행`.
- **상단 헤더 (`HeaderBar.tsx`)**: 앱 제목, 로그인 배우자 라벨(`배우자 A`/`배우자 B`), 동기화 상태, 우측 `설정` 버튼(`A4 인쇄`는 설정 시트 내부로 이동해 모바일 헤더 단순화).
- **탭 1 `현황` (`Tab1Briefing.tsx`)**: ① 무인 수집 상태 한 줄 바(정상 시 1줄, `KEY_PENDING`/`AUTH_REQUIRED`/`STALE`/`ERROR` 시 복구 안내 확장) ② 지난 확인 이후 변동 브리핑 섹션(`#47`) ③ 포레온 59㎡ 대 84㎡ 7행 3소그룹 2열 동시 비교판(`#48`) ④ `59㎡` / `84㎡` 세그먼트 전환 자금 조달·소요 세부 명세(`#46`).
- **탭 2 `매물` (`Tab2Listings.tsx`)**: ① 상단 3대 시세 요약 ② 단지 세그먼트 **4개**(`전체` / `고덕 74A` / `포레온 59` / `포레온 84`) + 우측 `"조건 필터 (1)"` 팝오버 버튼(보조 조건 3개 수납해 동시 노출 `<=4` 준수) ③ 매물 리스트(호가 증감 부호+텍스트 배지, 4포인트 이상 조건부 SVG 추이선 + `sr-only` 텍스트 요약, 메모·별점, `"시뮬레이터에 대입"`) ④ `"+ 매물 텍스트 등록"` 시트(정규식 추출 후 **수정 가능한 확인 폼**으로 검증 후 등록) ⑤ 하단 접이식 `"비교군 벤치마크 참고 기록(#8)"`.
- **탭 3 `자금·세금` (`Tab3Simulator.tsx`)**: ① 최상단 **대상 주택 선택 세그먼트(`포레온 59㎡ 최저가` / `포레온 84㎡ 최저가` / `탭 2 대입 매물`)** + 대입 중 매물 해제 배너 + 우측 `"규제 기준 KR-2026-12-V5"` 버튼 ② 부부 차주별 3안 대출 최적화 카드 스택(`#50`) ③ Apple Grouped List 3개 아코디언(내부 각 `<=4`개 필드 소제목 청킹) ④ 세금 상세 분석 4종(취득세·연도별 양도세·2027 종부세·해외주식) + 법조항·출처 등급·중간 수식 아코디언 ⑤ 하단 접이식 민감도 매트릭스(`#18`) ⑥ 수정 상태(`isDirty`) 시 하단 탭바 바로 위에 고정 노출되는 **`[변경 취소(공유값 복원)]` + `[공유 기준값 저장]`** 바(`409 REVISION_CONFLICT` 시 최신값 대 내 값 선택 시트 표시).
- **탭 4 `실행` (`Tab4Execution.tsx`)**: ① 4대 법정·금융 기한 가이드/D-Day 역산 및 잔금일 충돌 경고(`#19`, `#20`) ② 3구간 청킹된 7단계 부부 체크리스트(`사전준비 2` / `허가·계약 3` / `잔금·입주 2`, `#21`) ③ 하단 접이식 계약 실행 보드 4종(`#22` 해외주식·세금유보 트래커, `#23` 강동구청 허가 서류 보드, `#24` 이사·보관이사·인테리어 정산표 및 공유 기준값 즉시 반영, `#25` 은행 지점별 상담 로그).

---

## 4. 전체 50선 요구사항 자족형 추적 매트릭스 (`#01` ~ `#50`)

Google AI Studio Build는 아래 50개 항목을 단 한 건의 누락이나 미구현 스텁 없이 모두 구현합니다.

| ID | 기능명 | 담당 컴포넌트 / 파일 | 완료 판정 기준 |
| --- | --- | --- | --- |
| `#01` | Google GIS Bearer 인증 게이트 및 비로그인 DOM 비마운트 | `App.tsx`, `apiClient.ts` | 비로그인 시 자산·매물 DOM 0개 마운트 |
| `#02` | 프로덕션 미리보기 컴파일 차단 및 환경변수 오류 안내 | `App.tsx` | `PROD` 빌드에서 샌드박스 코드 0건, 환경변수 누락 시 오류 화면 |
| `#03` | 상단 반투명 헤더(배우자 라벨·동기화 시각·설정 버튼) | `HeaderBar.tsx` | `env(safe-area-inset-top)` 및 반투명 크롬 적용 |
| `#04` | 하단 고정 4-Tab 반투명 내비게이션 바 | `BottomTabBar.tsx` | 4탭 아이콘+한글 라벨, `>= 2.75rem`, `safe-area-inset-bottom` |
| `#05` | 4대 무인 수집 파이프라인 헬스 배지 및 복구 안내 | `Tab1Briefing.tsx` | 정상 1줄, 이상(`KEY_PENDING`/`AUTH_REQUIRED`/`STALE`/`ERROR`) 시 한글 안내 확장 |
| `#06` | 실거래·네이버 호가·수동 임장 출처 배지 및 관측 시각 | `Tab2Listings.tsx` | 매물 카드마다 출처 한글 배지 및 KST 시각 표기 |
| `#07` | 토지거래허가 실거주 불가(`TENANT_BLOCKED`) 필터 및 경고 | `Tab2Listings.tsx` | 기본 `실거주 가능만` ON, 전세승계 매물 진입 불가 경고 |
| `#08` | 송파·잠실 비교군 벤치마크 3단지 참고 시세 기록 | `Tab2Listings.tsx` | 헬리오시티·잠실 르엘·잠실래미안아이파크 59㎡ 저장(`PUT /api/app/state`) |
| `#09` | 매물 텍스트 붙여넣기 정규식 추출 및 확인 폼 등록 | `Tab2Listings.tsx`, `regexListingParser.ts` | 추출된 6개 필드를 수정 가능한 확인 폼 검증 후 `POST /api/app/listings` |
| `#10` | 매물별 호가 변동 이력 표 및 4포인트 이상 조건부 SVG 추이선 | `Tab2Listings.tsx` | `>=4`점 SVG + `sr-only` 요약, `<4`점 이력 표만 표시 |
| `#11` | 매물별 별점(1~5)·임장 메모 저장 및 시뮬레이터 원클릭 대입 | `Tab2Listings.tsx` | `PATCH /api/app/listings/:id` 저장 및 탭 3 자동 전환·대입 배너 |
| `#12` | 주택 취득세 정밀 계산기(6~9억 점증 및 85㎡ 농특세 분기) | `Tab3Simulator.tsx` | `calcAcquisitionTax` 연동 및 법조항 아코디언 |
| `#13` | 1주택 부부 공동명의 양도세 연도별(2027/2028/2029) 비교 | `Tab3Simulator.tsx` | `calcOneHouseJointCgt` 3개 연도 카드 스택 비교 |
| `#14` | 2027 개편 종부세(공정비율 70%, 실거주 14억·비거주 9억 대 각 9억) | `Tab3Simulator.tsx` | `calcComprehensiveHoldingTax2027` 최적 방식 자동 판정 |
| `#15` | 스트레스 DSR 3단계 및 최대 주담대 원금 역산 | `Tab3Simulator.tsx` | `calcStressDsr` + `calcMaxMortgageByDsr` 연동 |
| `#16` | 심사 시가 15·25억 대출 절벽 및 고위험 주담대(4억·DSR 35%) 경고 | `Tab1Briefing.tsx`, `Tab3Simulator.tsx` | 경계 초과 시 경고 배지 및 사유 표시 |
| `#17` | 독립 오라클 대조 Golden Test Vectors 11종 자가 검증 패널 | `SettingsSheet.tsx`, `goldenTests.ts` | 11종 전원 `PASS` (비로그인 화면 하단 접이식 검증도 지원) |
| `#18` | 금리 세그먼트 기반 매도가×매수가 민감도 매트릭스 | `Tab3Simulator.tsx` | 상단 금리 3단 세그먼트 + 3×3 매도가·매수가 교차 그리드 |
| `#19` | 토지거래허가·주담대·일시적 2주택 4대 법정 기한 가이드 | `Tab4Execution.tsx` | 날짜 미정 시 오류 없이 4대 법정 원칙 기준표 표시 |
| `#20` | 매도·매수 허가/잔금일 D-Day 역산 및 잔금일 선후 충돌 경고 | `Tab4Execution.tsx` | 고덕 잔금일 지연·당일 중복 시 자금 공백 경고 |
| `#21` | 3구간 청킹 7단계 부부 실행 체크리스트(14개 항목) | `Tab4Execution.tsx` | 담당자(`배우자 A`/`배우자 B`/`공동`)·완료율·메모 `PUT /api/app/checklist/:id` |
| `#22` | 해외주식 분할 매도·환전·익년 5월 양도세 유보 계좌 트래커 | `Tab4Execution.tsx` | 계좌 분리 확인 및 분할 매도 체크 저장 |
| `#23` | 강동구청 토지거래허가 필수 서류 구비 보드(준비율 게이지) | `Tab4Execution.tsx` | 6종 기본 서류 구비 체크 및 `%` 진행률 |
| `#24` | 이사·보관이사·임시숙소·인테리어 세부 견적 정산표 및 반영 | `Tab4Execution.tsx` | 합계 산출 후 공유 기준값 즉시 반영 및 토스트 안내 |
| `#25` | 시중은행 지점별 사전상담 질의응답 기록장 | `Tab4Execution.tsx` | 은행별 제시 금리·소득합산 조건·중도상환수수료 추가·삭제 |
| `#26` | 해외주식 12월·1월 해넘김 분할매도 및 부부 계좌 절세 비교 | `Tab3Simulator.tsx` | `calcOverseasStockCgt` 절세액 및 세후 순매도액 표시 |
| `#27` | 차주별 신용대출 1억 원 초과 주택구입 제한 경고 | `Tab3Simulator.tsx` | `creditOver100mWarning` 경고 표시 |
| `#28` | 마이너스통장(5년 환산 DSR) 대 5년 원리금균등 상환 비교 | `Tab3Simulator.tsx` | `INTEREST_ONLY` vs `AMORTIZED_5Y` 전환 비교 |
| `#29` | 로컬 가상 실험 샌드박스 분리 및 하단 고정 저장/취소 바(`409` 복구) | `Tab3Simulator.tsx` | `isDirty` 시 `[변경 취소]`/`[공유 기준값 저장]`, `409` 충돌 선택 시트 |
| `#30` | 세금·규제 산식별 근거 법조항·출처 등급·중간 수식 아코디언 | `Tab3Simulator.tsx` | 대괄호 없는 알약형 등급 배지 + 단계별 수식 펼침 |
| `#31` | 정책·세법 레이더 기관별 타임라인 및 3줄 요약 시트 | `PolicyRadarSheet.tsx` | 한글 기관명·영향도 필터·3줄 요약·원문 링크 |
| `#32` | 부부 의사결정 회의용 A4 인쇄 전용 스타일시트 | `SettingsSheet.tsx`, `apple-hig-tokens.css` | 설정 시트 내 A4 인쇄 버튼, `break-inside: avoid` |
| `#33` | 정책 알림 읽음 확인(`acknowledgedHashes`) 계정별 동기화 | `PolicyRadarSheet.tsx` | `POST /api/app/policy-alerts/:id/ack` 및 일괄 읽음 |
| `#34` | `suggestedRulePatch` 변경 전후 비교 확인 및 1-Click 버전 승인 | `PolicyRadarSheet.tsx` | 확인 시트 거친 뒤 `POST /api/app/rule-config/apply` |
| `#35` | `RuleConfig` 적용 이력(`ruleHistory`) 조회 및 직전 버전 복원 | `PolicyRadarSheet.tsx` | 과거 버전 목록 조회 및 복원 확인 |
| `#36` | 모바일 수치 입력 최적화(실시간 한글 금액 환산·빠른 증감 칩) | 전 탭 공통 | `inputmode="numeric"|"decimal"`, 한글 환산, `±1,000만`/`±5,000만` 칩 |
| `#37` | PIN 기반 `PBKDF2 + AES-GCM-256` Opt-in 오프라인 캐시 & PWA | `SettingsSheet.tsx`, `secureOfflineCache.ts` | 기본 OFF, 오프라인 PIN 잠금 해제, `403`/로그아웃/3회 실패 시 즉시 파기 |
| `#38` | D1 전체 데이터 JSON 백업 다운로드 및 확인 후 원자적 복원 | `SettingsSheet.tsx` | `GET /api/app/backup`, 확인 시트 후 `POST /api/app/restore` |
| `#39` | 최근 50건 변경 감사 로그(기본 접힘) | `SettingsSheet.tsx` | 민감 금액 제외한 주요 이벤트·상태 전이 열람 |
| `#40` | Apple HIG Light / Dark 시스템 시맨틱 컬러 자동 전환 | `apple-hig-tokens.css` | 전 표면 WCAG AA 실측 명도비 통과 |
| `#41` | `prefers-reduced-motion`·`prefers-reduced-transparency`·`prefers-contrast` | `apple-hig-tokens.css` | 안전한 컴포넌트 단위 크로스페이드 및 고대비 보더 |
| `#42` | 375px 모바일 뷰포트 가로 스크롤 0건 보장 레이아웃 | 전 탭 공통 | 축약 표기·2줄 스택·카드 스택으로 오버플로 0건 |
| `#43` | 7대 인터랙티브 상태(스켈레톤 로딩·복구형 오류·빈 상태 온보딩) | 전 탭 공통 | 회전 스피너 금지, `0원`/`0건` 온보딩 카드, 인라인 재시도 |
| `#44` | 색상 단독 의미 전달 배제 및 스크린 리더 시맨틱 마크업 | 전 탭 공통 | 부호·한글 상태어 병기, `<th scope>`, `aria-live="polite"` |
| `#45` | `<dialog>`/Portal 오버레이, Focus Trap, `Esc` 닫기, 배경 스크롤 잠금 | `PolicyRadarSheet.tsx`, `SettingsSheet.tsx` | `overscroll-behavior-y: contain` 및 트리거 포커스 복귀 |
| `#46` | 포레온 59㎡ / 84㎡ 세그먼트 전환 자금 조달·소요 세부 명세 | `Tab1Briefing.tsx` | 세그먼트 전환으로 만원 단위 상세 명세 확인 |
| `#47` | 지난 확인 이후 실시간 변동 브리핑 요약 및 확인 완료 마커 | `Tab1Briefing.tsx` | `deltaBriefing` 최대 3줄 요약 및 `POST /api/app/check-briefing` |
| `#48` | 올림픽파크포레온 59㎡ 대 84㎡ 7행 3소그룹 2열 동시 비교판 | `Tab1Briefing.tsx` | 375px 무스크롤 2열 비교(진입판정·호가·소요·과부족·대출·월상환·양도세유보) |
| `#49` | 현실 부대비용(취득세·양쪽복비·등기·이사·인테리어) 및 양도세 유보금 정산 | `Tab1Briefing.tsx`, `Tab3Simulator.tsx` | `evaluateUpgradeAffordability` 부대비용·세금유보 통합 산출 |
| `#50` | 부부 차주별 3안(배우자 A 단독·배우자 B 단독·부부 합산) 대출 최적화 추천 | `Tab3Simulator.tsx` | `compareCoupleLoanStrategies` 추천안 강조 및 한도 차이 표기 |
