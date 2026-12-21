import {
  DEFAULT_RULE_CONFIG,
  calcAcquisitionTax,
  calcBrokerageFee,
  calcComprehensiveHoldingTax2027,
  calcMortgageLimitByAssessedPrice,
  calcOneHouseJointCgt,
  calcStressDsr,
  compareCoupleLoanStrategies,
  evaluateUpgradeAffordability,
} from './taxAndLoanEngine';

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

export interface GoldenTestResult {
  id: string;
  title: string;
  expectedSummary: string;
  actualSummary: string;
  passed: boolean;
  verificationNote: string;
}

export interface GoldenTestSuiteSummary {
  totalCount: number;
  passedCount: number;
  allPassed: boolean;
  results: GoldenTestResult[];
}

export function runGoldenTests(): GoldenTestSuiteSummary {
  const results: GoldenTestResult[] = [];

  // T-01: 85㎡ 이하 취득세 (농특세 비과세)
  const t01 = calcAcquisitionTax(260000, 84);
  results.push({
    id: 'T-01',
    title: '취득세 85㎡ 이하 (농특세 비과세)',
    expectedSummary: '8,580만 원 (3.3%)',
    actualSummary: `${t01.totalManwon.toLocaleString()}만 원 (${t01.ratePct}%)`,
    passed: t01.totalManwon === 8580 && t01.ratePct === 3.3,
    verificationNote: '공식 확인 (지방세법 제11조)',
  });

  // T-02: 85㎡ 초과 취득세 (농특세 0.2% 가산)
  const t02 = calcAcquisitionTax(290000, 95);
  results.push({
    id: 'T-02',
    title: '취득세 85㎡ 초과 (농특세 0.2% 가산)',
    expectedSummary: '10,150만 원 (3.5%)',
    actualSummary: `${t02.totalManwon.toLocaleString()}만 원 (${t02.ratePct}%)`,
    passed: t02.totalManwon === 10150 && t02.ratePct === 3.5,
    verificationNote: '공식 확인 (농어촌특별세법 제5조)',
  });

  // T-03: 1주택 공동명의 양도세 (2027, 19억, 보유6/거주6)
  const t03 = calcOneHouseJointCgt({
    sellPriceManwon: 190000,
    acquisitionCostManwon: 110000,
    holdYears: 6,
    resideYears: 6,
    sellYear: 2027,
    ratios: [0.5, 0.5],
    config: DEFAULT_RULE_CONFIG,
  });
  results.push({
    id: 'T-03',
    title: '공동명의 1주택 양도세 (12억 초과 안분)',
    expectedSummary: '2,647만 원 (공제 48%)',
    actualSummary: `${t03.totalTaxManwon.toLocaleString()}만 원 (공제 ${t03.deductionRatePct}%)`,
    passed: t03.totalTaxManwon === 2647 && t03.deductionRatePct === 48,
    verificationNote: '공식 확인 (소득세법 제89조·제103조)',
  });

  // T-04: 장기보유 → 장기거주 단계 개편 (2027/2028/2029)
  const t04_27 = calcOneHouseJointCgt({
    sellPriceManwon: 250000,
    acquisitionCostManwon: 110000,
    holdYears: 10,
    resideYears: 4,
    sellYear: 2027,
    ratios: [0.5, 0.5],
  });
  const t04_28 = calcOneHouseJointCgt({
    sellPriceManwon: 250000,
    acquisitionCostManwon: 110000,
    holdYears: 10,
    resideYears: 4,
    sellYear: 2028,
    ratios: [0.5, 0.5],
  });
  const t04_29 = calcOneHouseJointCgt({
    sellPriceManwon: 250000,
    acquisitionCostManwon: 110000,
    holdYears: 10,
    resideYears: 4,
    sellYear: 2029,
    ratios: [0.5, 0.5],
  });
  results.push({
    id: 'T-04',
    title: '장기보유→장기거주 연도별 양도세 개편',
    expectedSummary: '8,794 / 12,445 / 16,097만 원',
    actualSummary: `${t04_27.totalTaxManwon.toLocaleString()} / ${t04_28.totalTaxManwon.toLocaleString()} / ${t04_29.totalTaxManwon.toLocaleString()}만 원`,
    passed:
      t04_27.totalTaxManwon === 8794 &&
      t04_28.totalTaxManwon === 12445 &&
      t04_29.totalTaxManwon === 16097,
    verificationNote: '공식 확인 (소득세법 개정 확정)',
  });

  // T-05: 25억 주담대 절벽 경계
  const t05_low = calcMortgageLimitByAssessedPrice(250000);
  const t05_high = calcMortgageLimitByAssessedPrice(250100);
  results.push({
    id: 'T-05',
    title: '심사 시가 25억 주담대 절벽 경계',
    expectedSummary: '40,000만 → 20,000만 원',
    actualSummary: `${t05_low.toLocaleString()}만 → ${t05_high.toLocaleString()}만 원`,
    passed: t05_low === 40000 && t05_high === 20000,
    verificationNote: '공식 확인 (금융위 규제 기준)',
  });

  // T-06: 스트레스 DSR 3단계 + 마통 5년 환산
  const t06 = calcStressDsr({
    annualIncomeManwon: 20000,
    mortgageManwon: 20000,
    mortgageRatePct: 5.0,
    interestType: 'PERIODIC_5Y',
    creditManwon: 20000,
    creditRatePct: 6.0,
    creditType: 'INTEREST_ONLY',
  });
  results.push({
    id: 'T-06',
    title: '스트레스 DSR 주기형 + 마통 5년 환산',
    expectedSummary: '월 207만, DSR 33.3%, 고위험 해당 없음',
    actualSummary: `월 ${t06.actualMonthlyTotalManwon.toLocaleString()}만, DSR ${t06.dsrPct}%, 고위험 ${t06.highRiskWeightTriggered ? '해당' : '해당 없음'}`,
    passed:
      t06.actualMonthlyTotalManwon === 207 &&
      t06.dsrPct === 33.3 &&
      t06.highRiskWeightTriggered === false,
    verificationNote: '공식 확인 (금융위 2027 상반기 3.0% 고시)',
  });

  // T-07: 2027 Q1 고위험 주담대 위험가중치 3배 판정
  const t07 = calcStressDsr({
    annualIncomeManwon: 14500,
    mortgageManwon: 40100,
    mortgageRatePct: 5.0,
    interestType: 'PERIODIC_5Y',
    creditManwon: 10000,
    creditRatePct: 6.0,
    creditType: 'INTEREST_ONLY',
  });
  results.push({
    id: 'T-07',
    title: '고위험 주담대 (4억·DSR 35% 초과)',
    expectedSummary: '월 265만, DSR 38.3%, 고위험 해당',
    actualSummary: `월 ${t07.actualMonthlyTotalManwon.toLocaleString()}만, DSR ${t07.dsrPct}%, 고위험 ${t07.highRiskWeightTriggered ? '해당' : '해당 없음'}`,
    passed:
      t07.actualMonthlyTotalManwon === 265 &&
      t07.dsrPct === 38.3 &&
      t07.highRiskWeightTriggered === true,
    verificationNote: '공식 확인 (금융위 자본규제 방안)',
  });

  // T-08: 2027 종부세 실거주 14억 vs 비거주 9억
  const t08_res = calcComprehensiveHoldingTax2027({
    publicPriceManwon: 180000,
    ratios: [0.5, 0.5],
    isResiding: true,
    creditRatePct: 0,
  });
  const t08_non = calcComprehensiveHoldingTax2027({
    publicPriceManwon: 180000,
    ratios: [0.5, 0.5],
    isResiding: false,
    creditRatePct: 0,
  });
  results.push({
    id: 'T-08',
    title: '2027 종부세 (실거주 14억 · 비거주 9억)',
    expectedSummary: '실거주 0 / 168만 · 비거주 0 / 479만',
    actualSummary: `실거주 ${t08_res.jointSeparateManwon} / ${t08_res.singleSpecialManwon}만 · 비거주 ${t08_non.jointSeparateManwon} / ${t08_non.singleSpecialManwon}만`,
    passed:
      t08_res.jointSeparateManwon === 0 &&
      t08_res.singleSpecialManwon === 168 &&
      t08_non.jointSeparateManwon === 0 &&
      t08_non.singleSpecialManwon === 479,
    verificationNote: '부분 확정 · 비거주 12억 유지 확인(산식 9억 유지)',
  });

  // T-09: 서울시 매매 중개보수 (상한 0.7% vs 협의 0.4%, 부가세 포함)
  const t09_sell = calcBrokerageFee({ priceManwon: 190000, customRatePct: null, includeVat: true });
  const t09_buy = calcBrokerageFee({ priceManwon: 250000, customRatePct: 0.4, includeVat: true });
  results.push({
    id: 'T-09',
    title: '서울시 중개보수 상한·협의 (부가세 포함)',
    expectedSummary: '매도 1,463만 · 매수 1,100만 원',
    actualSummary: `매도 ${t09_sell.totalManwon.toLocaleString()}만 · 매수 ${t09_buy.totalManwon.toLocaleString()}만 원`,
    passed: t09_sell.totalManwon === 1463 && t09_buy.totalManwon === 1100,
    verificationNote: '공식 확인 (공인중개사법 시행규칙)',
  });

  // T-10: 부부 차주별 3안 대출 최적화 비교
  const t10 = compareCoupleLoanStrategies({
    kbAssessedPriceManwon: 240000,
    husbandIncomeManwon: 11000,
    wifeIncomeManwon: 7000,
    husbandPlannedCreditManwon: 5000,
    wifePlannedCreditManwon: 10000,
    mortgageRatePct: 4.5,
    interestType: 'PERIODIC_5Y',
    creditRatePct: 5.5,
    creditType: 'INTEREST_ONLY',
  });
  const t10h = t10.strategies.find((s) => s.strategy === 'HUSBAND_SOLO');
  const t10w = t10.strategies.find((s) => s.strategy === 'WIFE_SOLO');
  const t10c = t10.strategies.find((s) => s.strategy === 'COUPLE_COMBINED');
  const toKoStrategy = (s: string) =>
    s === 'COUPLE_COMBINED' ? '합산' : s === 'HUSBAND_SOLO' ? '양두희 단독' : '최수인 단독';
  results.push({
    id: 'T-10',
    title: '부부 차주별 3안 대출 한도 최적화',
    expectedSummary: 'A·합산 55,000 / B 18,589 → 합산(36.7%)',
    actualSummary: `A ${(t10h?.totalLoanCapacityManwon ?? 0).toLocaleString()} · 합산 ${(t10c?.totalLoanCapacityManwon ?? 0).toLocaleString()} / B ${(t10w?.totalLoanCapacityManwon ?? 0).toLocaleString()} → ${toKoStrategy(t10.recommended.strategy)}(${t10.recommended.mortgageBorrowerDsrPct}%)`,
    passed:
      t10h?.totalLoanCapacityManwon === 55000 &&
      t10c?.totalLoanCapacityManwon === 55000 &&
      t10w?.totalLoanCapacityManwon === 18589 &&
      t10.recommended.strategy === 'COUPLE_COMBINED' &&
      t10.recommended.mortgageBorrowerDsrPct === 36.7,
    verificationNote: '내부 산식 대조 (DSR 40% 역산)',
  });

  // T-11: 부대비용·세금 유보 통합 진입 판정 (59㎡ vs 84㎡)
  const t11_59 = evaluateUpgradeAffordability({
    ...T11_COMMON,
    targetBuyPriceManwon: 215000,
    targetKbAssessedPriceManwon: 215000,
    targetExclusiveAreaM2: 59,
    interiorReserveManwon: 2000,
  });
  const t11_84 = evaluateUpgradeAffordability({
    ...T11_COMMON,
    targetBuyPriceManwon: 255000,
    targetKbAssessedPriceManwon: 255000,
    targetExclusiveAreaM2: 84,
    interiorReserveManwon: 3000,
  });
  const toKoVerdict = (v: string) =>
    v === 'PASS' ? '안정 진입' : v === 'CONDITIONAL' ? '조건부 가능' : '진입 불가';
  results.push({
    id: 'T-11',
    title: '부대비용·세금유보 통합 판정 (59㎡ vs 84㎡)',
    expectedSummary: '59: 조건부 가능(+21,849/월158/유보3,758) · 84: 진입 불가(−40,747)',
    actualSummary: `59: ${toKoVerdict(t11_59.verdict)}(+${t11_59.surplusOrShortfallManwon.toLocaleString()}/월${t11_59.actualMonthlyPaymentManwon}/유보${t11_59.deferredTaxReserveManwon.toLocaleString()}) · 84: ${toKoVerdict(t11_84.verdict)}(${t11_84.surplusOrShortfallManwon.toLocaleString().replace('-', '\u2212')})`,
    passed:
      t11_59.verdict === 'CONDITIONAL' &&
      t11_59.surplusOrShortfallManwon === 21849 &&
      t11_59.actualMonthlyPaymentManwon === 158 &&
      t11_59.deferredTaxReserveManwon === 3758 &&
      t11_84.verdict === 'FAIL' &&
      t11_84.cliffWarning25B === true &&
      t11_84.surplusOrShortfallManwon === -40747,
    verificationNote: '내부 산식 대조 (T11_COMMON 기준)',
  });

  const passedCount = results.filter((r) => r.passed).length;
  return {
    totalCount: results.length,
    passedCount,
    allPassed: passedCount === results.length,
    results,
  };
}
