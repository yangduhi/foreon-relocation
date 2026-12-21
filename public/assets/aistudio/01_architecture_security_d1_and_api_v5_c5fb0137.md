# 01. 보안 강화 아키텍처, Cloudflare D1 스키마 및 REST API 계약서 (v5 최종 확정판)

**연관 마스터 문서**: [00_master_spec_and_implementation_plan_v5.md](./00_master_spec_and_implementation_plan_v5.md)  
**EGM Stage 7/9 및 Impeccable 검수 반영 완료**:
- `401`(60분 토큰 만료: 메모리 편집값·캐시 보존 후 재인증) 대 `403`(비인가 계정: 즉시 전체 파기) 분리
- 오프라인 캐시: 사용자 지정 로컬 PIN 기반 `PBKDF2-HMAC-SHA256` + `AES-GCM-256` 비추출 키 및 `OFFLINE_UNLOCKED` 상태
- `OPTIONS` 프리플라이트 단락 처리 + 전 오류 응답 `withCors()` 래퍼 + 후행 슬래시 정규화
- `SHA-256` 32바이트 고정 해싱 후 `crypto.subtle.timingSafeEqual` 비교 (길이 불일치 `TypeError` 방지)
- Cloudflare D1 문당 바인딩 파라미터 100개 상한 준수(단일 행 Prepared Statement 50문 청크 `db.batch()`)
- 노드별 수집 키 2종 분리(`VM_INGEST_KEY` 대 `PC_INGEST_KEY`) + 백업 전용 `BACKUP_READ_KEY`(`GET /api/backup/snapshot`) + Cloudflare 무료 한도 및 Cron 4/5(새 Cron Trigger 금지) 명시
- `0001_init.sql` 전체 초기 시드(`app_state`, `rule_configs`, `checklist_items` 14건, `sync_status` 4건) 및 `policy_staging` 테이블 추가
- `domain.ts` 전체 타입 완비(서브 보드 5종, `AppStatePayload`, `FullDatabaseDump`, `ApiErrorResponse`, `DeltaBriefingSummary` 계산 규격)

---

## 1. 보안 경계, 인증, CORS 및 오프라인 캐시 계약

### 1-1. 프로덕션 인증 우회 원천 차단 및 비로그인 자가진단 분리
- 개발 샌드박스(`0원` 가상 목업)는 아래 조건에서만 컴파일·활성화되며, 프로덕션 빌드(`import.meta.env.PROD === true`)에서는 Vite 정적 제거로 코드에서 완전히 사라집니다.
  ```typescript
  export const IS_DEV_SANDBOX_ALLOWED =
    import.meta.env.DEV === true && import.meta.env.VITE_ENABLE_DEV_SANDBOX === 'true';
  ```
- `import.meta.env.PROD === true`일 때 `VITE_WORKER_BASE_URL` 또는 `VITE_GOOGLE_CLIENT_ID`가 비어 있으면 자산·매물 UI를 절대 마운트하지 않고 정적 환경설정 오류 화면만 표시합니다.
- 비로그인 화면에는 Google 로그인 버튼과(오프라인 암호화 캐시가 존재하는 기기에 한해) PIN 잠금 해제 버튼, 그리고 개인 자산 수치를 전혀 다루지 않는 접이식 **순수 법령 자가진단(`runGoldenTests()`)**만 허용하며 어떠한 자산·매물 DOM도 마운트하지 않습니다.

### 1-2. Google JWKS 검증 및 `ALLOWED_EMAILS` 단일 출처 (`src/auth.ts`)
- 소스·SQL·문서 어디에도 허용 이메일 문자열을 하드코딩하지 않습니다.
- `env.ALLOWED_EMAILS`가 비어 있으면 `503 Service Unavailable` (`{ error: 'INTERNAL_ERROR', message: 'ALLOWED_EMAILS not configured' }`)을 반환합니다(미처리 예외 500 방지).
- `Authorization: Bearer <id_token>` 검증 규격(외부 JWT 라이브러리 무의존 Web Crypto):
  1. JWT 헤더를 Base64URL → `Uint8Array` → `TextDecoder('utf-8')`로 디코딩하여 **`alg === 'RS256'`** 및 `kid` 존재를 확인합니다(`alg` 불일치 시 즉시 `401`).
  2. Google JWKS(`https://www.googleapis.com/oauth2/v3/certs`)는 Worker **Isolate 모듈 메모리**에 `Cache-Control: max-age` TTL 기준으로 캐싱합니다(`*.workers.dev`에서는 `caches.default`가 No-op이므로 모듈 메모리 사용, 네트워크 장애 시 Stale-If-Error 1시간 폴백). 캐시에 없는 신규 `kid` 수신 시 60초당 최대 1회만 강제 재조회합니다.
  3. RS256 서명 검증 후 페이로드를 `TextDecoder('utf-8')`로 파싱해 `iss` (`https://accounts.google.com` 또는 `accounts.google.com`), `aud === env.GOOGLE_CLIENT_ID`, `exp`/`nbf`/`iat`(±30초 시계 스큐 허용), `email_verified === true`를 검증합니다.
  4. `allowedList = env.ALLOWED_EMAILS.split(',').map(e => e.trim().toLowerCase()).filter(Boolean)`에서 검증된 `email`의 인덱스(`idx`)를 찾습니다. `idx === -1`이면 `403` (`{ error: 'FORBIDDEN_ACCOUNT' }`)을 반환합니다.
  5. DB 개인 식별자 비노출을 위해 `userHash = hex(SHA-256(email))`, `spouseCode = idx === 0 ? 'SPOUSE_A' : 'SPOUSE_B'`, `displayLabel = idx === 0 ? '배우자 A' : '배우자 B'`로 매핑합니다.

