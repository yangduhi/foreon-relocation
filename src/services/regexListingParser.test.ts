import test from 'node:test';
import assert from 'node:assert/strict';
import { parseListingText } from './regexListingParser';

test('parseListingText parses Foreon 59 vacant listing with eok+manwon price', () => {
  const res = parseListingText('올림픽파크포레온 305동 59A 18/35층 남동향 23억 5,000 공실 즉시입주 가능');
  assert.equal(res.complex, 'OLYMPIC_PARK_FOREON');
  assert.equal(res.building, '305동');
  assert.equal(res.areaM2, 59);
  assert.equal(res.priceManwon, 235000);
  assert.equal(res.occupancyStatus, 'VACANT');
  assert.ok(res.floorInfo.includes('18/35층'));
  assert.ok(res.floorInfo.includes('남동향'));
});

test('parseListingText detects Godeok 74A tenant-blocked listing', () => {
  const res = parseListingText('고덕센트럴아이파크 102동 전용74 12층 남향 18.8억 세안고 전세승계');
  assert.equal(res.complex, 'GODEOK_CENTRAL_IPARK');
  assert.equal(res.building, '102동');
  assert.equal(res.areaM2, 74);
  assert.equal(res.priceManwon, 188000);
  assert.equal(res.occupancyStatus, 'TENANT_BLOCKED');
});

test('parseListingText handles shorthand eok+single digit (21억5 -> 21억5000만)', () => {
  const res = parseListingText('포레온 201동 84타입 중층 25억 3 협의입주');
  assert.equal(res.areaM2, 84);
  assert.equal(res.priceManwon, 253000);
  assert.equal(res.occupancyStatus, 'MOVE_OUT_AGREED');
});

test('parseListingText detects Godeok Xi 74 reference complex', () => {
  const res = parseListingText('고덕자이 204동 74 10층 남향 18억 2,000 즉시입주');
  assert.equal(res.complex, 'GODEOK_XI_REFERENCE');
  assert.equal(res.building, '204동');
  assert.equal(res.areaM2, 74);
  assert.equal(res.priceManwon, 182000);
  assert.equal(res.occupancyStatus, 'VACANT');
});

