import test from 'node:test';
import assert from 'node:assert/strict';
import { runGoldenTests } from './goldenTests';
import {
  DEFAULT_RULE_CONFIG,
  compareCoupleLoanStrategies,
  evaluateUpgradeAffordability,
  normalizeRatios,
} from './taxAndLoanEngine';

test('Golden Test Vectors 11종 전원 PASS', () => {
  const summary = runGoldenTests();
  const failed = summary.results.filter((r) => !r.passed);
  assert.equal(
    failed.length,
    0,
    `Failed golden tests: ${failed.map((f) => `${f.id} (${f.actualSummary} vs ${f.expectedSummary})`).join('; ')}`
  );
  assert.equal(summary.totalCount, 11);
  assert.equal(summary.passedCount, 11);
  assert.equal(summary.allPassed, true);
});

test('normalizeRatios 가드 ([0,0] 및 [50,50] 정규화)', () => {
  assert.deepEqual(normalizeRatios([0, 0]), [0.5, 0.5]);
  assert.deepEqual(normalizeRatios([50, 50]), [0.5, 0.5]);
  assert.deepEqual(normalizeRatios([60, 40]), [0.6, 0.4]);
  assert.deepEqual(normalizeRatios([-10, 10]), [0, 1]);
});

test('targetBuyPriceManwon <= 0 콜드 스타트 단락 반환', () => {
  const result = evaluateUpgradeAffordability({
    godeokSellPriceManwon: 0,
    existingMortgageManwon: 0,
    houseAcquisitionManwon: 0,
    houseHoldYears: 0,
    houseResideYears: 0,
    plannedSellYear: 2027,
    jointOwnershipRatio: [0.5, 0.5],
    cashManwon: 0,
    overseasStockEvalManwon: 0,
    overseasStockCostManwon: 0,
    overseasStockSplitAccounts: true,
    overseasStockSplitYears: false,
    targetBuyPriceManwon: 0,
    targetKbAssessedPriceManwon: 0,
    targetExclusiveAreaM2: 59,
    targetOccupancyStatus: 'VACANT',
    movingAndStorageManwon: 0,
    interiorReserveManwon: 0,
    husbandIncomeManwon: 0,
    wifeIncomeManwon: 0,
    husbandPlannedCreditManwon: 0,
    wifePlannedCreditManwon: 0,
    mortgageRatePct: 4.5,
    interestType: 'PERIODIC_5Y',
    creditRatePct: 5.5,
    creditType: 'INTEREST_ONLY',
  });
  assert.equal(result.verdict, 'CONDITIONAL');
  assert.equal(result.totalRequiredManwon, 0);
  assert.equal(result.surplusOrShortfallManwon, 0);
});

test('COUPLE_COMBINED에서 소득 0원 배우자의 계획 신용대출은 0원으로 1차 클램핑', () => {
  const res = compareCoupleLoanStrategies({
    kbAssessedPriceManwon: 200000,
    husbandIncomeManwon: 15000,
    wifeIncomeManwon: 0,
    husbandPlannedCreditManwon: 5000,
    wifePlannedCreditManwon: 10000,
    mortgageRatePct: 4.5,
    interestType: 'PERIODIC_5Y',
    creditRatePct: 5.5,
    creditType: 'INTEREST_ONLY',
  });
  const combined = res.strategies.find((s) => s.strategy === 'COUPLE_COMBINED');
  assert.equal(combined?.usableWifeCreditManwon, 0);
  assert.equal(combined?.usableHusbandCreditManwon, 5000);
});

test('미검증 특례 기본 OFF 잠금 유지', () => {
  assert.equal(DEFAULT_RULE_CONFIG.enableLongResideBasicDeductionSpecial, false);
  assert.equal(DEFAULT_RULE_CONFIG.version, 'KR-2026-12-V5');
});

test('godeokSellPriceManwon <= 0일 때 음수 순자산 방지 및 effectiveKbAssessedManwon 폴백', () => {
  const res = evaluateUpgradeAffordability({
    godeokSellPriceManwon: 0,
    existingMortgageManwon: 30000,
    houseAcquisitionManwon: 100000,
    houseHoldYears: 5,
    houseResideYears: 5,
    plannedSellYear: 2027,
    jointOwnershipRatio: [0.5, 0.5],
    cashManwon: 50000,
    overseasStockEvalManwon: 0,
    overseasStockCostManwon: 0,
    overseasStockSplitAccounts: true,
    overseasStockSplitYears: false,
    targetBuyPriceManwon: 260000,
    targetKbAssessedPriceManwon: 0, // falls back to 260000 -> >25억 cliff!
    targetExclusiveAreaM2: 84,
    targetOccupancyStatus: 'VACANT',
    movingAndStorageManwon: 0,
    interiorReserveManwon: 0,
    husbandIncomeManwon: 15000,
    wifeIncomeManwon: 10000,
    husbandPlannedCreditManwon: 0,
    wifePlannedCreditManwon: 0,
    mortgageRatePct: 4.5,
    interestType: 'PERIODIC_5Y',
    creditRatePct: 5.5,
    creditType: 'INTEREST_ONLY',
  });
  assert.equal(res.cliffWarning25B, true);
  assert.equal(res.optimalBorrowerStrategy.maxMortgageManwon, 20000);
});
