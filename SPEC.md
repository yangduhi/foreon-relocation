# FOREON Relocation — 아키텍처 및 재구현 계약 명세서 (`SPEC.md`)

> 고덕센트럴아이파크(74A) 매도 후 올림픽파크포레온(59㎡·84㎡) 실거주 갈아타기를 위한 부부 전용 모바일 PWA 상황판.  
> 이 문서는 외부 네트워크·DB·시계 없이 기존 테스트 스위트(`npm test`)를 100% 통과하도록 제로베이스에서 재구현할 수 있는 단일 기준 계약서입니다.

---

## 1. 아키텍처 및 의존성 경계

- **단방향 레이어 구조 (순환 의존성 0건)**
  1. `src/types/domain.ts`: 순수 도메인 타입 정의 (외부 임포트 없음)
  2. `src/ports/index.ts`: 외부 연동 추상화 포트 (`ClockPort`, `StoragePort`, `HttpPort`, `CryptoPort`, `ApiPort`, `SerializedTaskRunner`)
  3. `src/domain/schema.ts`: 단일 선언형 면적 기준(`AREA_BANDS`) 및 신뢰 경계 런타임 검증기
  4. `src/engine/taxAndLoanEngine.ts`: 세금·부대비용·스트레스 DSR·차주별 대출·통합 진입 판정 순수 함수 엔진
  5. `src/utils/*`: 기준가 폴백(`baselinePrices.ts`), 4대 기한 D-Day·충돌 검사(`timeline.ts`), 포맷·URL 정규화(`format.ts`), 인앱 브라우저 전환(`inAppBrowser.ts`)
  6. `src/services/*`: 포트 구현체 (`createWorkerApiClient`, `createInMemoryApiClient`, `createAuthSessionStore`, `createOfflineCacheStore`, `parseListingText`)
  7. `src/hooks/useDashboardController.ts` → `src/App.tsx` → `src/components/*`: 상태 오케스트레이션 및 Apple HIG 모바일 4탭 UI
- **백엔드 D1 스키마 및 접근 경계 문서**: 별도 Worker 폴더 `E:\upgrade_apt\house-move-worker\docs\db\{SCHEMA,DATA-AND-ACCESS}.md` 참조 (`house-move-db`).

---

## 2. 단일 선언형 도메인 규칙 (`src/domain/schema.ts`)

### 2.1 전용면적 분류 기준 (넓은 기준 단일 통일)
| 밴드 | 범위 (㎡) | 적용 대상 |
|---|---|---|
| `A59` | `57 <= areaM2 <= 62` | 올림픽파크포레온 59㎡, 고덕자이 59㎡ |
| `A74` | `72 <= areaM2 <= 77` | 고덕센트럴아이파크 74A/74B, 고덕자이 74㎡(참고) |
| `A84` | `82 <= areaM2 <= 87` | 올림픽파크포레온 84㎡, 고덕자이 84㎡ |

- 고덕자이(`GODEOK_XI_REFERENCE`)는 참고 단지로 분리 집계하며, 고덕센트럴아이파크 74 매도 기준가 및 세금·대출 계산에 섞지 않는다.
- 브리핑 요약(`recomputeBriefingFromListings`), 매물 탭 필터(`Tab2Listings`), 기준가 폴백(`resolveBaselinePrices`)은 모두 `AREA_BANDS`를 단일 참조한다.

### 2.2 신뢰 경계 검증
- HTTP 응답(`fetchBootstrap`) 및 오프라인 복호화 결과는 `validateBootstrapResponse`로 검증한다.
- 백업 복원(`postRestoreDump`)은 `validateFullDatabaseDump`로 검증한다.
- 매물 붙여넣기 텍스트(`parseListingText`) 및 외부 링크(`sanitizeExternalUrl`)는 임의의 악성·비정상 입력에도 예외를 던지지 않으며, `http://`/`https://` 이외 스킴은 차단한다.

---

## 3. 세금·대출 계산 엔진 계약 (`src/engine/taxAndLoanEngine.ts`)

