# 02. 2027년 적용 기준 세금·부대비용·차주별 대출 엔진 설계서 (v5 최종 확정판)

**연관 마스터 문서**: [00_master_spec_and_implementation_plan_v5.md](./00_master_spec_and_implementation_plan_v5.md)  
**세법 기준 및 검증 범위 (미검증 잠금 유지)**:
- **적용 기준**: 세금 엔진의 연도 분기 기본값은 **2027년 적용 기준**(`plannedSellYear: 2027`)을 중심으로 설계합니다.
- **외부 검증 시점 미정**: 외부 공식 출처·계산기 대조 시점은 **미정**입니다. 검증 시점이 정해지기 전까지 공식 출처 URL로 확인되지 않은 특례·개편 수치(특히 **2027 종부세 비거주 9억, 장기거주 공제 개편 수치**)는 시행령 세부 확인 전까지 **미검증**으로 표시하고, 미검증 특례 플래그(`enableLongResideBasicDeductionSpecial` 등)는 **기본 OFF(미검증 잠금)** 상태를 유지합니다.
- **내부 산식 대조**: Node.js TypeScript 엔진과 Python `decimal.Decimal` 스크립트(`v5/oracle/verify_golden_11.py`) 간 19개 어설션 일치는 동일 산식의 부동소수점·구현 오류 검증이며 외부 세법 검증을 대체하지 않습니다.

**EGM Stage 9 보강 내역**:
- `normalizeRatios` 가드 추가(`[0, 0]` 및 `[50, 50]` 오입력 자동 정규화)
- `COUPLE_COMBINED`에서도 개인 신용대출은 각자 본인 소득 DSR 40% 이내로 1차 클램핑(소득 0원 배우자 신용대출 오산정 방지) 및 `passesAllDsr` 우선 정렬
- `evaluateUpgradeAffordability`의 `effectiveKbAssessedManwon` 폴백(`kb > 0 ? kb : buyPrice`), `targetBuyPriceManwon <= 0` 콜드 스타트 단락 반환, `godeokSellPriceManwon <= 0` 음수 순자산 방지, `coreAvailableManwon` 중복 호출 제거
- `T-08` 및 `T-11` 전체 명시 입력 객체(`T11_COMMON`, 계획 신용 `5,000 + 8,000 = 13,000만`) 수록

---

## 1. 법령·금융규제 파라미터 출처 검증 매트릭스

| 항목 및 `RuleConfig` 키 | 기본값 (2027년 기준) | 출처 검증 등급 | 공식 출처 URL (검증 시점 기입·대조 칸) | 근거 및 미검증 잠금 메모 |
| --- | --- | --- | --- | --- |
| 1주택 유상거래 취득세율 | 6억 이하 1.1%, 6~9억 점증, 9억 초과 3.3%(85㎡ 초과 3.5%) | 공식 확인 | `https://www.law.go.kr/법령/지방세법` · `https://www.law.go.kr/법령/농어촌특별세법` | 지방세법 제11조·제150조, 농어촌특별세법 제5조 |
| 서울시 주택 매매 중개보수 | 9~12억 0.5%, 12~15억 0.6%, 15억 이상 상한 0.7% | 공식 확인 | `https://www.law.go.kr/법령/공인중개사법시행규칙` | 공인중개사법 시행규칙 제20조 및 서울시 조례 |
| 고가주택 양도세 기준 (`highValueHouseThresholdManwon`) | `120,000` (12억 원) | 공식 확인 | `https://www.law.go.kr/법령/소득세법` | 소득세법 제89조·시행령 제156조 |
| 장기보유 → 장기거주 공제 개편 (2027/2028/2029) | 기본 2027년(보유40+거주40) / 2028·2029 분기 파라미터 | **미검증 (시행령 세부 확인 전)** | *(검증 시점 기입: `moef.go.kr` 시행령 공포 URL)* | 2028년 20억·2029년 10억 한도 및 세대 합산 여부(`lthdCapPerHousehold`)는 시행령 확인 전까지 미검증 표시·확정값 취급 금지 |
| 양도소득 기본공제 (`enableLongResideBasicDeductionSpecial`) | 기본 `false` (`250`만 원 적용) | **미검증 잠금 (기본 OFF)** | `https://www.law.go.kr/법령/소득세법` (현행 250만) | 현행 소득세법 제103조 `250`만 원 적용. 미확인 2,500만 특례는 기본 OFF 잠금 유지 |
| 2027 종부세 공정시장가액비율 및 기본공제 | 비율 `70%`, 실거주 1주택 `14억`, 비거주 1주택 `9억`, 공동명의 인별 `9억` | **미검증 (시행령 세부 확인 전)** | *(검증 시점 기입: `law.go.kr/법령/종합부동산세법` 2027 시행령 URL)* | 특히 **2027 종부세 비거주 9억**, 세율 구간 및 세액공제 한도(`800`만)는 시행령 세부 확인 전까지 미검증 표시·확정값 취급 금지 |
| 해외주식 양도소득세 | 인별 연 `250`만 원 공제 후 `22%` | 공식 확인 | `https://www.law.go.kr/법령/소득세법` | 소득세법 제103·104조, 지방세법 제103조의3 |
| 수도권·규제지역 시가별 주담대 한도 | 15억 이하 `6억` / 15~25억 이하 `4억` / 25억 초과 `2억` | 공식 확인 | `https://www.fsc.go.kr/no010101` | 금융위원회 보도자료 기준 (검증 시점 개별 공고 URL 기입) |
| 스트레스 DSR 3단계 금리 (`stressBaseRatePct`) | `3.0%p` (주기형 40%, 혼합형 80%, 변동형 100%) | **미검증 (2027 상반기 고시 대기)** | *(검증 시점 기입: 은행연합회·금융위 2027 상반기 고시 URL)* | 2027년 상반기 스트레스 금리 고시 확인 전까지 추정 기준값으로 표시 |
| 고위험 주담대 위험가중치 3배 (`highRiskWeight*`) | 대출 `40,000` 초과 AND DSR `35.0%` 초과 | 공식 확인 | `https://www.fsc.go.kr/no010101` | 금융위 2027 Q1 자본규제 방안 (검증 시점 개별 보도자료 URL 기입) |
| 조정지역 일시적 2주택 처분기한 | 세법 `2`년 (은행 처분조건부 약정 `6`개월 별도) | **미검증 (시행령 세부 확인 전)** | `https://www.law.go.kr/법령/소득세법시행령` | 소득세법 시행령 제155조 및 은행 약정 6개월 병기 |

