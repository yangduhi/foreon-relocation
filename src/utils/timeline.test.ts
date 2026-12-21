import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateTimelineDeadlines, formatDDay } from './timeline';

test('returns clean guide items when all dates are empty', () => {
  const res = evaluateTimelineDeadlines({
    godeokPermitDate: null,
    godeokClosingDate: null,
    foreonPermitDate: null,
    foreonClosingDate: null,
  });
  assert.equal(res.allEmpty, true);
  assert.equal(res.items.length, 4);
  assert.equal(res.conflicts.length, 0);
  assert.ok(res.items.every((i) => i.status === 'GUIDE' && i.dDay === null));
});

test('detects HIGH conflict when godeok closing is after foreon closing', () => {
  const res = evaluateTimelineDeadlines(
    {
      godeokPermitDate: '2027-02-01',
      godeokClosingDate: '2027-04-20',
      foreonPermitDate: '2027-02-01',
      foreonClosingDate: '2027-04-01',
    },
    2,
    new Date(Date.UTC(2027, 2, 1))
  );
  assert.equal(res.allEmpty, false);
  assert.ok(res.conflicts.some((c) => c.level === 'HIGH' && c.message.includes('19일')));
  assert.equal(formatDDay(0), 'D-Day');
  assert.equal(formatDDay(15), 'D-15');
  assert.equal(formatDDay(-3), 'D+3');
});

test('detects MEDIUM conflict when closing dates are on the same day', () => {
  const res = evaluateTimelineDeadlines(
    {
      godeokPermitDate: null,
      godeokClosingDate: '2027-05-15',
      foreonPermitDate: null,
      foreonClosingDate: '2027-05-15',
    },
    2,
    new Date(Date.UTC(2027, 4, 1))
  );
  assert.ok(res.conflicts.some((c) => c.level === 'MEDIUM' && c.message.includes('당일 동일')));
});
