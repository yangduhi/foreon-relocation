import test from 'node:test';
import assert from 'node:assert/strict';
import { buildExternalBrowserUrl, detectInAppBrowser } from './inAppBrowser';

test('detectInAppBrowser identifies KakaoTalk, Instagram, Naver, and regular Chrome/Safari', () => {
  const kakaoAndroid =
    'Mozilla/5.0 (Linux; Android 14; SM-S928N) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36 KAKAOTALK 10.5.0';
  const infoKakao = detectInAppBrowser(kakaoAndroid);
  assert.equal(infoKakao.isInApp, true);
  assert.equal(infoKakao.isKakaoTalk, true);
  assert.equal(infoKakao.isAndroid, true);

  const instaIos =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Instagram 312.0';
  const infoInsta = detectInAppBrowser(instaIos);
  assert.equal(infoInsta.isInApp, true);
  assert.equal(infoInsta.appName, 'INSTAGRAM');
  assert.equal(infoInsta.isIOS, true);

  const chromeAndroid =
    'Mozilla/5.0 (Linux; Android 14; SM-S928N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36';
  assert.equal(detectInAppBrowser(chromeAndroid).isInApp, false);

  const safariIos =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1';
  assert.equal(detectInAppBrowser(safariIos).isInApp, false);
});

test('buildExternalBrowserUrl returns KakaoTalk, Chrome intent, and iOS Chrome schemes', () => {
  const url = 'https://foreon-relocation.ai.studio/?tab=1';

  const kakao = buildExternalBrowserUrl(
    url,
    'Mozilla/5.0 (Linux; Android 14) KAKAOTALK 10.5.0'
  );
  assert.equal(
    kakao,
    'kakaotalk://web/openExternal?url=https%3A%2F%2Fforeon-relocation.ai.studio%2F%3Ftab%3D1'
  );

  const androidInsta = buildExternalBrowserUrl(
    url,
    'Mozilla/5.0 (Linux; Android 14) Instagram 312.0'
  );
  assert.ok(androidInsta?.startsWith('intent://foreon-relocation.ai.studio/?tab=1#Intent;scheme=https;package=com.android.chrome;'));

  const iosInsta = buildExternalBrowserUrl(
    url,
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) Instagram 312.0'
  );
  assert.equal(iosInsta, 'googlechromes://foreon-relocation.ai.studio/?tab=1');

  assert.equal(buildExternalBrowserUrl('javascript:alert(1)', 'KAKAOTALK'), null);
});