### 1-3. `401` 대 `403` 분리 및 PIN 기반 오프라인 암호화 캐시 (`src/services/secureOfflineCache.ts`)
- **기본값 비활성 (`offlineCacheEnabled = false`)**: 기본적으로 모든 민감 상태는 브라우저 JS 메모리(React State)에만 유지하며 `localStorage`·`IndexedDB`에 평문 기록하지 않습니다.
- **Opt-in 암호화 캐시 규격**:
  - 사용자가 설정 시트에서 `"내 전용 스마트폰 오프라인 캐시 사용"`을 켜면 4~6자리 로컬 PIN을 입력받습니다(PIN 평문은 저장 금지, 메모리에 비추출 `CryptoKey`만 유지).
  - 키 파생: `crypto.subtle.deriveKey` — `PBKDF2` (`SHA-256`, `100,000`회, 입력 = `UTF8(pin + ":" + window.location.origin)`, `16바이트` 랜덤 솔트) → `AES-GCM` (`256-bit`, `extractable: false`).
  - 저장 포맷(`localStorage['house_move_enc_cache_v5']`): `{ v: 5, saltB64, ivB64, ciphertextB64, savedAtKst }` (매 저장마다 새 `12바이트` 랜덤 IV).
  - 무통신(Offline) 콜드 스타트 시 암호화 캐시가 존재하면 `"오프라인 암호화 캐시 잠금 해제"` PIN 입력 화면을 표시하고, 복호화 성공 시 읽기 전용 `OFFLINE_UNLOCKED` 상태로 대시보드를 마운트합니다.
- **오류별 처리 분리**:
  - **`401 UNAUTHORIZED` (60분 토큰 만료)**: 현재 메모리 편집값과 암호화 캐시를 **절대 삭제하지 않고** 재인증 시트를 띄워 새 Google ID Token 발급 후 직전 요청을 자동 재시도합니다.
  - **`403 FORBIDDEN_ACCOUNT`, 명시적 로그아웃, 오프라인 캐시 해제, PIN 3회 연속 실패**: 즉시 `wipeAllLocalData()`를 호출해 암호화 캐시·메모리 상태·세션 키를 영구 파기합니다.

### 1-4. Exact-Origin CORS 및 상수 시간 키 비교 (`src/cors.ts`, `src/auth.ts`)
- `/api/app/*` 최상단에서 `request.method === 'OPTIONS'`를 **JWT 검증 이전에** 단락 처리합니다(허용 Origin `204`, 비허용 Origin `403`).
- 정상·오류(`401`, `403`, `409`, `500`)를 포함한 `/api/app/*`의 **모든 응답**에 단일 `withCors()` 래퍼로 CORS 헤더를 부착합니다.
- `ALLOWED_ORIGINS` 파싱 시 각 항목의 후행 슬래시(`.replace(/\/+$/, '')`)를 제거해 정확 일치 비교합니다.
- `/api/ingest/*`와 `/api/backup/snapshot`은 브라우저 CORS 헤더를 부여하지 않으며, 상수 시간 비교 시 길이 불일치 `TypeError`를 막기 위해 아래 함수를 사용합니다.
  ```typescript
  export async function timingSafeKeyEquals(provided: string | null, expected: string | undefined): Promise<boolean> {
    if (!provided || !expected || expected.length < 32) return false;
    const enc = new TextEncoder();
    const [hA, hB] = await Promise.all([
      crypto.subtle.digest('SHA-256', enc.encode(provided)),
      crypto.subtle.digest('SHA-256', enc.encode(expected)),
    ]);
    return crypto.subtle.timingSafeEqual(hA, hB);
  }
  ```

### 1-5. 집 PC `wrangler` 단일 배포 경로, Cloudflare 무료 한도 실측 및 Worker `Env` 인터페이스
- **Cloudflare 무료 한도 실측 근거**: **2026-12-20 실측: Workers 15개, D1 7개, Cron 트리거 4/5 사용 중. 신규 Worker 1개 + D1 1개 추가는 무료 한도 내. 새 Cron 트리거 추가 금지(수집·전송 주기는 Muse 정기 작업이 담당).** (공식 무료 한도: Workers Free 일 100,000 요청·CPU 10ms/요청·Cron 최대 5개, D1 Free 5GB·일 500만 읽기·10만 쓰기·문당 바인딩 변수 100개; `https://developers.cloudflare.com/workers/platform/limits/`, `https://developers.cloudflare.com/d1/platform/limits/`).

```typescript
export interface Env {
  DB: D1Database;               // wrangler.jsonc d1_databases[0].binding = "DB" (triggers.crons 금지)
  ALLOWED_EMAILS: string;       // Worker Secret
  GOOGLE_CLIENT_ID: string;     // Worker Secret
  ALLOWED_ORIGINS: string;      // Worker Secret (Phase 1 초기 "", Phase 2 배포 URL 등록)
  VM_INGEST_KEY: string;        // Worker Secret (MUSE VM 전용 수집 키)
  PC_INGEST_KEY: string;        // Worker Secret (집 Windows PC 전용 수집 키)
  BACKUP_READ_KEY: string;      // Worker Secret (GET /api/backup/snapshot 백업 조회 전용)
}
```
```powershell
Set-Location "E:\upgrade_apt\house-move-worker"
npx wrangler whoami
npx wrangler d1 create house-move-db
npx wrangler d1 migrations apply house-move-db --remote
npx wrangler secret put ALLOWED_EMAILS
npx wrangler secret put GOOGLE_CLIENT_ID
npx wrangler secret put ALLOWED_ORIGINS
npx wrangler secret put VM_INGEST_KEY
npx wrangler secret put PC_INGEST_KEY
npx wrangler secret put BACKUP_READ_KEY
npx wrangler deploy
```

---

## 2. Cloudflare D1 데이터베이스 스키마 및 초기 시드 (`migrations/0001_init.sql`)

