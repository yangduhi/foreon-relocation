import assert from 'node:assert/strict';
import test from 'node:test';
import { lookupForeonBuildingInfo } from './foreonComplexMap';

test('lookupForeonBuildingInfo maps Foreon 1~4 complex buildings accurately', () => {
  const b105 = lookupForeonBuildingInfo('105동');
  assert.ok(b105);
  assert.equal(b105.complexNum, 1);
  assert.equal(b105.nearestStation, '둔촌동역 (5호선)');

  const b215 = lookupForeonBuildingInfo('215동');
  assert.ok(b215);
  assert.equal(b215.complexNum, 2);
  assert.equal(b215.elementarySchool, '위례초 배정권');

  const b318 = lookupForeonBuildingInfo('318동');
  assert.ok(b318);
  assert.equal(b318.complexNum, 3);
  assert.equal(b318.nearestStation, '둔촌오륜역 (9호선)');

  const b408 = lookupForeonBuildingInfo('408동');
  assert.ok(b408);
  assert.equal(b408.complexNum, 4);

  assert.equal(lookupForeonBuildingInfo('미정'), null);
  assert.equal(lookupForeonBuildingInfo('999동'), null);
});
