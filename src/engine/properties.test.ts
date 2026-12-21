import assert from 'node:assert/strict';
import test from 'node:test';
import { AREA_BANDS, isInAreaBand } from '../domain/schema';
import {
  DEFAULT_RULE_CONFIG,
  calcAcquisitionTax,
  calcBrokerageFee,
  calcMaxMortgageByDsr,
  calcMortgageLimitByAssessedPrice,
  calcOneHouseJointCgt,
  calcStressDsr,
  compareCoupleLoanStrategies,
  evaluateUpgradeAffordability,
  normalizeRatios,
} from './taxAndLoanEngine';

// Deterministic Mulberry32 PRNG (zero clock/entropy dependence)
function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randInt(rng: () => number, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

test('Property: normalizeRatios always produces finite non-negative ratios summing to 1', () => {
  const rng = createRng(20261221);
  const edgeCases: [number, number][] = [
    [0, 0],
    [-10, -20],
    [Number.NaN, 50],
    [Number.POSITIVE_INFINITY, 1],
    [Number.NEGATIVE_INFINITY, Number.NaN],
    [50, 50],
    [0, 100],
    [1e12, 1],
  ];

  for (const pair of edgeCases) {
    const [r0, r1] = normalizeRatios(pair);
    assert.ok(Number.isFinite(r0) && Number.isFinite(r1));
    assert.ok(r0 >= 0 && r1 >= 0);
    assert.ok(Math.abs(r0 + r1 - 1) < 1e-9);
  }

  for (let i = 0; i < 300; i++) {
    const [r0, r1] = normalizeRatios([(rng() - 0.3) * 1000, (rng() - 0.3) * 1000]);
    assert.ok(Number.isFinite(r0) && Number.isFinite(r1));
    assert.ok(r0 >= 0 && r1 >= 0);
    assert.ok(Math.abs(r0 + r1 - 1) < 1e-9);
  }
});

test('Property: calcAcquisitionTax is non-negative, monotonic in price, and higher above 85m2', () => {
  const rng = createRng(101);
  for (let i = 0; i < 300; i++) {
    const p1 = randInt(rng, 0, 400000);
    const p2 = p1 + randInt(rng, 0, 100000);
    const small1 = calcAcquisitionTax(p1, 84);
    const small2 = calcAcquisitionTax(p2, 84);
    const large1 = calcAcquisitionTax(p1, 95);

    assert.ok(small1.totalManwon >= 0);
    assert.ok(small2.totalManwon >= small1.totalManwon);
    assert.ok(large1.totalManwon >= small1.totalManwon);
  }
});

test('Property: calcBrokerageFee is non-negative and VAT-inclusive >= VAT-exclusive', () => {
  const rng = createRng(202);
  for (let i = 0; i < 200; i++) {
    const price = randInt(rng, 0, 500000);
    const withVat = calcBrokerageFee({ priceManwon: price, includeVat: true });
    const noVat = calcBrokerageFee({ priceManwon: price, includeVat: false });
    assert.ok(withVat.totalManwon >= noVat.totalManwon);
    assert.ok(noVat.totalManwon >= 0);
    assert.equal(noVat.vatManwon, 0);
  }
});

test('Property: calcOneHouseJointCgt is 0 on loss or <=12억 exempt, and monotonic in sellPrice', () => {
  const rng = createRng(303);
  const years: Array<2027 | 2028 | 2029> = [2027, 2028, 2029];

  for (let i = 0; i < 300; i++) {
    const acq = randInt(rng, 30000, 180000);
    const sell1 = randInt(rng, 0, 350000);
    const sell2 = sell1 + randInt(rng, 0, 100000);
    const holdYears = randInt(rng, 0, 15);
    const resideYears = randInt(rng, 0, holdYears);
    const sellYear = years[i % 3];
    const ratios: [number, number] = [rng(), rng()];

    const r1 = calcOneHouseJointCgt({
      sellPriceManwon: sell1,
      acquisitionCostManwon: acq,
      holdYears,
      resideYears,
      sellYear,
      ratios,
    });
    const r2 = calcOneHouseJointCgt({
      sellPriceManwon: sell2,
      acquisitionCostManwon: acq,
      holdYears,
      resideYears,
      sellYear,
      ratios,
    });

    assert.ok(r1.totalTaxManwon >= 0);
    assert.ok(r2.totalTaxManwon >= r1.totalTaxManwon);
    if (sell1 <= acq) assert.equal(r1.totalTaxManwon, 0);
    if (holdYears >= 2 && resideYears >= 2 && sell1 <= DEFAULT_RULE_CONFIG.highValueHouseThresholdManwon) {
      assert.equal(r1.totalTaxManwon, 0);
    }
  }
});

test('Property: calcOneHouseJointCgt handles 100:0 and 0:100 without NaN and 50:50 <= 100:0', () => {
  const years: Array<2027 | 2028 | 2029> = [2027, 2028, 2029];
  const scenarios = [
    { sellPriceManwon: 185000, acquisitionCostManwon: 100000, holdYears: 8, resideYears: 8 },
    { sellPriceManwon: 250000, acquisitionCostManwon: 80000, holdYears: 1, resideYears: 1 },
  ];

  for (const sellYear of years) {
    for (const s of scenarios) {
      const soloA = calcOneHouseJointCgt({ ...s, sellYear, ratios: [1, 0] });
      const soloB = calcOneHouseJointCgt({ ...s, sellYear, ratios: [0, 1] });
      const split5050 = calcOneHouseJointCgt({ ...s, sellYear, ratios: [0.5, 0.5] });

      assert.ok(Number.isFinite(soloA.totalTaxManwon) && soloA.totalTaxManwon > 0);
      assert.ok(Number.isFinite(soloB.totalTaxManwon) && soloB.totalTaxManwon > 0);
      assert.equal(soloA.totalTaxManwon, soloB.totalTaxManwon);
      assert.ok(split5050.totalTaxManwon <= soloA.totalTaxManwon);
    }
  }
});

test('Property: calcMortgageLimitByAssessedPrice is non-increasing step function', () => {
  const rng = createRng(404);
  for (let i = 0; i < 200; i++) {
    const p1 = randInt(rng, 1, 400000);
    const p2 = p1 + randInt(rng, 0, 200000);
    assert.ok(calcMortgageLimitByAssessedPrice(p2) <= calcMortgageLimitByAssessedPrice(p1));
  }
});

test('Property: calcMaxMortgageByDsr round-trips within bank DSR limit', () => {
  const rng = createRng(505);
  const interestTypes = ['PERIODIC_5Y', 'MIXED_5Y', 'VARIABLE'] as const;
  const creditTypes = ['AMORTIZED_5Y', 'INTEREST_ONLY'] as const;

  for (let i = 0; i < 300; i++) {
    const annualIncomeManwon = randInt(rng, 3000, 40000);
    const mortgageRatePct = 2.5 + rng() * 5.0;
    const creditManwon = randInt(rng, 0, 15000);
    const creditRatePct = 3.5 + rng() * 5.0;
    const interestType = interestTypes[i % 3];
    const creditType = creditTypes[i % 2];

    const maxMortgage = calcMaxMortgageByDsr({
      annualIncomeManwon,
      mortgageRatePct,
      interestType,
      creditManwon,
      creditRatePct,
      creditType,
    });

    if (maxMortgage > 0) {
      const check = calcStressDsr({
        annualIncomeManwon,
        mortgageManwon: maxMortgage,
        mortgageRatePct,
        interestType,
        creditManwon,
        creditRatePct,
        creditType,
      });
      assert.ok(
        check.dsrPct <= DEFAULT_RULE_CONFIG.dsrBankLimitPct + 0.1,
        `Round-trip DSR exceeded limit: ${check.dsrPct}%`
      );
    }
  }
});

test('Property: compareCoupleLoanStrategies clamps zero-income spouse credit to 0 and never returns NaN', () => {
  const rng = createRng(606);
  for (let i = 0; i < 200; i++) {
    const wifeZero = i % 2 === 0;
    const res = compareCoupleLoanStrategies({
      kbAssessedPriceManwon: randInt(rng, 100000, 350000),
      husbandIncomeManwon: wifeZero ? randInt(rng, 5000, 20000) : 0,
      wifeIncomeManwon: wifeZero ? 0 : randInt(rng, 5000, 20000),
      husbandPlannedCreditManwon: randInt(rng, 0, 15000),
      wifePlannedCreditManwon: randInt(rng, 0, 15000),
      mortgageRatePct: 3.5 + rng() * 3,
      interestType: 'PERIODIC_5Y',
      creditRatePct: 5.5,
      creditType: 'INTEREST_ONLY',
    });

    for (const s of res.strategies) {
      assert.ok(Number.isFinite(s.totalLoanCapacityManwon));
      assert.ok(Number.isFinite(s.mortgageBorrowerDsrPct));
      if (wifeZero) assert.equal(s.usableWifeCreditManwon, 0);
      else assert.equal(s.usableHusbandCreditManwon, 0);
    }
  }
});

test('Property: evaluateUpgradeAffordability enforces TENANT_BLOCKED -> FAIL and finite outputs', () => {
  const rng = createRng(707);
  for (let i = 0; i < 200; i++) {
    const targetBuy = randInt(rng, 100000, 350000);
    const res = evaluateUpgradeAffordability({
      godeokSellPriceManwon: randInt(rng, 0, 250000),
      existingMortgageManwon: randInt(rng, 0, 100000),
      houseAcquisitionManwon: randInt(rng, 50000, 150000),
      houseHoldYears: randInt(rng, 0, 12),
      houseResideYears: randInt(rng, 0, 10),
      plannedSellYear: 2027,
      jointOwnershipRatio: [0.5, 0.5],
      cashManwon: randInt(rng, 0, 100000),
      overseasStockEvalManwon: randInt(rng, 0, 50000),
      overseasStockCostManwon: randInt(rng, 0, 50000),
      overseasStockSplitAccounts: true,
      overseasStockSplitYears: false,
      targetBuyPriceManwon: targetBuy,
      targetKbAssessedPriceManwon: targetBuy,
      targetExclusiveAreaM2: i % 2 === 0 ? 59 : 84,
      targetOccupancyStatus: i % 5 === 0 ? 'TENANT_BLOCKED' : 'VACANT',
      movingAndStorageManwon: 1000,
      interiorReserveManwon: 2000,
      husbandIncomeManwon: randInt(rng, 0, 20000),
      wifeIncomeManwon: randInt(rng, 0, 20000),
      husbandPlannedCreditManwon: randInt(rng, 0, 10000),
      wifePlannedCreditManwon: randInt(rng, 0, 10000),
      mortgageRatePct: 4.5,
      interestType: 'PERIODIC_5Y',
      creditRatePct: 5.5,
      creditType: 'INTEREST_ONLY',
    });

    assert.ok(Number.isFinite(res.totalRequiredManwon));
    assert.ok(Number.isFinite(res.surplusOrShortfallManwon));
    assert.ok(Number.isFinite(res.actualMonthlyPaymentManwon));
    if (i % 5 === 0) {
      assert.equal(res.verdict, 'FAIL');
    }
  }
});

test('Invariant: unified wide AREA_BANDS are pairwise disjoint and cover exact 59/74/84 ranges', () => {
  assert.deepEqual(AREA_BANDS.A59, { min: 57, max: 62, label: '59㎡' });
  assert.deepEqual(AREA_BANDS.A74, { min: 72, max: 77, label: '74㎡' });
  assert.deepEqual(AREA_BANDS.A84, { min: 82, max: 87, label: '84㎡' });
  assert.ok(AREA_BANDS.A59.max < AREA_BANDS.A74.min);
  assert.ok(AREA_BANDS.A74.max < AREA_BANDS.A84.min);
  assert.equal(isInAreaBand(57, 'A59'), true);
  assert.equal(isInAreaBand(62, 'A59'), true);
  assert.equal(isInAreaBand(72, 'A74'), true);
  assert.equal(isInAreaBand(77, 'A74'), true);
  assert.equal(isInAreaBand(82, 'A84'), true);
  assert.equal(isInAreaBand(87, 'A84'), true);
});