---

## 2. 순수 계산 엔진 (`src/engine/taxAndLoanEngine.ts`)

```typescript
import type {
  AffordabilityVerdict,
  BorrowerStrategyType,
  CreditRepaymentType,
  InterestType,
  OccupancyStatus,
  RuleConfig,
} from '../types/domain';

export const DEFAULT_RULE_CONFIG: RuleConfig = {
  version: 'KR-2026-12-V5',
  effectiveDate: '2026-12-21',
  highValueHouseThresholdManwon: 120000,
  stressBaseRatePct: 3.0,
  dsrBankLimitPct: 40.0,
  highRiskWeightLoanThresholdManwon: 40000,
  highRiskWeightDsrThresholdPct: 35.0,
  creditLoanPurchaseRestrictionManwon: 10000,
  tempTwoHouseDisposalYearsRegulated: 2,
  comprehensiveTaxFairMarketRatioPct: 70,
  comprehensiveTaxSingleResideDeductionManwon: 140000,
  comprehensiveTaxSingleNonResideDeductionManwon: 90000,
  comprehensiveTaxJointPerPersonDeductionManwon: 90000,
  comprehensiveTaxCreditCapManwon: 800,
  lthdCapPerHousehold: true,
  enableLongResideBasicDeductionSpecial: false,
  defaultRegistrationFeeRatePct: 0.25,
  includeBrokerageVat: true,
  updatedAt: '2026-12-21T00:00:00+09:00',
  updatedByLabel: 'system',
};

function normalizeRatios(ratios: [number, number]): [number, number] {
  const r0 = Math.max(0, Number.isFinite(ratios[0]) ? ratios[0] : 0);
  const r1 = Math.max(0, Number.isFinite(ratios[1]) ? ratios[1] : 0);
  const sum = r0 + r1;
  return sum <= 0 ? [0.5, 0.5] : [r0 / sum, r1 / sum];
}

// 1. 취득세 계산 (단위: 만원)
export function calcAcquisitionTax(priceManwon: number, exclusiveAreaM2: number) {
  if (priceManwon <= 0) {
    return { totalManwon: 0, ratePct: 0, basis: '매수가 0원' };
  }
  let baseTaxRate = 0.01;
  if (priceManwon > 90000) baseTaxRate = 0.03;
  else if (priceManwon > 60000) baseTaxRate = ((priceManwon / 10000) * (2 / 3) - 3) / 100;
  const eduTaxRate = baseTaxRate * 0.1;
  const ruralTaxRate = exclusiveAreaM2 > 85 ? 0.002 : 0;
  const totalRate = baseTaxRate + eduTaxRate + ruralTaxRate;

  return {
    totalManwon: Math.round(priceManwon * totalRate),
    ratePct: Number((totalRate * 100).toFixed(2)),
    basis:
      exclusiveAreaM2 > 85
        ? '지방세법 제11조(3.0%) + 지방교육세(0.3%) + 농어촌특별세(0.2%, 전용 85㎡ 초과)'
        : '지방세법 제11조 + 지방교육세(전용 85㎡ 이하 농특세 비과세)',
  };
}

// 2. 서울시 주택 매매 중개보수 계산
export function calcBrokerageFee(params: {
  priceManwon: number;
  customRatePct?: number | null;
  includeVat?: boolean;
}) {
  if (params.priceManwon <= 0) {
    return { feeBeforeVatManwon: 0, vatManwon: 0, totalManwon: 0, appliedRatePct: 0 };
  }
  const includeVat = params.includeVat ?? true;
  let ratePct = 0.4;
  let capManwon = Infinity;

  if (params.customRatePct != null && params.customRatePct >= 0) ratePct = params.customRatePct;
  else if (params.priceManwon < 5000) { ratePct = 0.6; capManwon = 25; }
  else if (params.priceManwon < 20000) { ratePct = 0.5; capManwon = 80; }
  else if (params.priceManwon < 90000) ratePct = 0.4;
  else if (params.priceManwon < 120000) ratePct = 0.5;
  else if (params.priceManwon < 150000) ratePct = 0.6;
  else ratePct = 0.7;

  const feeBeforeVatManwon = Math.round(Math.min(params.priceManwon * (ratePct / 100), capManwon));
  const vatManwon = includeVat ? Math.round(feeBeforeVatManwon * 0.1) : 0;

  return { feeBeforeVatManwon, vatManwon, totalManwon: feeBeforeVatManwon + vatManwon, appliedRatePct: ratePct };
}

// 3. 기본 누진세율
function calcProgressiveIncomeTax(taxBaseManwon: number): number {
  if (taxBaseManwon <= 0) return 0;
  if (taxBaseManwon <= 1400) return taxBaseManwon * 0.06;
  if (taxBaseManwon <= 5000) return taxBaseManwon * 0.15 - 126;
  if (taxBaseManwon <= 8800) return taxBaseManwon * 0.24 - 576;
  if (taxBaseManwon <= 15000) return taxBaseManwon * 0.35 - 1544;
  if (taxBaseManwon <= 30000) return taxBaseManwon * 0.38 - 1994;
  if (taxBaseManwon <= 50000) return taxBaseManwon * 0.40 - 2594;
  if (taxBaseManwon <= 100000) return taxBaseManwon * 0.42 - 3594;
  return taxBaseManwon * 0.45 - 6594;
}

// 4. 1세대 1주택 부부 공동명의 양도세
export function calcOneHouseJointCgt(params: {
  sellPriceManwon: number;
  acquisitionCostManwon: number;
  holdYears: number;
  resideYears: number;
  sellYear: 2027 | 2028 | 2029;
  ratios: [number, number];
  isRegulatedArea?: boolean;
  config?: RuleConfig;
}) {
  const cfg = params.config ?? DEFAULT_RULE_CONFIG;
  const ratios = normalizeRatios(params.ratios);
  const totalGain = Math.max(0, params.sellPriceManwon - params.acquisitionCostManwon);
  if (params.sellPriceManwon <= 0 || totalGain <= 0) {
    return { totalTaxManwon: 0, deductionRatePct: 0, isTaxExemptQualified: true, steps: ['양도차익 없음'] };
  }

  const holdY = Math.floor(Math.max(0, params.holdYears));
  const resideY = Math.floor(Math.max(0, params.resideYears));
  const isRegulated = params.isRegulatedArea ?? true;
  const isTaxExemptQualified = holdY >= 2 && (!isRegulated || resideY >= 2);

  if (isTaxExemptQualified && params.sellPriceManwon <= cfg.highValueHouseThresholdManwon) {
    return { totalTaxManwon: 0, deductionRatePct: 0, isTaxExemptQualified: true, steps: ['12억 이하 1세대 1주택 비과세'] };
  }

  const taxableRatio = isTaxExemptQualified
    ? (params.sellPriceManwon - cfg.highValueHouseThresholdManwon) / params.sellPriceManwon
    : 1.0;
  const taxableTotalGain = totalGain * taxableRatio;

  let deductionRate = 0;
  let deductionCapManwon = Infinity;

  if (!isTaxExemptQualified) {
    deductionRate = holdY >= 3 ? Math.min(30, holdY * 2) / 100 : 0;
  } else if (params.sellYear === 2027) {
    if (holdY >= 3 && resideY >= 2) deductionRate = (Math.min(40, holdY * 4) + Math.min(40, resideY * 4)) / 100;
    else if (holdY >= 3) deductionRate = Math.min(30, holdY * 2) / 100;
  } else if (params.sellYear === 2028) {
    deductionCapManwon = 200000;
    if (holdY >= 3 && resideY >= 2) deductionRate = (Math.min(60, resideY * 6) + Math.min(20, holdY * 2)) / 100;
    else if (holdY >= 3) deductionRate = Math.min(15, holdY * 1) / 100;
  } else {
    deductionCapManwon = 100000;
    if (resideY >= 2) deductionRate = Math.min(80, resideY * 8) / 100;
  }

  const basicDeductionPerPerson =
    cfg.enableLongResideBasicDeductionSpecial && isTaxExemptQualified && resideY >= 10 && params.sellPriceManwon <= 300000
      ? 2500
      : 250;

  let totalTax = 0;
  const steps: string[] = [
    `적용 연도: ${params.sellYear}년 (${isTaxExemptQualified ? '1주택 12억 초과 안분' : '2년 보유·거주 미충족 일반과세'})`,
    `총 양도차익: ${Math.round(totalGain).toLocaleString()}만원 / 과세 양도차익: ${Math.round(taxableTotalGain).toLocaleString()}만원`,
    `장기보유·거주 공제율: ${Math.round(deductionRate * 100)}% (인별 기본공제 ${basicDeductionPerPerson.toLocaleString()}만원)`,
  ];

  ratios.forEach((ratio, idx) => {
    const shareGain = taxableTotalGain * ratio;
    const personCap = cfg.lthdCapPerHousehold ? deductionCapManwon * ratio : deductionCapManwon;
    const cappedDeduction = Math.min(shareGain * deductionRate, personCap);
    const taxBase = Math.max(0, shareGain - cappedDeduction - basicDeductionPerPerson);
    const personTotal = calcProgressiveIncomeTax(taxBase) * 1.1;
    totalTax += personTotal;
    steps.push(
      `공동명의자 ${idx === 0 ? 'A' : 'B'}(지분 ${Math.round(ratio * 100)}%): 과세표준 ${Math.round(taxBase).toLocaleString()}만원 / 세액 ${Math.round(personTotal).toLocaleString()}만원`
    );
  });

  return {
    totalTaxManwon: Math.round(totalTax),
    deductionRatePct: Math.round(deductionRate * 100),
    isTaxExemptQualified,
    steps,
  };
}

// 5. 2027년 개편 종부세
function calcComprehensiveTaxBracket(taxBaseManwon: number): number {
  if (taxBaseManwon <= 0) return 0;
  if (taxBaseManwon <= 30000) return taxBaseManwon * 0.005;
  if (taxBaseManwon <= 60000) return taxBaseManwon * 0.007 - 60;
  if (taxBaseManwon <= 120000) return taxBaseManwon * 0.013 - 420;
  if (taxBaseManwon <= 250000) return taxBaseManwon * 0.015 - 660;
  return taxBaseManwon * 0.02 - 1910;
}

export function calcComprehensiveHoldingTax2027(params: {
  publicPriceManwon: number;
  ratios: [number, number];
  isResiding: boolean;
  creditRatePct?: number;
  config?: RuleConfig;
}) {
  const cfg = params.config ?? DEFAULT_RULE_CONFIG;
  const ratios = normalizeRatios(params.ratios);
  const fmRatio = cfg.comprehensiveTaxFairMarketRatioPct / 100;

  const perPersonDed = cfg.comprehensiveTaxJointPerPersonDeductionManwon;
  const jointSeparateTax = ratios.reduce((sum, ratio) => {
    const base = Math.max(0, (params.publicPriceManwon * ratio - perPersonDed) * fmRatio);
    return sum + calcComprehensiveTaxBracket(base) * 1.2;
  }, 0);

  const singleDed = params.isResiding
    ? cfg.comprehensiveTaxSingleResideDeductionManwon
    : cfg.comprehensiveTaxSingleNonResideDeductionManwon;
  const singleBase = Math.max(0, (params.publicPriceManwon - singleDed) * fmRatio);
  const rawSingleComp = calcComprehensiveTaxBracket(singleBase);
  const creditAmt = Math.min(rawSingleComp * ((params.creditRatePct ?? 0) / 100), cfg.comprehensiveTaxCreditCapManwon);
  const singleSpecialTax = Math.max(0, rawSingleComp - creditAmt) * 1.2;

  const optimalMethod = jointSeparateTax <= singleSpecialTax ? 'JOINT_SEPARATE' : 'SINGLE_HOUSE_SPECIAL';
  return {
    optimalMethod,
    optimalTotalManwon: Math.round(Math.min(jointSeparateTax, singleSpecialTax)),
    jointSeparateManwon: Math.round(jointSeparateTax),
    singleSpecialManwon: Math.round(singleSpecialTax),
    basis: `2027년 개편 종부세 (공정시장가액비율 ${cfg.comprehensiveTaxFairMarketRatioPct}%, 1주택 공제 ${singleDed.toLocaleString()}만원, 농특세 20% 포함)`,
  };
}

// 6. 해외주식 양도세
export function calcOverseasStockCgt(
  evalManwon: number,
  costManwon: number,
  accountCount: 1 | 2,
  splitAcrossYears = false
) {
  const gain = Math.max(0, evalManwon - costManwon);
  const singleDed = 250 * accountCount;
  const splitDed = singleDed * 2;
  const singleYearTaxManwon = Math.round(Math.max(0, gain - singleDed) * 0.22);
  const splitYearTaxManwon = Math.round(Math.max(0, gain - splitDed) * 0.22);
  const appliedTaxManwon = splitAcrossYears ? splitYearTaxManwon : singleYearTaxManwon;

  return {
    totalTaxManwon: appliedTaxManwon,
    singleYearTaxManwon,
    splitYearTaxManwon,
    taxSavedByYearSplitManwon: singleYearTaxManwon - splitYearTaxManwon,
    netProceedsManwon: Math.max(0, evalManwon - appliedTaxManwon),
    basis: `소득세법 제103·104조 (실현이익 ${gain.toLocaleString()}만원 - 공제 ${(splitAcrossYears ? splitDed : singleDed).toLocaleString()}만원) × 22%`,
  };
}

// 7. 심사 시가 기준 주담대 상한
export function calcMortgageLimitByAssessedPrice(kbAssessedPriceManwon: number): number {
  if (kbAssessedPriceManwon <= 0) return 0;
  if (kbAssessedPriceManwon <= 150000) return 60000;
  if (kbAssessedPriceManwon <= 250000) return 40000;
  return 20000;
}

function calcMonthlyEqualPayment(principalManwon: number, annualRatePct: number, months: number): number {
  if (principalManwon <= 0 || months <= 0) return 0;
  const safeRate = Math.max(0, annualRatePct);
  const r = safeRate / 100 / 12;
  return r === 0 ? principalManwon / months : (principalManwon * r * Math.pow(1 + r, months)) / (Math.pow(1 + r, months) - 1);
}

function calcCreditAnnualDsr(creditManwon: number, creditRatePct: number, creditType: CreditRepaymentType): number {
  if (creditManwon <= 0) return 0;
  const safeRate = Math.max(0, creditRatePct);
  return creditType === 'AMORTIZED_5Y'
    ? calcMonthlyEqualPayment(creditManwon, safeRate, 60) * 12
    : creditManwon / 5 + creditManwon * (safeRate / 100);
}

function calcCreditMonthlyActual(creditManwon: number, creditRatePct: number, creditType: CreditRepaymentType): number {
  if (creditManwon <= 0) return 0;
  const safeRate = Math.max(0, creditRatePct);
  return creditType === 'AMORTIZED_5Y'
    ? calcMonthlyEqualPayment(creditManwon, safeRate, 60)
    : (creditManwon * (safeRate / 100)) / 12;
}

// 8. 스트레스 DSR 3단계 + 2027 Q1 고위험 주담대 판정
export function calcStressDsr(params: {
  annualIncomeManwon: number;
  mortgageManwon: number;
  mortgageRatePct: number;
  interestType: InterestType;
  creditManwon: number;
  creditRatePct: number;
  creditType: CreditRepaymentType;
  config?: RuleConfig;
}) {
  const cfg = params.config ?? DEFAULT_RULE_CONFIG;
  const stressFactor = params.interestType === 'PERIODIC_5Y' ? 0.4 : params.interestType === 'MIXED_5Y' ? 0.8 : 1.0;
  const stressRatePct = Math.max(0, params.mortgageRatePct) + cfg.stressBaseRatePct * stressFactor;

  const actualMortgageMonthly = calcMonthlyEqualPayment(params.mortgageManwon, params.mortgageRatePct, 360);
  const dsrMortgageAnnual = calcMonthlyEqualPayment(params.mortgageManwon, stressRatePct, 360) * 12;
  const actualCreditMonthly = calcCreditMonthlyActual(params.creditManwon, params.creditRatePct, params.creditType);
  const dsrCreditAnnual = calcCreditAnnualDsr(params.creditManwon, params.creditRatePct, params.creditType);

  const totalDsrAnnual = dsrMortgageAnnual + dsrCreditAnnual;
  const dsrPct = params.annualIncomeManwon > 0 ? (totalDsrAnnual / params.annualIncomeManwon) * 100 : totalDsrAnnual > 0 ? 999 : 0;
  const highRiskWeightTriggered =
    params.mortgageManwon > cfg.highRiskWeightLoanThresholdManwon && dsrPct > cfg.highRiskWeightDsrThresholdPct;

  return {
    actualMonthlyTotalManwon: Math.round(actualMortgageMonthly + actualCreditMonthly),
    dsrAnnualTotalManwon: Math.round(totalDsrAnnual),
    dsrPct: Number(dsrPct.toFixed(1)),
    passesBank40: dsrPct <= cfg.dsrBankLimitPct,
    highRiskWeightTriggered,
    stressRatePct: Number(stressRatePct.toFixed(2)),
  };
}

// 9. 목표 DSR 이내 최대 주담대 원금 역산
export function calcMaxMortgageByDsr(params: {
  annualIncomeManwon: number;
  dsrLimitPct?: number;
  mortgageRatePct: number;
  interestType: InterestType;
  creditManwon: number;
  creditRatePct: number;
  creditType: CreditRepaymentType;
  config?: RuleConfig;
}): number {
  const cfg = params.config ?? DEFAULT_RULE_CONFIG;
  if (params.annualIncomeManwon <= 0) return 0;
  const limitPct = params.dsrLimitPct ?? cfg.dsrBankLimitPct;
  const stressFactor = params.interestType === 'PERIODIC_5Y' ? 0.4 : params.interestType === 'MIXED_5Y' ? 0.8 : 1.0;
  const stressRatePct = Math.max(0, params.mortgageRatePct) + cfg.stressBaseRatePct * stressFactor;

  const remainingAnnualDsr =
    params.annualIncomeManwon * (limitPct / 100) -
    calcCreditAnnualDsr(params.creditManwon, params.creditRatePct, params.creditType);
  if (remainingAnnualDsr <= 0) return 0;

  const unitAnnualDsr = calcMonthlyEqualPayment(1, stressRatePct, 360) * 12;
  return Math.max(0, Math.floor(remainingAnnualDsr / unitAnnualDsr));
}

// 10. 부부 차주별 3안 대출 한도 최적화 비교
export interface BorrowerStrategyResult {
  strategy: BorrowerStrategyType;
  label: string;
  maxMortgageManwon: number;
  usableHusbandCreditManwon: number;
  usableWifeCreditManwon: number;
  totalLoanCapacityManwon: number;
  mortgageBorrowerDsrPct: number;
  coSpouseCreditDsrPct: number;
  actualMonthlyTotalManwon: number;
  highRiskWeightTriggered: boolean;
  creditOver100mWarning: boolean;
  passesAllDsr: boolean;
}

export function compareCoupleLoanStrategies(params: {
  kbAssessedPriceManwon: number;
  husbandIncomeManwon: number;
  wifeIncomeManwon: number;
  husbandPlannedCreditManwon: number;
  wifePlannedCreditManwon: number;
  mortgageRatePct: number;
  interestType: InterestType;
  creditRatePct: number;
  creditType: CreditRepaymentType;
  config?: RuleConfig;
}) {
  const cfg = params.config ?? DEFAULT_RULE_CONFIG;
  const assessedCap = calcMortgageLimitByAssessedPrice(params.kbAssessedPriceManwon);

  const clampCreditByDsr = (incomeManwon: number, plannedCreditManwon: number) => {
    if (incomeManwon <= 0 || plannedCreditManwon <= 0) return 0;
    const unitCreditAnnual = calcCreditAnnualDsr(1, params.creditRatePct, params.creditType);
    return Math.min(plannedCreditManwon, Math.floor((incomeManwon * (cfg.dsrBankLimitPct / 100)) / unitCreditAnnual));
  };

  // 개인 신용대출은 소득합산 주담대 시에도 각자 본인 소득 DSR 40% 이내로 1차 제한
  const hCredit = clampCreditByDsr(params.husbandIncomeManwon, params.husbandPlannedCreditManwon);
  const wCredit = clampCreditByDsr(params.wifeIncomeManwon, params.wifePlannedCreditManwon);

  const hSoloMaxMortgage = Math.min(
    assessedCap,
    calcMaxMortgageByDsr({ annualIncomeManwon: params.husbandIncomeManwon, mortgageRatePct: params.mortgageRatePct, interestType: params.interestType, creditManwon: hCredit, creditRatePct: params.creditRatePct, creditType: params.creditType, config: cfg })
  );
  const hSoloDsr = calcStressDsr({ annualIncomeManwon: params.husbandIncomeManwon, mortgageManwon: hSoloMaxMortgage, mortgageRatePct: params.mortgageRatePct, interestType: params.interestType, creditManwon: hCredit, creditRatePct: params.creditRatePct, creditType: params.creditType, config: cfg });
  const hSoloWifeDsr = calcStressDsr({ annualIncomeManwon: params.wifeIncomeManwon, mortgageManwon: 0, mortgageRatePct: params.mortgageRatePct, interestType: params.interestType, creditManwon: wCredit, creditRatePct: params.creditRatePct, creditType: params.creditType, config: cfg });

  const wSoloMaxMortgage = Math.min(
    assessedCap,
    calcMaxMortgageByDsr({ annualIncomeManwon: params.wifeIncomeManwon, mortgageRatePct: params.mortgageRatePct, interestType: params.interestType, creditManwon: wCredit, creditRatePct: params.creditRatePct, creditType: params.creditType, config: cfg })
  );
  const wSoloDsr = calcStressDsr({ annualIncomeManwon: params.wifeIncomeManwon, mortgageManwon: wSoloMaxMortgage, mortgageRatePct: params.mortgageRatePct, interestType: params.interestType, creditManwon: wCredit, creditRatePct: params.creditRatePct, creditType: params.creditType, config: cfg });
  const wSoloHusbandDsr = calcStressDsr({ annualIncomeManwon: params.husbandIncomeManwon, mortgageManwon: 0, mortgageRatePct: params.mortgageRatePct, interestType: params.interestType, creditManwon: hCredit, creditRatePct: params.creditRatePct, creditType: params.creditType, config: cfg });

  const combinedIncome = params.husbandIncomeManwon + params.wifeIncomeManwon;
  const combinedUsableCredit = hCredit + wCredit;
  const combMaxMortgage = Math.min(
    assessedCap,
    calcMaxMortgageByDsr({ annualIncomeManwon: combinedIncome, mortgageRatePct: params.mortgageRatePct, interestType: params.interestType, creditManwon: combinedUsableCredit, creditRatePct: params.creditRatePct, creditType: params.creditType, config: cfg })
  );
  const combDsr = calcStressDsr({ annualIncomeManwon: combinedIncome, mortgageManwon: combMaxMortgage, mortgageRatePct: params.mortgageRatePct, interestType: params.interestType, creditManwon: combinedUsableCredit, creditRatePct: params.creditRatePct, creditType: params.creditType, config: cfg });

  const creditOver =
    hCredit > cfg.creditLoanPurchaseRestrictionManwon || wCredit > cfg.creditLoanPurchaseRestrictionManwon;

  const strategies: BorrowerStrategyResult[] = [
    {
      strategy: 'HUSBAND_SOLO',
      label: '배우자 A 단독 주담대 + 각자 신용',
      maxMortgageManwon: hSoloMaxMortgage,
      usableHusbandCreditManwon: hCredit,
      usableWifeCreditManwon: wCredit,
      totalLoanCapacityManwon: hSoloMaxMortgage + combinedUsableCredit,
      mortgageBorrowerDsrPct: hSoloDsr.dsrPct,
      coSpouseCreditDsrPct: hSoloWifeDsr.dsrPct,
      actualMonthlyTotalManwon: hSoloDsr.actualMonthlyTotalManwon + hSoloWifeDsr.actualMonthlyTotalManwon,
      highRiskWeightTriggered: hSoloDsr.highRiskWeightTriggered,
      creditOver100mWarning: creditOver,
      passesAllDsr: hSoloDsr.passesBank40 && hSoloWifeDsr.passesBank40,
    },
    {
      strategy: 'WIFE_SOLO',
      label: '배우자 B 단독 주담대 + 각자 신용',
      maxMortgageManwon: wSoloMaxMortgage,
      usableHusbandCreditManwon: hCredit,
      usableWifeCreditManwon: wCredit,
      totalLoanCapacityManwon: wSoloMaxMortgage + combinedUsableCredit,
      mortgageBorrowerDsrPct: wSoloDsr.dsrPct,
      coSpouseCreditDsrPct: wSoloHusbandDsr.dsrPct,
      actualMonthlyTotalManwon: wSoloDsr.actualMonthlyTotalManwon + wSoloHusbandDsr.actualMonthlyTotalManwon,
      highRiskWeightTriggered: wSoloDsr.highRiskWeightTriggered,
      creditOver100mWarning: creditOver,
      passesAllDsr: wSoloDsr.passesBank40 && wSoloHusbandDsr.passesBank40,
    },
    {
      strategy: 'COUPLE_COMBINED',
      label: '부부 소득합산 공동 주담대',
      maxMortgageManwon: combMaxMortgage,
      usableHusbandCreditManwon: hCredit,
      usableWifeCreditManwon: wCredit,
      totalLoanCapacityManwon: combMaxMortgage + combinedUsableCredit,
      mortgageBorrowerDsrPct: combDsr.dsrPct,
      coSpouseCreditDsrPct: 0,
      actualMonthlyTotalManwon: combDsr.actualMonthlyTotalManwon,
      highRiskWeightTriggered: combDsr.highRiskWeightTriggered,
      creditOver100mWarning: creditOver,
      passesAllDsr: combDsr.passesBank40,
    },
  ];

  const sorted = [...strategies].sort((a, b) => {
    if (a.passesAllDsr !== b.passesAllDsr) return a.passesAllDsr ? -1 : 1;
    if (b.totalLoanCapacityManwon !== a.totalLoanCapacityManwon) return b.totalLoanCapacityManwon - a.totalLoanCapacityManwon;
    if (a.highRiskWeightTriggered !== b.highRiskWeightTriggered) return a.highRiskWeightTriggered ? 1 : -1;
    return a.mortgageBorrowerDsrPct - b.mortgageBorrowerDsrPct;
  });

  return { assessedPriceCapManwon: assessedCap, strategies, recommended: sorted[0] };
}

// 11. 현실 부대비용·세금 유보금 통합 실전 진입 판정
export function evaluateUpgradeAffordability(params: {
  godeokSellPriceManwon: number;
  existingMortgageManwon: number;
  houseAcquisitionManwon: number;
  houseHoldYears: number;
  houseResideYears: number;
  plannedSellYear: 2027 | 2028 | 2029;
  jointOwnershipRatio: [number, number];
  cashManwon: number;
  overseasStockEvalManwon: number;
  overseasStockCostManwon: number;
  overseasStockSplitAccounts: boolean;
  overseasStockSplitYears: boolean;
  targetBuyPriceManwon: number;
  targetKbAssessedPriceManwon: number;
  targetExclusiveAreaM2: number;
  targetOccupancyStatus: OccupancyStatus;
  customSellBrokerageRatePct?: number | null;
  customBuyBrokerageRatePct?: number | null;
  registrationReserveManwon?: number | null;
  movingAndStorageManwon: number;
  interiorReserveManwon: number;
  husbandIncomeManwon: number;
  wifeIncomeManwon: number;
  husbandPlannedCreditManwon: number;
  wifePlannedCreditManwon: number;
  mortgageRatePct: number;
  interestType: InterestType;
  creditRatePct: number;
  creditType: CreditRepaymentType;
  config?: RuleConfig;
}) {
  const cfg = params.config ?? DEFAULT_RULE_CONFIG;
  const effectiveKbAssessedManwon =
    params.targetKbAssessedPriceManwon > 0 ? params.targetKbAssessedPriceManwon : params.targetBuyPriceManwon;

  const coupleLoans = compareCoupleLoanStrategies({
    kbAssessedPriceManwon: effectiveKbAssessedManwon,
    husbandIncomeManwon: params.husbandIncomeManwon,
    wifeIncomeManwon: params.wifeIncomeManwon,
    husbandPlannedCreditManwon: params.husbandPlannedCreditManwon,
    wifePlannedCreditManwon: params.wifePlannedCreditManwon,
    mortgageRatePct: params.mortgageRatePct,
    interestType: params.interestType,
    creditRatePct: params.creditRatePct,
    creditType: params.creditType,
    config: cfg,
  });

  if (params.targetBuyPriceManwon <= 0) {
    return {
      verdict: 'CONDITIONAL' as AffordabilityVerdict,
      priceGapManwon: 0,
      totalRequiredManwon: 0,
      incidentalTotalManwon: 0,
      breakdown: {
        acqTaxManwon: 0, godeokCgtManwon: 0, stockCgtManwon: 0,
        sellBrokerageManwon: 0, buyBrokerageManwon: 0, registrationFeeManwon: 0,
        movingAndStorageManwon: 0, interiorReserveManwon: 0,
      },
      coreAvailableManwon: 0,
      maxAvailableManwon: 0,
      surplusOrShortfallManwon: 0,
      neededLoanManwon: 0,
      usedMortgageManwon: 0,
      usedCreditManwon: 0,
      actualMonthlyPaymentManwon: 0,
      deferredTaxReserveManwon: 0,
      optimalBorrowerStrategy: coupleLoans.recommended,
      allBorrowerStrategies: coupleLoans.strategies,
      cliffWarning25B: false,
      reasons: ['매수 대상 시세 수신 대기 또는 미입력 상태'],
    };
  }

  const godeokCgt = calcOneHouseJointCgt({
    sellPriceManwon: params.godeokSellPriceManwon,
    acquisitionCostManwon: params.houseAcquisitionManwon,
    holdYears: params.houseHoldYears,
    resideYears: params.houseResideYears,
    sellYear: params.plannedSellYear,
    ratios: params.jointOwnershipRatio,
    config: cfg,
  });
  const acqTax = calcAcquisitionTax(params.targetBuyPriceManwon, params.targetExclusiveAreaM2);
  const sellBrokerage = calcBrokerageFee({ priceManwon: params.godeokSellPriceManwon, customRatePct: params.customSellBrokerageRatePct, includeVat: cfg.includeBrokerageVat });
  const buyBrokerage = calcBrokerageFee({ priceManwon: params.targetBuyPriceManwon, customRatePct: params.customBuyBrokerageRatePct, includeVat: cfg.includeBrokerageVat });
  const registrationFeeManwon =
    params.registrationReserveManwon != null
      ? params.registrationReserveManwon
      : Math.round(params.targetBuyPriceManwon * (cfg.defaultRegistrationFeeRatePct / 100));
  const stockCgt = calcOverseasStockCgt(
    params.overseasStockEvalManwon,
    params.overseasStockCostManwon,
    params.overseasStockSplitAccounts ? 2 : 1,
    params.overseasStockSplitYears
  );

  const incidentalTotalManwon =
    acqTax.totalManwon + sellBrokerage.totalManwon + buyBrokerage.totalManwon +
    registrationFeeManwon + params.movingAndStorageManwon + params.interiorReserveManwon;
  const totalRequiredManwon = params.targetBuyPriceManwon + incidentalTotalManwon;
  const netGodeokEquityManwon =
    params.godeokSellPriceManwon > 0
      ? params.godeokSellPriceManwon - params.existingMortgageManwon - godeokCgt.totalTaxManwon
      : 0;

  const bestLoan = coupleLoans.recommended;
  const zeroCreditMaxMortgage = Math.min(
    coupleLoans.assessedPriceCapManwon,
    calcMaxMortgageByDsr({
      annualIncomeManwon: params.husbandIncomeManwon + params.wifeIncomeManwon,
      mortgageRatePct: params.mortgageRatePct,
      interestType: params.interestType,
      creditManwon: 0,
      creditRatePct: params.creditRatePct,
      creditType: params.creditType,
      config: cfg,
    })
  );

  const coreAvailableManwon = netGodeokEquityManwon + params.cashManwon + zeroCreditMaxMortgage;
  const maxAvailableManwon =
    netGodeokEquityManwon + params.cashManwon + stockCgt.netProceedsManwon + bestLoan.totalLoanCapacityManwon;
  const surplusOrShortfallManwon = maxAvailableManwon - totalRequiredManwon;
  const coreSurplusOrShortfallManwon = coreAvailableManwon - totalRequiredManwon;

  const cashBeforeLoan = netGodeokEquityManwon + params.cashManwon + stockCgt.netProceedsManwon;
  const neededLoanManwon = Math.max(0, totalRequiredManwon - cashBeforeLoan);
  const usedMortgageManwon = Math.min(bestLoan.maxMortgageManwon, neededLoanManwon);
  const usedCreditManwon = Math.min(
    bestLoan.usableHusbandCreditManwon + bestLoan.usableWifeCreditManwon,
    Math.max(0, neededLoanManwon - usedMortgageManwon)
  );
  const actualMonthlyPaymentManwon = Math.round(
    calcMonthlyEqualPayment(usedMortgageManwon, params.mortgageRatePct, 360) +
      calcCreditMonthlyActual(usedCreditManwon, params.creditRatePct, params.creditType)
  );

  const reasons: string[] = [];
  let verdict: AffordabilityVerdict = 'PASS';

  if (params.targetOccupancyStatus === 'TENANT_BLOCKED') {
    verdict = 'FAIL';
    reasons.push('토지거래허가구역 전세 승계 매물로 실거주 진입 불가');
  } else if (surplusOrShortfallManwon < 0) {
    verdict = 'FAIL';
    reasons.push(`최대 가용자금 동원 시에도 ${Math.abs(surplusOrShortfallManwon).toLocaleString()}만원 부족`);
  } else if (coreSurplusOrShortfallManwon < 0 || bestLoan.highRiskWeightTriggered || bestLoan.creditOver100mWarning) {
    verdict = 'CONDITIONAL';
    if (coreSurplusOrShortfallManwon < 0) reasons.push('해외주식 매도 또는 신용대출 병행 시 자금 충족');
    if (bestLoan.highRiskWeightTriggered) reasons.push('주담대 4억 초과 및 DSR 35% 초과 고위험 금리 가산 주의');
    if (bestLoan.creditOver100mWarning) reasons.push('차주별 신용대출 1억 초과로 주택구입 제한 약정 확인 필수');
  } else {
    verdict = 'PASS';
    reasons.push('해외주식 매도 및 신용대출 없이 보유 현금과 안정 주담대만으로 진입 가능');
  }

  return {
    verdict,
    priceGapManwon: params.targetBuyPriceManwon - params.godeokSellPriceManwon,
    totalRequiredManwon,
    incidentalTotalManwon,
    breakdown: {
      acqTaxManwon: acqTax.totalManwon,
      godeokCgtManwon: godeokCgt.totalTaxManwon,
      stockCgtManwon: stockCgt.totalTaxManwon,
      sellBrokerageManwon: sellBrokerage.totalManwon,
      buyBrokerageManwon: buyBrokerage.totalManwon,
      registrationFeeManwon,
      movingAndStorageManwon: params.movingAndStorageManwon,
      interiorReserveManwon: params.interiorReserveManwon,
    },
    coreAvailableManwon,
    maxAvailableManwon,
    surplusOrShortfallManwon,
    neededLoanManwon,
    usedMortgageManwon,
    usedCreditManwon,
    actualMonthlyPaymentManwon,
    deferredTaxReserveManwon:
      godeokCgt.totalTaxManwon +
      (usedCreditManwon > 0 || coreSurplusOrShortfallManwon < 0 ? stockCgt.totalTaxManwon : 0),
    optimalBorrowerStrategy: bestLoan,
    allBorrowerStrategies: coupleLoans.strategies,
    cliffWarning25B: effectiveKbAssessedManwon > 250000,
    reasons,
  };
}
```

