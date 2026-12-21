export interface InAppBrowserInfo {
  isInApp: boolean;
  isAndroid: boolean;
  isIOS: boolean;
  isKakaoTalk: boolean;
  appName: 'KAKAOTALK' | 'INSTAGRAM' | 'NAVER' | 'LINE' | 'FACEBOOK' | 'WEBVIEW' | null;
}

const REDIRECT_ATTEMPT_KEY = 'foreon_ext_open_attempted_v1';

export function detectInAppBrowser(userAgent?: string): InAppBrowserInfo {
  const ua =
    userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  const isAndroid = /Android/i.test(ua);
  const isIOS = /iPhone|iPad|iPod/i.test(ua);

  let appName: InAppBrowserInfo['appName'] = null;
  if (/KAKAOTALK/i.test(ua)) appName = 'KAKAOTALK';
  else if (/Instagram/i.test(ua)) appName = 'INSTAGRAM';
  else if (/NAVER\(inapp/i.test(ua)) appName = 'NAVER';
  else if (/Line\//i.test(ua)) appName = 'LINE';
  else if (/FBAN|FBAV|FB_IAB/i.test(ua)) appName = 'FACEBOOK';
  else if (isAndroid && /;\s*wv\)|Version\/[\d.]+\s+Chrome\/[\d.]+\s+Mobile/i.test(ua) && !/SamsungBrowser/i.test(ua)) {
    appName = 'WEBVIEW';
  }

  return {
    isInApp: appName !== null,
    isAndroid,
    isIOS,
    isKakaoTalk: appName === 'KAKAOTALK',
    appName,
  };
}

export function buildExternalBrowserUrl(rawUrl: string, userAgent?: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }

  const info = detectInAppBrowser(userAgent);
  const encoded = encodeURIComponent(parsed.toString());
  const noScheme = `${parsed.host}${parsed.pathname}${parsed.search}${parsed.hash}`;
  const scheme = parsed.protocol.replace(':', '');

  if (info.isKakaoTalk) {
    return `kakaotalk://web/openExternal?url=${encoded}`;
  }

  if (info.isAndroid) {
    return `intent://${noScheme}#Intent;scheme=${scheme};package=com.android.chrome;S.browser_fallback_url=${encoded};end`;
  }

  if (info.isIOS) {
    const chromeScheme = scheme === 'https' ? 'googlechromes' : 'googlechrome';
    return `${chromeScheme}://${noScheme}`;
  }

  return null;
}

function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function isInsideIframe(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

/**
 * 공유 링크를 카톡·인스타·네이버 등 인앱 브라우저에서 열었을 때
 * Android 및 카카오톡 환경에서 자동으로 Chrome/외부 브라우저로 전환합니다.
 * (iframe·설치된 PWA 환경에서는 절대 실행하지 않습니다.)
 */
export function tryAutoOpenExternalBrowser(): boolean {
  if (typeof window === 'undefined') return false;
  if (isInsideIframe() || isStandaloneMode()) return false;

  const info = detectInAppBrowser();
  if (!info.isInApp) return false;
  // iOS non-KakaoTalk cannot silently open Chrome on page load; keep manual button fallback
  if (info.isIOS && !info.isKakaoTalk) return false;

  try {
    if (window.sessionStorage.getItem(REDIRECT_ATTEMPT_KEY) === '1') {
      return false;
    }
    window.sessionStorage.setItem(REDIRECT_ATTEMPT_KEY, '1');
  } catch {
    return false;
  }

  const target = buildExternalBrowserUrl(window.location.href);
  if (!target) return false;

  window.location.href = target;
  return true;
}

export function shouldShowExternalBrowserFallback(): boolean {
  if (typeof window === 'undefined') return false;
  if (isInsideIframe() || isStandaloneMode()) return false;
  return detectInAppBrowser().isInApp;
}