```sql
-- 1. 부부 공유 자산·대출·일정·실행 보드 단일 상태
CREATE TABLE IF NOT EXISTS app_state (
  id TEXT PRIMARY KEY CHECK (id = 'main'),
  asset_profile_json TEXT NOT NULL,
  loan_config_json TEXT NOT NULL,
  timeline_dates_json TEXT NOT NULL,
  benchmark_prices_json TEXT NOT NULL,
  doc_board_json TEXT NOT NULL,
  moving_budget_sheet_json TEXT NOT NULL,
  stock_schedule_json TEXT NOT NULL,
  bank_consult_logs_json TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL,
  updated_by_label TEXT NOT NULL
);

-- 2. 계정별(SHA-256 이메일 해시) 브리핑 확인 시각
CREATE TABLE IF NOT EXISTS user_read_markers (
  user_hash TEXT PRIMARY KEY,
  last_checked_at_kst TEXT NOT NULL
);

-- 3. 세법·대출 규제 파라미터 버전 관리 (단일 current 보장 인덱스 포함)
CREATE TABLE IF NOT EXISTS rule_configs (
  version TEXT PRIMARY KEY,
  is_current INTEGER NOT NULL DEFAULT 0,
  effective_date TEXT NOT NULL,
  config_json TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by_label TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_rule_configs_current
  ON rule_configs(is_current) WHERE is_current = 1;

-- 4. 매물 및 공식 실거래가 통합 테이블 (주 감시 2개 단지 전용)
CREATE TABLE IF NOT EXISTS listings (
  id TEXT PRIMARY KEY,                     -- naver_{articleNo} | molit_{sha256_16} | manual_{uuid}
  external_id TEXT,
  complex TEXT NOT NULL,                   -- GODEOK_CENTRAL_IPARK | OLYMPIC_PARK_FOREON
  data_source TEXT NOT NULL,               -- MOLIT_OFFICIAL | NAVER_LOCAL_BRIDGE | PARSED_ASKING | FIELD_VISIT
  building TEXT NOT NULL,
  area_m2 REAL NOT NULL,
  type_label TEXT,
  floor_info TEXT NOT NULL,
  deal_or_asking_date TEXT,
  price_manwon INTEGER NOT NULL,
  kb_assessed_price_manwon INTEGER NOT NULL,
  occupancy_status TEXT NOT NULL,          -- VACANT | MOVE_OUT_AGREED | TENANT_BLOCKED
  occupancy_locked INTEGER NOT NULL DEFAULT 0, -- 사용자 수동 보정 시 1 (자동 수집 덮어쓰기 방지)
  is_active INTEGER NOT NULL DEFAULT 1,
  price_history_json TEXT NOT NULL,        -- 최근 30회 [{ priceManwon, observedAtKst }]
  source_url TEXT,
  first_seen_at_kst TEXT NOT NULL,
  observed_at_kst TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  rating INTEGER NOT NULL DEFAULT 3
);

CREATE INDEX IF NOT EXISTS idx_listings_lookup
  ON listings(complex, area_m2, is_active, occupancy_status, price_manwon);

-- 5. 정책·세법 레이더 알림
CREATE TABLE IF NOT EXISTS policy_alerts (
  id TEXT PRIMARY KEY,
  agency TEXT NOT NULL,                    -- FSC | MOEF | MOLIT | SEOUL_GANGDONG | KFB
  title TEXT NOT NULL,
  published_at_kst TEXT NOT NULL,
  effective_date TEXT,
  domain TEXT NOT NULL,                    -- LOAN_DSR | CGT_ACQ_TAX | HOLDING_TAX | LAND_PERMIT | STOCK_TAX
  impact TEXT NOT NULL,                    -- HIGH | MEDIUM | LOW
  summary_bullets_json TEXT NOT NULL,
  scenario_impact_note TEXT NOT NULL,
  source_url TEXT NOT NULL,
  suggested_rule_patch_json TEXT,
  applied_version TEXT,
  acknowledged_hashes_json TEXT NOT NULL DEFAULT '[]'
);

-- 6. 집 PC 보조 수집 국토부 보도자료 원문 스테이징 (VM 요약 승격 대기열)
CREATE TABLE IF NOT EXISTS policy_staging (
  id TEXT PRIMARY KEY,
  agency TEXT NOT NULL,
  title TEXT NOT NULL,
  published_at_kst TEXT NOT NULL,
  source_url TEXT NOT NULL,
  raw_excerpt TEXT NOT NULL DEFAULT '',
  summary_status TEXT NOT NULL DEFAULT 'PENDING', -- PENDING | PROCESSED | DISCARDED
  created_at_kst TEXT NOT NULL
);

-- 7. 7단계 실행 체크리스트
CREATE TABLE IF NOT EXISTS checklist_items (
  id TEXT PRIMARY KEY,
  phase INTEGER NOT NULL,
  title TEXT NOT NULL,
  owner TEXT NOT NULL,                     -- SPOUSE_A | SPOUSE_B | JOINT
  completed INTEGER NOT NULL DEFAULT 0,
  due_date TEXT,
  memo TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL,
  updated_by_label TEXT NOT NULL
);

-- 8. 무인 수집 파이프라인 상태 배지
CREATE TABLE IF NOT EXISTS sync_status (
  source TEXT PRIMARY KEY,                 -- MOLIT_VM | NAVER_PC | POLICY_VM | BACKUP_VM
  status TEXT NOT NULL,                    -- OK | PENDING | KEY_PENDING | AUTH_REQUIRED | BLOCKED_403_429 | STALE | ERROR
  last_sync_at_kst TEXT NOT NULL,
  message TEXT NOT NULL DEFAULT '',
  item_count INTEGER NOT NULL DEFAULT 0
);

-- 9. 최근 50건 변경 감사 로그 (일상 OK 하트비트 제외, 상태 전이·주요 이벤트만 기록)
CREATE TABLE IF NOT EXISTS activity_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_label TEXT NOT NULL,
  action_type TEXT NOT NULL,
  summary TEXT NOT NULL,
  created_at_kst TEXT NOT NULL
);

-- 10. 초기 시드: app_state (개인 자산·소득 금액 0, 구조적 기본값만 초기화)
INSERT OR IGNORE INTO app_state (
  id, asset_profile_json, loan_config_json, timeline_dates_json,
  benchmark_prices_json, doc_board_json, moving_budget_sheet_json,
  stock_schedule_json, bank_consult_logs_json, revision, updated_at, updated_by_label
) VALUES (
  'main',
  '{"godeokBaselineSellManwon":0,"existingMortgageManwon":0,"houseAcquisitionManwon":0,"houseHoldYears":0,"houseResideYears":0,"plannedSellYear":2027,"jointOwnershipRatio":[0.5,0.5],"cashManwon":0,"overseasStockEvalManwon":0,"overseasStockCostManwon":0,"overseasStockSplitAccounts":true,"overseasStockSplitYears":false,"husbandIncomeManwon":0,"wifeIncomeManwon":0,"husbandPlannedCreditManwon":0,"wifePlannedCreditManwon":0,"customSellBrokerageRatePct":null,"customBuyBrokerageRatePct":null,"registrationReserveManwon":null,"movingAndStorageManwon":0,"interiorReserve59Manwon":0,"interiorReserve84Manwon":0,"foreon59PublicPriceManwon":0,"foreon84PublicPriceManwon":0,"holdingTaxCreditRatePct":0,"updatedAt":"2026-12-21T00:00:00+09:00","updatedByLabel":"system"}',
  '{"mortgageRatePct":4.5,"interestType":"PERIODIC_5Y","creditRatePct":5.5,"creditType":"INTEREST_ONLY"}',
  '{"godeokPermitDate":null,"godeokClosingDate":null,"foreonPermitDate":null,"foreonClosingDate":null}',
  '[{"complex":"HELIO_CITY","label":"헬리오시티 59㎡","areaM2":59,"askingPriceManwon":0,"recentDealManwon":0,"updatedAtKst":"2026-12-21T00:00:00+09:00","memo":""},{"complex":"JAMSIL_LE_EL","label":"잠실 르엘 59㎡","areaM2":59,"askingPriceManwon":0,"recentDealManwon":0,"updatedAtKst":"2026-12-21T00:00:00+09:00","memo":""},{"complex":"JAMSIL_RAEMIAN_IPARK","label":"잠실래미안아이파크 59㎡","areaM2":59,"askingPriceManwon":0,"recentDealManwon":0,"updatedAtKst":"2026-12-21T00:00:00+09:00","memo":""}]',
  '[{"id":"doc-1","title":"토지거래계약허가 신청서 및 토지이용계획서(실거주용)","issuer":"강동구청 부동산정보과","owner":"JOINT","prepared":false,"issuedDate":null,"memo":""},{"id":"doc-2","title":"주택취득자금 조달 및 입주계획서","issuer":"정부24 / 강동구청","owner":"JOINT","prepared":false,"issuedDate":null,"memo":""},{"id":"doc-3","title":"주민등록등본 및 가족관계증명서(상세)","issuer":"정부24","owner":"JOINT","prepared":false,"issuedDate":null,"memo":""},{"id":"doc-4","title":"기존주택(고덕 74A) 처분계획서 또는 매매계약서 사본","issuer":"공인중개사 / 본인 작성","owner":"JOINT","prepared":false,"issuedDate":null,"memo":""},{"id":"doc-5","title":"금융기관 예금잔액증명서 및 주식잔고증명서","issuer":"거래 은행·증권사","owner":"SPOUSE_A","prepared":false,"issuedDate":null,"memo":""},{"id":"doc-6","title":"근로소득원천징수영수증 및 소득금액증명원(부부 각자)","issuer":"홈택스","owner":"SPOUSE_B","prepared":false,"issuedDate":null,"memo":""}]',
  '[]',
  '{"taxReserveAccountName":"","taxReserveConfirmedManwon":0,"tranches":[]}',
  '[]',
  1, '2026-12-21T00:00:00+09:00', 'system'
);

-- 11. 초기 시드: 기본 규제 버전 KR-2026-12-V5
INSERT OR IGNORE INTO rule_configs (version, is_current, effective_date, config_json, updated_at, updated_by_label)
VALUES (
  'KR-2026-12-V5', 1, '2026-12-21',
  '{"version":"KR-2026-12-V5","effectiveDate":"2026-12-21","highValueHouseThresholdManwon":120000,"stressBaseRatePct":3.0,"dsrBankLimitPct":40.0,"highRiskWeightLoanThresholdManwon":40000,"highRiskWeightDsrThresholdPct":35.0,"creditLoanPurchaseRestrictionManwon":10000,"tempTwoHouseDisposalYearsRegulated":2,"comprehensiveTaxFairMarketRatioPct":70,"comprehensiveTaxSingleResideDeductionManwon":140000,"comprehensiveTaxSingleNonResideDeductionManwon":90000,"comprehensiveTaxJointPerPersonDeductionManwon":90000,"comprehensiveTaxCreditCapManwon":800,"lthdCapPerHousehold":true,"enableLongResideBasicDeductionSpecial":false,"defaultRegistrationFeeRatePct":0.25,"includeBrokerageVat":true,"updatedAt":"2026-12-21T00:00:00+09:00","updatedByLabel":"system"}',
  '2026-12-21T00:00:00+09:00', 'system'
);

-- 12. 초기 시드: 7단계 실행 체크리스트 14개 항목
INSERT OR IGNORE INTO checklist_items (id, phase, title, owner, completed, due_date, memo, updated_at, updated_by_label) VALUES
  ('chk-1-1', 1, '부부 소득·현금·해외주식 원가 및 기존 주담대 잔액 확정', 'JOINT', 0, NULL, '', '2026-12-21T00:00:00+09:00', 'system'),
  ('chk-1-2', 1, '시중은행 2곳 이상 차주별(단독 대 합산) 스트레스 DSR 사전심사', 'SPOUSE_A', 0, NULL, '', '2026-12-21T00:00:00+09:00', 'system'),
  ('chk-2-1', 2, '고덕 74A 실거래·호가 추이 기반 목표 매도가 및 최저 수용가 합의', 'JOINT', 0, NULL, '', '2026-12-21T00:00:00+09:00', 'system'),
  ('chk-2-2', 2, '포레온 59㎡·84㎡ 실거주 가능(공실·퇴거합의) 타깃 동·층 현장 임장', 'JOINT', 0, NULL, '', '2026-12-21T00:00:00+09:00', 'system'),
  ('chk-3-1', 3, '고덕 74A 매수자 가계약·토지거래허가 약정 및 잔금일 조율', 'SPOUSE_A', 0, NULL, '', '2026-12-21T00:00:00+09:00', 'system'),
  ('chk-3-2', 3, '포레온 매도자와 토지거래허가 약정 체결(불허 시 계약금 반환 특약)', 'JOINT', 0, NULL, '', '2026-12-21T00:00:00+09:00', 'system'),
  ('chk-4-1', 4, '강동구청 토지거래계약허가 신청서·자금조달계획서·처분계획서 접수', 'SPOUSE_B', 0, NULL, '', '2026-12-21T00:00:00+09:00', 'system'),
  ('chk-4-2', 4, '토지거래허가증 교부 확인 후 정식 매매계약서 작성 및 계약금 지급', 'JOINT', 0, NULL, '', '2026-12-21T00:00:00+09:00', 'system'),
  ('chk-5-1', 5, '해외주식 분할 매도·환전 실행 및 양도세(22%) 별도 계좌 즉시 분리', 'SPOUSE_A', 0, NULL, '', '2026-12-21T00:00:00+09:00', 'system'),
  ('chk-5-2', 5, '처분조건부(6개월 내 처분·전입) 주담대 본심사 약정 및 중도금 일정 확정', 'SPOUSE_A', 0, NULL, '', '2026-12-21T00:00:00+09:00', 'system'),
  ('chk-6-1', 6, '고덕 74A 매도 잔금 수령·기존 주담대 말소 및 포레온 매수 잔금·이전등기', 'JOINT', 0, NULL, '', '2026-12-21T00:00:00+09:00', 'system'),
  ('chk-6-2', 6, '허가일 4개월·대출실행 6개월 이내 포레온 전입신고 및 실거주 입주 완료', 'SPOUSE_B', 0, NULL, '', '2026-12-21T00:00:00+09:00', 'system'),
  ('chk-7-1', 7, '고덕 매도 양도일 속한 달 말일부터 2개월 이내 양도소득세 예정신고·납부', 'SPOUSE_A', 0, NULL, '', '2026-12-21T00:00:00+09:00', 'system'),
  ('chk-7-2', 7, '익년 5월 해외주식 양도소득세 확정신고 및 취득 후 2년 실거주 의무 유지', 'JOINT', 0, NULL, '', '2026-12-21T00:00:00+09:00', 'system');

-- 13. 초기 시드: 4대 무인 파이프라인 상태
INSERT OR IGNORE INTO sync_status (source, status, last_sync_at_kst, message, item_count) VALUES
  ('MOLIT_VM', 'KEY_PENDING', '2026-12-21T00:00:00+09:00', '공공데이터 인증키 등록 대기 중', 0),
  ('POLICY_VM', 'PENDING', '2026-12-21T00:00:00+09:00', '최초 스케줄 실행 대기 중', 0),
  ('NAVER_PC', 'PENDING', '2026-12-21T00:00:00+09:00', 'MUSE 보안 입력 네이버 세션 구성 및 스케줄 대기 중', 0),
  ('BACKUP_VM', 'PENDING', '2026-12-21T00:00:00+09:00', '23:00 일일 암호화 백업 대기 중', 0);
```

