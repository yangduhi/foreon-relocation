import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatCompactEok,
  formatKoreanManwon,
  formatSpouseName,
  getAgencyLabel,
  getOccupancyLabel,
  getSyncSourceLabel,
  getSyncStatusLabel,
  isSupersededNaverVm,
  sanitizeExternalUrl,
} from './format';

test('formatKoreanManwon converts manwon values to readable Korean won', () => {
  assert.equal(formatKoreanManwon(0), '0만 원');
  assert.equal(formatKoreanManwon(245000), '24억 5,000만 원');
  assert.equal(formatKoreanManwon(200000), '20억 원');
  assert.equal(formatKoreanManwon(8580), '8,580만 원');
  assert.equal(formatKoreanManwon(-12000), '−1억 2,000만 원');
});

test('formatCompactEok formats compact 2-decimal billions for 375px table', () => {
  assert.equal(formatCompactEok(235000), '23.50억');
  assert.equal(formatCompactEok(-12000, true), '−1.20억');
  assert.equal(formatCompactEok(21849, true), '+2.18억');
});

test('Korean enum label mappers never expose raw enum codes', () => {
  assert.equal(getSyncStatusLabel('KEY_PENDING'), '실거래 API 키 등록 대기');
  assert.equal(getSyncStatusLabel('AUTH_REQUIRED'), '집 PC 네이버 재로그인 필요');
  assert.equal(getSyncStatusLabel('STALE'), '수집 지연 확인 필요');
  assert.equal(getOccupancyLabel('TENANT_BLOCKED'), '전세 승계 매물 · 실거주 불가');
  assert.equal(getAgencyLabel('FSC'), '금융위');
  assert.equal(getAgencyLabel('MOEF'), '재정경제부');
  assert.equal(getAgencyLabel('MOLIT'), '국토부');
  assert.equal(getAgencyLabel('SEOUL_GANGDONG'), '강동구청');
});

test('sanitizeExternalUrl blocks dangerous schemes', () => {
  assert.equal(sanitizeExternalUrl('https://www.law.go.kr/'), 'https://www.law.go.kr/');
  assert.equal(sanitizeExternalUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeExternalUrl('data:text/html,<script>'), null);
});

test('formatSpouseName normalizes legacy spouse codes and labels', () => {
  assert.equal(formatSpouseName('배우자 A'), '양두희');
  assert.equal(formatSpouseName('배우자B'), '최수인');
  assert.equal(formatSpouseName('SPOUSE_A 수정'), '양두희 수정');
  assert.equal(formatSpouseName('', 'SPOUSE_B'), '최수인');
  assert.equal(formatSpouseName('양두희'), '양두희');
});

test('getSyncSourceLabel covers NAVER_VM and unknown sources without blank titles', () => {
  assert.equal(getSyncSourceLabel('NAVER_PC'), '네이버 호가 (집 PC)');
  assert.equal(getSyncSourceLabel('NAVER_VM'), '네이버 호가 (클라우드)');
  assert.equal(getSyncSourceLabel('UNKNOWN_SRC'), 'UNKNOWN_SRC');

  const items = [
    {
      source: 'NAVER_VM' as const,
      status: 'BLOCKED_403_429' as const,
      lastSyncAtKst: '2026-12-22T07:37:00+09:00',
      message: '',
      itemCount: 0,
    },
    {
      source: 'NAVER_PC' as const,
      status: 'OK' as const,
      lastSyncAtKst: '2026-12-22T07:39:00+09:00',
      message: '',
      itemCount: 452,
    },
  ];
  assert.equal(isSupersededNaverVm(items[0], items), true);
  assert.equal(isSupersededNaverVm(items[1], items), false);
});
