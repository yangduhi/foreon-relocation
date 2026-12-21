import assert from 'node:assert/strict';
import test from 'node:test';
import type { DeltaBriefingSummary } from '../types/domain';
import {
  buildNaturalBriefingSentence,
  computeKpiDeltas,
  pickTodayOneThing,
} from './userComfort';

const BASE_BRIEFING: DeltaBriefingSummary = {
  sinceKst: '2026-12-20T00:00:00+09:00',
  newListingsCount: 2,
  priceDropCount: 1,
  soldOrRemovedCount: 0,
  newRealDealsCount: 0,
  unreadHighPolicyCount: 0,
  godeok74LatestDealManwon: 155000,
  godeok74LowestAskingManwon: 160000,
  foreon59LowestLiveInManwon: 225000,
  foreon84LowestLiveInManwon: 255000,
  headlines: [],
};

test('buildNaturalBriefingSentence summarizes 59/84 surplus and delta counts', () => {
  const withDelta = buildNaturalBriefingSentence({
    surplus59Manwon: 4200,
    surplus84Manwon: -6800,
    deltaBriefing: BASE_BRIEFING,
  });
  assert.match(withDelta, /59㎡/);
  assert.match(withDelta, /84㎡/);
  assert.match(withDelta, /가격 인하 1건/);

  const noDelta = buildNaturalBriefingSentence({
    surplus59Manwon: 4200,
    surplus84Manwon: -6800,
    deltaBriefing: { ...BASE_BRIEFING, priceDropCount: 0, newListingsCount: 0 },
  });
  assert.doesNotMatch(noDelta, /어제보다/);
});

test('computeKpiDeltas returns exact diffs and flags any change', () => {
  const deltas = computeKpiDeltas(
    {
      dateKey: '2026-12-20',
      godeokSellManwon: 160000,
      foreon59BuyManwon: 225000,
      foreon84BuyManwon: 255000,
      surplus59Manwon: 3000,
      surplus84Manwon: -5000,
    },
    {
      godeokSellManwon: 162000,
      foreon59BuyManwon: 223000,
      foreon84BuyManwon: 255000,
      surplus59Manwon: 5000,
      surplus84Manwon: -3000,
    }
  );
  assert.equal(deltas.hasAnyChange, true);
  assert.equal(deltas.godeokSellDelta, 2000);
  assert.equal(deltas.foreon59Delta, -2000);
  assert.equal(deltas.surplus59Delta, 2000);
});

test('pickTodayOneThing prioritizes timeline conflicts and expiring docs over routine items', () => {
  const conflictPick = pickTodayOneThing({
    timelineDates: {
      godeokPermitDate: '2027-03-01',
      godeokClosingDate: '2027-06-15',
      foreonPermitDate: '2027-03-01',
      foreonClosingDate: '2027-06-01',
    },
    deltaBriefing: BASE_BRIEFING,
  });
  assert.equal(conflictPick.urgency, 'urgent');
  assert.equal(conflictPick.target, 'execution');

  const docPick = pickTodayOneThing({
    docBoard: [
      {
        id: 'd1',
        title: '주민등록등본',
        issuer: '정부24',
        owner: 'JOINT',
        prepared: true,
        issuedDate: '2026-10-01',
        memo: '',
      },
    ],
    deltaBriefing: BASE_BRIEFING,
    nowMs: new Date('2026-12-21T12:00:00+09:00').getTime(),
  });
  assert.equal(docPick.urgency, 'urgent');
  assert.match(docPick.title, /주민등록등본/);
});