---

## 3. REST API 계약 및 D1 쿼리 안전 규칙

### 3-1. 대시보드 API (`Authorization: Bearer <Google_ID_Token>`, 전 응답 `withCors()`)

| 메서드 및 경로 | 요청 바디 | 정상 응답 (`200`) | 오류 코드 (`ApiErrorResponse`) |
| --- | --- | --- | --- |
| `GET /api/app/bootstrap` | 없음 | `{ currentUser: { spouseCode, displayLabel, userHash }, appState, ruleConfig, ruleHistory, listings, policyAlerts, checklist, syncStatus, activityLog, deltaBriefing }` (조회 상한: `listings` 활성+최근 30일 최대 300건, `policyAlerts` 최근 90일 최대 100건, `syncStatus` 18시간 초과 시 자동 `STALE` 승격) | `401`, `403`, `503` |
| `PUT /api/app/state` | `{ expectedRevision: number, patch: Partial<AppStatePayload> }` (`expectedRevision` 필수, `patch`에 포함된 JSON 컬럼만 부분 갱신) | `{ revision, updatedAt, appState }` | `409 REVISION_CONFLICT` (`currentRevision`, 최신 `appState` 동반 반환) |
| `POST /api/app/check-briefing` | 없음 | `{ lastCheckedAtKst }` (`user_read_markers` 갱신) | `401`, `403` |
| `POST /api/app/listings` | `Omit<ListingItem, 'id' \| 'firstSeenAtKst' \| 'observedAtKst' \| 'priceHistory'>` (Worker가 `priceHistory: [{ priceManwon, observedAtKst }]` 자동 생성) | `{ item: ListingItem }` | `400` |
| `PATCH /api/app/listings/:id` | `Partial<Pick<ListingItem, 'notes' \| 'rating' \| 'kbAssessedPriceManwon' \| 'occupancyStatus' \| 'isActive'>>` (`occupancyStatus` 수정 시 `occupancy_locked = 1`, `isActive` `1→0` 전환 시 `observed_at_kst = nowKst`) | `{ item: ListingItem }` | `404` |
| `POST /api/app/policy-alerts/:id/ack` | 없음 | `{ id, acknowledgedHashes }` | `404` |
| `POST /api/app/rule-config/apply` | `{ alertId?: string, nextVersion: string, patch: Partial<RuleConfig> }` (새 `rule_configs` 행 활성화 + `alertId` 존재 시 `policy_alerts.applied_version = nextVersion` 원자적 갱신) | `{ ruleConfig }` | `400`, `409` |
| `PUT /api/app/checklist/:id` | `Partial<Pick<ChecklistItem, 'owner' \| 'completed' \| 'dueDate' \| 'memo'>>` | `{ item: ChecklistItem }` | `404` |
| `GET /api/app/backup` | 없음 | `{ exportedAtKst, schemaVersion: 5, payload: FullDatabaseDump }` | `401`, `403` |
| `POST /api/app/restore` | `{ schemaVersion: 5, payload: FullDatabaseDump }` (요청 크기 상한 5MB, 테이블별 `DELETE` + 단일 행 `INSERT` Prepared Statement 배열 `db.batch()` 원자적 복원) | `{ restoredAtKst, counts }` | `400`, `413` |