---

## 3. Golden Test Vectors 11종 (2027년 기준 엔진 내부 산식 대조 · 외부 공식 검증 시점 미정)

`src/engine/goldenTests.ts`는 아래 11종을 실행해 구현 일치 여부를 확인합니다(외부 세법 검증은 추후 2027년 시행령 확정 시점에 별도 대조).

| ID | 입력 조건 | TypeScript & Python `Decimal` 오라클 일치 출력 | 검증 목적 |
| --- | --- | --- | --- |
| **T-01** | `priceManwon: 260000`, `exclusiveAreaM2: 84` | `8,580`만 원 (`3.3%`) | 85㎡ 이하 농특세 비과세 |
| **T-02** | `priceManwon: 290000`, `exclusiveAreaM2: 95` | `10,150`만 원 (`3.5%`) | 85㎡ 초과 농특세 0.2% 가산 |
| **T-03** | 매도 `190,000`, 취득 `110,000`, 보유 6·거주 6, `[0.5, 0.5]`, `2027` | 합산 `2,647`만 원 (공제 `48%`) | 12억 안분·지분 분할·누진세율 |
| **T-04** | 매도 `250,000`, 취득 `110,000`, 보유 10·거주 4, `[0.5, 0.5]`, `2027/2028/2029` | `8,794` / `12,445` / `16,097`만 원 | 장기보유→장기거주 단계 개편 |
| **T-05** | `kbAssessedPriceManwon`: `250000` vs `250100` | `40,000`만 원 → `20,000`만 원 | 25억 주담대 절벽 경계 |
| **T-06** | 주담대 `20,000`(5.0%, `PERIODIC_5Y`) + 신용 `20,000`(6.0%, `INTEREST_ONLY`), 소득 `20,000` | 월 `207`만, DSR `33.3%`, `highRisk: false` | 스트레스 금리(+1.2%p)·마통 5년 환산 |
| **T-07** | 주담대 `40,100`(5.0%, `PERIODIC_5Y`) + 신용 `10,000`(6.0%, `INTEREST_ONLY`), 소득 `14,500` | 월 `265`만, DSR `38.3%`, `highRisk: true` | 2027 Q1 고위험 위험가중치 3배 |
| **T-08** | 공시가격 `180,000`, `[0.5, 0.5]`, `creditRatePct: 0`, `isResiding: true` vs `false` | 실거주 각자 `0` vs 특례 `168` / 비거주 각자 `0` vs 특례 `479` | 2027 종부세 실거주 14억·비거주 9억 |
| **T-09** | 매도 `190,000`(상한 0.7%) vs 매수 `250,000`(협의 0.4%), `includeVat: true` | 매도 복비 `1,463`만, 매수 복비 `1,100`만 | 서울시 상한 및 협의 중개보수·부가세 |
| **T-10** | 시가 `240,000`, 소득 `11,000`/`7,000`, 신용 `5,000`/`10,000`, `4.5% PERIODIC_5Y` / `5.5% INTEREST_ONLY` | A단독·합산 `55,000` vs B단독 `18,589` → `COUPLE_COMBINED`(`36.7%`) | 부부 차주별 3안 대출 한도 역산 비교 |
| **T-11** | 아래 `T11_COMMON` 기준 포레온 59㎡(`215,000`, 인테리어 `2,000`) vs 84㎡(`255,000`, 인테리어 `3,000`) | 59㎡: `CONDITIONAL`(`+21,849`만, 월 `158`만, 세금유보 `3,758`만) / 84㎡: `FAIL`(25억 절벽, `-40,747`만) | 현실 부대비용·세금유보 통합 진입 판정 |

