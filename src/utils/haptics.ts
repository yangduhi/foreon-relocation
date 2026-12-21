/**
 * 모바일 터치 디바이스에서 미세 진동 피드백 제공 (지원하지 않는 환경에서는 조용히 무시)
 */
export function triggerHaptic(pattern: 'light' | 'medium' | 'success' | 'warning' = 'light'): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  try {
    switch (pattern) {
      case 'light':
        navigator.vibrate(10);
        break;
      case 'medium':
        navigator.vibrate(18);
        break;
      case 'success':
        navigator.vibrate([12, 40, 18]);
        break;
      case 'warning':
        navigator.vibrate([22, 45, 22]);
        break;
    }
  } catch {
    // 권한 또는 브라우저 제한 시 무시
  }
}