*(참고: 매물 텍스트 붙여넣기 정규식 파싱은 프론트엔드 `src/services/regexListingParser.ts` 단일 경로로 통합하여 Worker 중복 파서를 제거했습니다.)*

### 3-2. 노드별 수집기(`X-Ingest-Key`: `VM_INGEST_KEY` 대 `PC_INGEST_KEY`) 및 백업(`X-Backup-Key`) 엔드포인트

Worker는 `X-Ingest-Key`를 `VM_INGEST_KEY`와 `PC_INGEST_KEY`에 각각 상수 시간 비교해 호출 주체(`VM` 또는 `PC`)를 구분하며, 허용 범위를 벗어난 교차 호출 시 `403 Forbidden`을 반환합니다. 한쪽 키가 유출되더라도 다른 쪽 수집기 키를 교체하지 않고 해당 키만 독립 폐기·재발급할 수 있습니다.

| 메서드 및 경로 | 허용 키 및 범위 제한 | D1 안전 규칙 및 동작 명세 |
| --- | --- | --- |
| `POST /api/ingest/listings` | `VM_INGEST_KEY` (`source === 'MOLIT_OFFICIAL'`만) / `PC_INGEST_KEY` (`source === 'NAVER_LOCAL_BRIDGE'`만) | `{ source, complex, fullSnapshot, items: ListingIngestInput[] }`. **다중 행 `VALUES` 및 가변 `IN`/`NOT IN` 금지**. 기존 행 조회 후 메모리 Diff를 계산해 단일 행 Prepared Statement를 50문 청크 `db.batch()`로 실행. Upsert 시 기존 `notes`·`rating`·사용자 `kb_assessed_price_manwon`(>0)·`occupancy_locked=1`의 `occupancy_status` 보존. 가격 변경 시 `price_history_json`(최근 30회 유지)에 append. `fullSnapshot === true`이고 기존 활성 매물(20건 이상 기준) 대비 수신 건수가 40% 이상일 때만 미포함 매물을 `is_active = 0`, `observed_at_kst = nowKst`로 전환(40% 미만 급락 시 비활성화 보류 및 경고 로그). `MOLIT_OFFICIAL`은 항상 `fullSnapshot: false`이며 해제 거래는 `isActive: false`로 전달해 기존 거래를 비활성화. |
| `POST /api/ingest/policy-alerts` | `VM_INGEST_KEY` 전용 | `{ items: PolicyAlertInput[] }`. `id` 기준 Upsert(`acknowledged_hashes_json`, `applied_version` 보존). |
| `POST /api/ingest/policy-staging` | `PC_INGEST_KEY` 전용 | 집 PC 국토부 보조 수집 원문 적재(`policy_staging` Upsert). |
| `GET /api/ingest/policy-staging/pending` | `VM_INGEST_KEY` 전용 | MUSE VM이 미요약(`summary_status = 'PENDING'`) 원문 목록 조회(요약 승격 후 `POST /api/ingest/policy-staging/mark`로 `PROCESSED` 전환). |
| `POST /api/ingest/sync-status` | `VM_INGEST_KEY` (`MOLIT_VM`/`POLICY_VM`/`BACKUP_VM`만) / `PC_INGEST_KEY` (`NAVER_PC`만) | `{ source, status, lastSyncAtKst, message, itemCount }`. `sync_status` Upsert. **일상 `OK → OK` 하트비트는 `activity_log`에 쓰지 않고**, 상태 전이(`KEY_PENDING → OK`, `OK → ERROR/AUTH_REQUIRED`) 시에만 기록하고 최근 50건 유지. |
| `GET /api/backup/snapshot` | `X-Backup-Key` (`BACKUP_READ_KEY` 전용) | MUSE VM 23:00 무인 백업 전용. `app_state`를 포함한 `FullDatabaseDump` 동일 스키마 반환(집 PC에는 `BACKUP_READ_KEY` 미등록). |