```typescript
// T-11 정확한 공통 입력 객체 (신용대출 합계 5,000 + 8,000 = 13,000만 주의)
export const T11_COMMON = {
  godeokSellPriceManwon: 185000,
  existingMortgageManwon: 30000,
  houseAcquisitionManwon: 110000,
  houseHoldYears: 6,
  houseResideYears: 6,
  plannedSellYear: 2027 as const,
  jointOwnershipRatio: [0.5, 0.5] as [number, number],
  cashManwon: 25000,
  overseasStockEvalManwon: 20000,
  overseasStockCostManwon: 12000,
  overseasStockSplitAccounts: true,
  overseasStockSplitYears: true,
  targetOccupancyStatus: 'VACANT' as const,
  customSellBrokerageRatePct: 0.4,
  customBuyBrokerageRatePct: 0.4,
  registrationReserveManwon: null,
  movingAndStorageManwon: 1000,
  husbandIncomeManwon: 11000,
  wifeIncomeManwon: 7000,
  husbandPlannedCreditManwon: 5000,
  wifePlannedCreditManwon: 8000,
  mortgageRatePct: 4.5,
  interestType: 'PERIODIC_5Y' as const,
  creditRatePct: 5.5,
  creditType: 'INTEREST_ONLY' as const,
};
```