- **지분 정규화 (`normalizeRatios`)**: 음수·`NaN`·`Infinity`·`[0, 0]` 입력 시에도 항상 유한한 비음수 `[r0, r1]` (`r0 + r1 = 1`) 반환.
- **취득세 (`calcAcquisitionTax`)**: 6억 이하 1.1%, 6~9억 점증, 9억 초과 3.3% (전용 85㎡ 초과 시 농특세 0.2% 가산 → 3.5%).
- **1세대 1주택 공동명의 양도세 (`calcOneHouseJointCgt`)**: 12억 초과 안분, 2027/2028/2029 장기보유·장기거주 공제 개편 분기, `enableLongResideBasicDeductionSpecial`은 기본 `false`.
- **2027 종부세 (`calcComprehensiveHoldingTax2027`)**: 공동명의 인별 9억 공제 vs 1주택 특례(실거주 14억 / 비거주 보수적 9억) 중 유리한 방식 자동 선택.
- **주담대 한도 (`calcMortgageLimitByAssessedPrice`)**: 심사 시가 15억 이하 6억 / 15~25억 4억 / 25억 초과 2억(절벽).
- **스트레스 DSR 3단계 (`calcStressDsr`, `calcMaxMortgageByDsr`)**: 수도권 하한 `3.0%p` × (주기형 `0.4` / 혼합형 `0.8` / 변동형 `1.0`), 고위험 주담대 판정(`주담대 > 4억 && DSR > 35%`).
- **차주별 3안 비교 (`compareCoupleLoanStrategies`)**: `HUSBAND_SOLO`, `WIFE_SOLO`, `COUPLE_COMBINED` 비교. `COUPLE_COMBINED`에서도 각자 신용대출은 본인 소득 DSR 40% 이내로 1차 클램핑(소득 0원 배우자는 신용대출 0원).
- **통합 진입 판정 (`evaluateUpgradeAffordability`)**: `targetBuyPriceManwon <= 0`이면 `CONDITIONAL`, `targetOccupancyStatus === 'TENANT_BLOCKED'`이면 무조건 `FAIL`.
- **골든 벡터 (`src/engine/goldenTests.ts`)**: `T-01` ~ `T-11` 11종 전원 일치 필수.

---

## 4. 인증·자동 로그인·오프라인 보안 및 동시성 계약

1. **자동 로그인 정책 (`src/services/authSession.ts`)**:
   - 최초 1회 수동 Google 로그인 성공 시 `localStorage`(`foreon_remembered_session_v1`)에 ID 토큰과 만료 시각을 저장해 재방문 시 자동 로그인한다.
   - 만료 30초 전(`EXP_SAFETY_MARGIN_MS = 30_000`)부터는 만료로 간주해 토큰을 정리한다.
   - 설정 화면의 명시적 로그아웃(`clearRememberedSession(true)`) 또는 서버 `403 FORBIDDEN_ACCOUNT` 응답 시에만 자동 로그인을 비활성화하고 로컬 데이터를 전량 파기한다.
2. **HTTP 오류 분리 (`useDashboardController.ts`)**:
   - `401 UNAUTHORIZED`: 메모리 드래프트·오프라인 캐시를 보존한 채 `ReauthSheet`로 재인증 후 대기 중이던 요청을 재시도한다.
   - `403 FORBIDDEN_ACCOUNT`: 모든 로컬 세션·암호화 캐시·메모리 상태를 즉시 영구 파기한다.
   - `409 REVISION_CONFLICT`: 낙관적 락 충돌 해결 UI(`latestAppState` 불러오기 vs 강제 덮어쓰기)를 표시한다.
3. **오프라인 암호화 캐시 (`src/services/secureOfflineCache.ts`)**:
   - 사용자 지정 4~6자리 PIN 기반 `PBKDF2-HMAC-SHA256`(100,000회) + `AES-GCM-256` 비추출 키를 인스턴스 스코프에만 보관(모듈 전역 가변 상태 0건).
   - PIN 3회 연속 실패 시 암호화 캐시를 영구 파기한다.
4. **동시성 직렬화 (`createSerializedTaskRunner`)**:
   - 모든 상태 변경 액션은 FIFO 직렬화 큐를 통과해 동시 요청 경합을 0건으로 유지하며, 개별 작업 실패가 후속 작업을 막지 않는다.

---

## 5. 결정론적 검증 방법

```bash
npm test      # 네트워크·디스크·시계 없이 1초 이내 전체 단위/속성/퍼징/장애주입/동시성 테스트 실행
npm run lint  # TypeScript 정적 타입 검사
npm run build # 프로덕션 Vite + PWA 번들 빌드
```

---

## 6. UI/UX 12대 테마 준수 기준

1. **인지·흐름**: 모바일 터치 영역 최소 `44×44px`(`--touch-min`), `Tab4Execution` 진행률 바(`completed/total %`), `Tab3Simulator` 기본값/접기 단계 분리, `NumericManwonInput` 포스텔의 법칙 관대 파싱.
2. **인터랙션·피드백**: `.apple-pressable` 90ms 눌림 피드백, `ease-out` 등장 / `ease-in` 퇴장(200~240ms), 체크리스트·매물 수정 낙관적 UI(실패 시 롤백), `onBlur` 인라인 검증.
3. **레이아웃·시각 위계**: Apple HIG 시맨틱 토큰(`src/styles/apple-hig-tokens.css`), 4px/8px 배수 간격, `word-break: keep-all`, `tabular-nums` 우측 수치 정렬.
4. **예외·경계 상태**: 실거래·매물 0건 빈 상태 안내 및 행동 유도 버튼(CTA), 401/403/409 분리 복구 UI.
5. **UX 라이팅·접근성**: 행동 중심 CTA(`브리핑 확인 완료`, `필터 초기화` 등), 클릭 `div` 0건, `focus-visible` 포커스 링 및 `prefers-reduced-motion` 준수.
6. **신뢰·성능**: 파괴적 액션 2단계 확인(삭제/로그아웃/복원), 매물 목록 페이지네이션(`visibleCount`) 및 스켈레톤 높이 고정(CLS 방지).