### 3-3. `DeltaBriefingSummary` 계산 규격 (`src/briefing.ts`)
- **시각 포맷**: 모든 `*_kst` 문자열은 고정 25자 RFC 3339 KST (`YYYY-MM-DDTHH:mm:ss+09:00`)로 통일합니다.
- **`sinceKst`**: `user_read_markers`에 `user_hash` 행이 있으면 해당 값, 없으면 `현재 시각 - 7일`.
- **집계 기준 (`complex IN ('GODEOK_CENTRAL_IPARK', 'OLYMPIC_PARK_FOREON')`)**:
  - `newListingsCount`: `data_source != 'MOLIT_OFFICIAL' AND is_active = 1 AND first_seen_at_kst > sinceKst`
  - `priceDropCount`: `data_source != 'MOLIT_OFFICIAL' AND is_active = 1` 중 `priceHistory[i].observedAtKst > sinceKst && priceHistory[i].priceManwon < priceHistory[i-1].priceManwon`인 매물 수
  - `soldOrRemovedCount`: `data_source != 'MOLIT_OFFICIAL' AND is_active = 0 AND observed_at_kst > sinceKst`
  - `newRealDealsCount`: `data_source = 'MOLIT_OFFICIAL' AND is_active = 1 AND first_seen_at_kst > sinceKst`
  - `unreadHighPolicyCount`: `policy_alerts` 중 `impact = 'HIGH'`이고 `!acknowledgedHashes.includes(userHash)`인 건수
  - `godeok74LatestDealManwon`: `GODEOK_CENTRAL_IPARK` · `MOLIT_OFFICIAL` · `is_active = 1` · `73.0 <= area_m2 <= 76.5` 최신 거래가(없으면 `null`)
  - `godeok74LowestAskingManwon`: `GODEOK_CENTRAL_IPARK` · `data_source != 'MOLIT_OFFICIAL'` · `is_active = 1` · `73.0 <= area_m2 <= 76.5` 최저가(없으면 `null`)
  - `foreon59LowestLiveInManwon`: `OLYMPIC_PARK_FOREON` · `data_source != 'MOLIT_OFFICIAL'` · `is_active = 1` · `occupancy_status IN ('VACANT','MOVE_OUT_AGREED')` · `58.0 <= area_m2 <= 61.5` 최저가(없으면 `null`)
  - `foreon84LowestLiveInManwon`: 동일 조건 · `83.0 <= area_m2 <= 86.5` 최저가(없으면 `null`)
  - `headlines`: 0건이 아닌 지표만 조합해 최대 3줄 생성, 전 지표 0건이면 `["지난 확인 이후 시세·정책 변동 없음"]`.

