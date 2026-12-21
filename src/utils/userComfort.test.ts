import assert from 'node:assert/strict';
import test from 'node:test';
import type { ActivityLogItem, DeltaBriefingSummary } from '../types/domain';
import {
  buildNaturalBriefingSentence,
  computeKpiDeltas,
  getCoupleConsensus,
  parseCoupleReactions,
  pickRecentSpouseActivity,
  pickTodayOneThing,
  setCoupleReaction,
  stripCoupleReactionTag,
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

test('couple reactions encode, decode, toggle off, and compute consensus without losing notes', () => {
  const n1 = setCoupleReaction('남향 로열층', '양두희', 'LIKE');
  assert.equal(stripCoupleReactionTag(n1), '남향 로열층');
  assert.deepEqual(parseCoupleReactions(n1), { 양두희: 'LIKE' });
  assert.equal(getCoupleConsensus(parseCoupleReactions(n1)), 'NONE');

  const n2 = setCoupleReaction(n1, '최수인', 'LIKE');
  assert.equal(stripCoupleReactionTag(n2), '남향 로열층');
  assert.deepEqual(parseCoupleReactions(n2), { 양두희: 'LIKE', 최수인: 'LIKE' });
  assert.equal(getCoupleConsensus(parseCoupleReactions(n2)), 'BOTH_LIKE');

  const n3 = setCoupleReaction(n2, '최수인', 'HOLD');
  assert.equal(getCoupleConsensus(parseCoupleReactions(n3)), 'DISAGREE');

  // Clicking same reaction again toggles it off
  const n4 = setCoupleReaction(n3, '최수인', 'HOLD');
  assert.deepEqual(parseCoupleReactions(n4), { 양두희: 'LIKE' });
});

test('buildNaturalBriefingSentence adapts to preferred unit and delta counts', () => {
  const allText = buildNaturalBriefingSentence({
    preferredUnit: 'ALL',
    surplus59Manwon: 4200,
    surplus84Manwon: -6800,
    deltaBriefing: BASE_BRIEFING,
  });
  assert.match(allText, /59㎡/);
  assert.match(allText, /84㎡/);
  assert.match(allText, /가격 인하 1건/);

  const only59 = buildNaturalBriefingSentence({
    preferredUnit: 'FOREON_59',
    surplus59Manwon: 4200,
    surplus84Manwon: -6800,
    deltaBriefing: { ...BASE_BRIEFING, priceDropCount: 0, newListingsCount: 0 },
  });
  assert.match(only59, /주력 포레온 59㎡/);
  assert.doesNotMatch(only59, /84㎡/);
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

test('pickRecentSpouseActivity detects only the other spouse and routes to the right tab', () => {
  const logs: ActivityLogItem[] = [
    {
      id: 12,
      actorLabel: '양두희',
      actionType: 'UPDATE_STATE',
      summary: '공유 기준값 저장',
      createdAtKst: '2026-12-21T20:00:00+09:00',
    },
    {
      id: 11,
      actorLabel: '최수인',
      actionType: 'UPDATE_LISTING',
      summary: '304동 매물 메모 수정',
      createdAtKst: '2026-12-21T19:50:00+09:00',
    },
  ];
  const recent = pickRecentSpouseActivity({
    activityLog: logs,
    currentUserLabel: '양두희',
    lastSeenActivityId: 5,
  });
  assert.ok(recent);
  assert.equal(recent.actorName, '최수인');
  assert.equal(recent.targetTab, 'listings');

  // Already seen
  assert.equal(
    pickRecentSpouseActivity({
      activityLog: logs,
      currentUserLabel: '양두희',
      lastSeenActivityId: 11,
    }),
    null
  );
});