---

## 4. 단일 TypeScript 도메인 모델 (`src/types/domain.ts`)

```typescript
export type PrimaryComplexCode = 'GODEOK_CENTRAL_IPARK' | 'OLYMPIC_PARK_FOREON';
export type BenchmarkComplexCode = 'HELIO_CITY' | 'JAMSIL_LE_EL' | 'JAMSIL_RAEMIAN_IPARK';

export type DataSource = 'MOLIT_OFFICIAL' | 'NAVER_LOCAL_BRIDGE' | 'PARSED_ASKING' | 'FIELD_VISIT';
export type OccupancyStatus = 'VACANT' | 'MOVE_OUT_AGREED' | 'TENANT_BLOCKED';
export type InterestType = 'PERIODIC_5Y' | 'MIXED_5Y' | 'VARIABLE';
export type CreditRepaymentType = 'AMORTIZED_5Y' | 'INTEREST_ONLY';
export type BorrowerStrategyType = 'HUSBAND_SOLO' | 'WIFE_SOLO' | 'COUPLE_COMBINED';
export type AffordabilityVerdict = 'PASS' | 'CONDITIONAL' | 'FAIL';
export type PolicyDomain = 'LOAN_DSR' | 'CGT_ACQ_TAX' | 'HOLDING_TAX' | 'LAND_PERMIT' | 'STOCK_TAX';
export type PolicyImpact = 'HIGH' | 'MEDIUM' | 'LOW';
export type SyncHealthStatus = 'OK' | 'PENDING' | 'KEY_PENDING' | 'AUTH_REQUIRED' | 'BLOCKED_403_429' | 'STALE' | 'ERROR';

export interface RuleConfig {
  version: string;
  effectiveDate: string;
  highValueHouseThresholdManwon: number;
  stressBaseRatePct: number;
  dsrBankLimitPct: number;
  highRiskWeightLoanThresholdManwon: number;
  highRiskWeightDsrThresholdPct: number;
  creditLoanPurchaseRestrictionManwon: number;
  tempTwoHouseDisposalYearsRegulated: number;
  comprehensiveTaxFairMarketRatioPct: number;
  comprehensiveTaxSingleResideDeductionManwon: number;
  comprehensiveTaxSingleNonResideDeductionManwon: number;
  comprehensiveTaxJointPerPersonDeductionManwon: number;
  comprehensiveTaxCreditCapManwon: number;
  lthdCapPerHousehold: boolean;
  enableLongResideBasicDeductionSpecial: boolean;
  defaultRegistrationFeeRatePct: number;
  includeBrokerageVat: boolean;
  updatedAt: string;
  updatedByLabel: string;
}

export interface AssetProfile {
  godeokBaselineSellManwon: number;
  existingMortgageManwon: number;
  houseAcquisitionManwon: number;
  houseHoldYears: number;
  houseResideYears: number;
  plannedSellYear: 2027 | 2028 | 2029;
  jointOwnershipRatio: [number, number];          // [배우자 A 지분, 배우자 B 지분], 기본 [0.5, 0.5]
  cashManwon: number;
  overseasStockEvalManwon: number;
  overseasStockCostManwon: number;
  overseasStockSplitAccounts: boolean;
  overseasStockSplitYears: boolean;
  husbandIncomeManwon: number;                    // 배우자 A 연소득(만원)
  wifeIncomeManwon: number;                       // 배우자 B 연소득(만원)
  husbandPlannedCreditManwon: number;             // 배우자 A 계획 신용대출(만원)
  wifePlannedCreditManwon: number;                // 배우자 B 계획 신용대출(만원)
  customSellBrokerageRatePct: number | null;
  customBuyBrokerageRatePct: number | null;
  registrationReserveManwon: number | null;
  movingAndStorageManwon: number;
  interiorReserve59Manwon: number;
  interiorReserve84Manwon: number;
  foreon59PublicPriceManwon: number;
  foreon84PublicPriceManwon: number;
  holdingTaxCreditRatePct: number;
  updatedAt: string;
  updatedByLabel: string;
}

export interface LoanSimulationConfig {
  mortgageRatePct: number;
  interestType: InterestType;
  creditRatePct: number;
  creditType: CreditRepaymentType;
}

export interface PriceHistoryEntry {
  priceManwon: number;
  observedAtKst: string;
}

export interface ListingItem {
  id: string;
  externalId?: string;
  complex: PrimaryComplexCode;                    // 벤치마크는 benchmarkPrices 전용 저장소 사용
  dataSource: DataSource;
  building: string;
  areaM2: number;
  typeLabel?: string;
  floorInfo: string;
  dealOrAskingDate?: string;
  priceManwon: number;
  kbAssessedPriceManwon: number;
  occupancyStatus: OccupancyStatus;
  isActive: boolean;
  priceHistory: PriceHistoryEntry[];
  sourceUrl?: string;
  firstSeenAtKst: string;
  observedAtKst: string;
  notes: string;
  rating: 1 | 2 | 3 | 4 | 5;
}

export interface BenchmarkPriceItem {
  complex: BenchmarkComplexCode;
  label: string;
  areaM2: number;
  askingPriceManwon: number;
  recentDealManwon: number;
  updatedAtKst: string;
  memo: string;
}

export interface PermitDocItem {
  id: string;
  title: string;
  issuer: string;
  owner: 'SPOUSE_A' | 'SPOUSE_B' | 'JOINT';
  prepared: boolean;
  issuedDate: string | null;
  memo: string;
}

export interface MovingBudgetItem {
  id: string;
  category: 'MOVING' | 'STORAGE' | 'TEMP_STAY' | 'INTERIOR_59' | 'INTERIOR_84' | 'ETC';
  title: string;
  vendor: string;
  estimatedManwon: number;
  depositPaidManwon: number;
  memo: string;
}

export interface StockTrancheItem {
  id: string;
  owner: 'SPOUSE_A' | 'SPOUSE_B';
  sellYear: number;
  tickerOrAccount: string;
  plannedEvalManwon: number;
  costBasisManwon: number;
  executed: boolean;
  fxConverted: boolean;
  memo: string;
}

export interface StockScheduleState {
  taxReserveAccountName: string;
  taxReserveConfirmedManwon: number;
  tranches: StockTrancheItem[];
}

export interface BankConsultLogItem {
  id: string;
  consultDate: string;
  bankAndBranch: string;
  counselorName: string;
  quotedRatePct: number;
  interestType: InterestType;
  combinedIncomeAllowed: boolean;
  prepaymentFeeNote: string;
  disposalConditionMonths: number;
  memo: string;
}

export interface TimelineDates {
  godeokPermitDate: string | null;
  godeokClosingDate: string | null;
  foreonPermitDate: string | null;
  foreonClosingDate: string | null;
}

export interface AppStatePayload {
  assetProfile: AssetProfile;
  loanConfig: LoanSimulationConfig;
  timelineDates: TimelineDates;
  benchmarkPrices: BenchmarkPriceItem[];
  docBoard: PermitDocItem[];
  movingBudgetSheet: MovingBudgetItem[];
  stockSchedule: StockScheduleState;
  bankConsultLogs: BankConsultLogItem[];
}

export interface AppStateRecord extends AppStatePayload {
  revision: number;
  updatedAt: string;
  updatedByLabel: string;
}

export interface DeltaBriefingSummary {
  sinceKst: string;
  newListingsCount: number;
  priceDropCount: number;
  soldOrRemovedCount: number;
  newRealDealsCount: number;
  unreadHighPolicyCount: number;
  godeok74LatestDealManwon: number | null;
  godeok74LowestAskingManwon: number | null;
  foreon59LowestLiveInManwon: number | null;
  foreon84LowestLiveInManwon: number | null;
  headlines: string[];
}

export interface PolicyAlert {
  id: string;
  agency: 'FSC' | 'MOEF' | 'MOLIT' | 'SEOUL_GANGDONG' | 'KFB';
  title: string;
  publishedAtKst: string;
  effectiveDate?: string;
  domain: PolicyDomain;
  impact: PolicyImpact;
  summaryBullets: string[];
  scenarioImpactNote: string;
  sourceUrl: string;
  suggestedRulePatch?: Partial<RuleConfig>;
  appliedVersion?: string;
  acknowledgedHashes: string[];
}

export interface ChecklistItem {
  id: string;
  phase: number;
  title: string;
  owner: 'SPOUSE_A' | 'SPOUSE_B' | 'JOINT';
  completed: boolean;
  dueDate?: string;
  memo: string;
  updatedAt: string;
  updatedByLabel: string;
}

export interface SyncStatusItem {
  source: 'MOLIT_VM' | 'NAVER_PC' | 'POLICY_VM' | 'BACKUP_VM';
  status: SyncHealthStatus;
  lastSyncAtKst: string;
  message: string;
  itemCount: number;
}

export interface ActivityLogItem {
  id: number;
  actorLabel: string;
  actionType: string;
  summary: string;
  createdAtKst: string;
}

export interface ListingIngestInput {
  id: string;
  externalId?: string;
  building: string;
  areaM2: number;
  typeLabel?: string;
  floorInfo: string;
  dealOrAskingDate?: string;
  priceManwon: number;
  kbAssessedPriceManwon?: number;
  occupancyStatus: OccupancyStatus;
  isActive?: boolean;
  sourceUrl?: string;
  notes?: string;
}

export type PolicyAlertInput = Omit<PolicyAlert, 'appliedVersion' | 'acknowledgedHashes'>;

export interface FullDatabaseDump {
  appState: AppStateRecord;
  ruleConfigs: Array<RuleConfig & { isCurrent: boolean }>;
  listings: ListingItem[];
  policyAlerts: PolicyAlert[];
  checklist: ChecklistItem[];
  syncStatus: SyncStatusItem[];
  activityLog: ActivityLogItem[];
}

export interface ApiErrorResponse {
  error: 'UNAUTHORIZED' | 'FORBIDDEN_ACCOUNT' | 'BAD_REQUEST' | 'NOT_FOUND' | 'REVISION_CONFLICT' | 'INTERNAL_ERROR';
  message: string;
  currentRevision?: number;
  appState?: AppStateRecord;
}
```
