import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Delete, Wrench } from 'lucide-react';
import {
  GOOGLE_CLIENT_ID,
  IS_DEV_SANDBOX_ALLOWED,
  IS_PROD_CONFIG_MISSING,
  WORKER_BASE_URL,
} from '../config/env';
import { mountGoogleSignInButton } from '../services/googleAuth';
import {
  getFailedPinAttempts,
  getOfflineCacheSavedAt,
  hasEncryptedOfflineCache,
} from '../services/secureOfflineCache';
import { formatKstShort } from '../utils/format';
import { triggerHaptic } from '../utils/haptics';
import {
  buildExternalBrowserUrl,
  shouldShowExternalBrowserFallback,
} from '../utils/inAppBrowser';
import { GoldenTestPanel } from './shared/GoldenTestPanel';
import { SheetDialog } from './shared/SheetDialog';

interface LoginGateProps {
  onGoogleCredential: (idToken: string) => void;
  onUnlockWithPin: (pin: string) => Promise<{ ok: boolean; message?: string; wiped?: boolean }>;
  onEnterDevSandbox?: () => void;
  onCancelAuth?: () => void;
  authErrorMessage?: string | null;
  authLoading?: boolean;
  isExiting?: boolean;
  autoLoginEnabled?: boolean;
}

const LOGIN_BG_SRC = '/assets/aistudio/image_d72d8bf0.png';

function ForeonWordmarkSvg() {
  return (
    <svg
      width="252"
      height="156"
      viewBox="0 0 320 198"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="OLYMPIC PARK FOREON"
      className="block h-auto w-[min(248px,66vw)] select-none"
    >
      <path
        fill="#FFFFFF"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M160 12
           C140 24, 130 41, 130 61
           C130 81, 140 97, 160 109
           C180 97, 190 81, 190 61
           C190 41, 180 24, 160 12 Z
           M156 101
           C143 92, 136 78, 136 61
           C136 44, 144 30, 160 20
           C166 24, 171 29, 175 35
           C163 39, 156 50, 156 66
           L156 101 Z
           M163 101
           L163 72
           C166 64, 174 58, 183 56
           C184 58, 184 59, 184 61
           C184 78, 176 92, 163 101 Z
           M163 63
           C163 51, 168 43, 178 40
           C180 43, 181 47, 182 50
           C174 52, 167 57, 163 63 Z"
      />
      <text
        x="160"
        y="156"
        textAnchor="middle"
        fill="#FFFFFF"
        style={{
          fontFamily:
            '"Pretendard Variable", Pretendard, "Avenir Next", -apple-system, BlinkMacSystemFont, sans-serif',
          fontSize: '42px',
          fontWeight: 500,
          letterSpacing: '0.2em',
        }}
        dx="4.2"
      >
        FOREON
      </text>
      <text
        x="160"
        y="185"
        textAnchor="middle"
        fill="rgba(255, 255, 255, 0.90)"
        style={{
          fontFamily:
            '"Pretendard Variable", Pretendard, "Avenir Next", -apple-system, BlinkMacSystemFont, sans-serif',
          fontSize: '15px',
          fontWeight: 400,
          letterSpacing: '0.32em',
        }}
        dx="2.4"
      >
        OLYMPIC PARK
      </text>
    </svg>
  );
}

function GoogleGIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" className="shrink-0">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

const KEYPAD_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'CLEAR', '0', 'BACK'] as const;

export function LoginGate({
  onGoogleCredential,
  onUnlockWithPin,
  onEnterDevSandbox,
  onCancelAuth,
  authErrorMessage,
  authLoading = false,
  isExiting = false,
  autoLoginEnabled = true,
}: LoginGateProps) {
  const gisContainerRef = useRef<HTMLDivElement | null>(null);
  const glassBtnRef = useRef<HTMLDivElement | null>(null);
  const btnParallaxRef = useRef<HTMLDivElement | null>(null);
  const bgParallaxRef = useRef<HTMLDivElement | null>(null);
  const tapTimestampsRef = useRef<number[]>([]);

  const [bgFailed, setBgFailed] = useState(false);
  const [bgLoaded, setBgLoaded] = useState(false);
  const [gisUnavailable, setGisUnavailable] = useState(false);
  const [isPressed, setIsPressed] = useState(false);
  const [hoverSheen, setHoverSheen] = useState(false);
  const [authElapsedSec, setAuthElapsedSec] = useState(0);
  const [hasCache, setHasCache] = useState(() => hasEncryptedOfflineCache());
  const [pinSheetOpen, setPinSheetOpen] = useState(false);
  const [pin, setPin] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [unlocking, setUnlocking] = useState(false);
  const [showInAppFallback] = useState<boolean>(() => shouldShowExternalBrowserFallback());
  const [copiedUrl, setCopiedUrl] = useState(false);

  const [diagOpen, setDiagOpen] = useState(() => {
    try {
      return new URLSearchParams(window.location.search).get('diag') === '1';
    } catch {
      return false;
    }
  });

  const savedAtKst = hasCache ? getOfflineCacheSavedAt() : null;
  const failCount = hasCache ? getFailedPinAttempts() : 0;

  useEffect(() => {
    if (IS_PROD_CONFIG_MISSING) return;
    if (!GOOGLE_CLIENT_ID || !gisContainerRef.current) {
      setGisUnavailable(true);
      return;
    }
    return mountGoogleSignInButton(
      gisContainerRef.current,
      onGoogleCredential,
      () => setGisUnavailable(true),
      { autoSelect: autoLoginEnabled, triggerPrompt: autoLoginEnabled }
    );
  }, [autoLoginEnabled, onGoogleCredential]);

  useEffect(() => {
    if (!authLoading) {
      setAuthElapsedSec(0);
      return;
    }
    const started = Date.now();
    const id = window.setInterval(() => {
      setAuthElapsedSec(Math.floor((Date.now() - started) / 1000));
    }, 500);
    return () => window.clearInterval(id);
  }, [authLoading]);

  // Dual-layer desktop-only parallax
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!finePointer.matches || reducedMotion.matches) return;

    let rafId = 0;
    const handleMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const nx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      const ny = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        if (bgParallaxRef.current) {
          bgParallaxRef.current.style.setProperty('--px', `${(-nx * 6).toFixed(2)}px`);
          bgParallaxRef.current.style.setProperty('--py', `${(-ny * 6).toFixed(2)}px`);
        }
        if (btnParallaxRef.current) {
          btnParallaxRef.current.style.setProperty('--bx', `${(nx * 2).toFixed(2)}px`);
          btnParallaxRef.current.style.setProperty('--by', `${(ny * 2).toFixed(2)}px`);
        }
      });
    };

    window.addEventListener('pointermove', handleMove, { passive: true });
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', handleMove);
    };
  }, []);

  const handleBiTap = () => {
    const now = Date.now();
    const recent = tapTimestampsRef.current.filter((t) => now - t <= 1500);
    recent.push(now);
    if (recent.length >= 3) {
      tapTimestampsRef.current = [];
      setDiagOpen(true);
    } else {
      tapTimestampsRef.current = recent;
    }
  };

  const handleButtonPointerEnter = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
    setHoverSheen(false);
    window.requestAnimationFrame(() => {
      setHoverSheen(true);
    });
  };

  const handleButtonPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || !glassBtnRef.current) return;
    const rect = glassBtnRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    glassBtnRef.current.style.setProperty('--mx', `${x.toFixed(1)}px`);
    glassBtnRef.current.style.setProperty('--my', `${y.toFixed(1)}px`);
  };

  const authStageText =
    authElapsedSec >= 10
      ? '응답 지연 중...'
      : authElapsedSec >= 4
        ? '자산·매물 정리 중...'
        : authElapsedSec >= 1
          ? '권한 확인 중...'
          : '인증 확인 중...';

  if (IS_PROD_CONFIG_MISSING) {
    return (
      <main className="mx-auto flex min-h-[100dvh] w-full max-w-[420px] flex-col justify-center gap-4 px-4 py-8">
        <section className="card p-5">
          <div className="mb-3 flex items-center gap-2">
            <AlertTriangle
              size={20}
              strokeWidth={1.75}
              style={{ color: 'var(--apple-red-graphic)' }}
              aria-hidden="true"
            />
            <h1
              className="m-0 font-semibold"
              style={{ fontSize: 'var(--text-title)', letterSpacing: 'var(--tracking-title)' }}
            >
              환경설정 필요
            </h1>
          </div>
          <ul
            className="m-0 flex list-none flex-col p-0"
            style={{ fontSize: 'var(--text-subhead)' }}
          >
            <li className="flex items-center justify-between gap-2 py-2.5">
              <span className="font-medium">VITE_WORKER_BASE_URL</span>
              <span
                className="font-semibold"
                style={{
                  color: WORKER_BASE_URL ? 'var(--apple-green-text)' : 'var(--apple-red-text)',
                }}
              >
                {WORKER_BASE_URL ? '설정됨' : '누락'}
              </span>
            </li>
            <li
              className="flex items-center justify-between gap-2 py-2.5"
              style={{ borderTop: '1px solid var(--apple-separator)' }}
            >
              <span className="font-medium">VITE_GOOGLE_CLIENT_ID</span>
              <span
                className="font-semibold"
                style={{
                  color: GOOGLE_CLIENT_ID ? 'var(--apple-green-text)' : 'var(--apple-red-text)',
                }}
              >
                {GOOGLE_CLIENT_ID ? '설정됨' : '누락'}
              </span>
            </li>
          </ul>
        </section>
      </main>
    );
  }

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{4,6}$/.test(pin)) {
      setPinError('숫자 4~6자리를 입력하세요.');
      return;
    }
    setPinError(null);
    setUnlocking(true);
    const result = await onUnlockWithPin(pin);
    setUnlocking(false);
    if (!result.ok) {
      triggerHaptic('warning');
      setPin('');
      setPinError(result.message ?? 'PIN이 일치하지 않습니다. 다시 입력해 주세요.');
      if (result.wiped) {
        setHasCache(false);
        setPinSheetOpen(false);
      }
    } else {
      triggerHaptic('success');
    }
  };

  const handleKeypadPress = (key: (typeof KEYPAD_KEYS)[number]) => {
    if (unlocking) return;
    triggerHaptic('light');
    if (pinError) setPinError(null);
    if (key === 'CLEAR') {
      setPin('');
      return;
    }
    if (key === 'BACK') {
      setPin((prev) => prev.slice(0, -1));
      return;
    }
    setPin((prev) => (prev.length < 6 ? prev + key : prev));
  };

  return (
    <main
      className={`foreon-login-root${isExiting ? ' is-exiting' : ''}`}
      aria-busy={authLoading}
    >
      {/* #66 Smooth fade-in blur placeholder on background image */}
      <div ref={bgParallaxRef} className="foreon-login-parallax" aria-hidden="true">
        {!bgFailed && (
          <img
            src={LOGIN_BG_SRC}
            alt=""
            className="foreon-login-bg-img"
            decoding="async"
            fetchPriority="high"
            onLoad={() => setBgLoaded(true)}
            onError={() => setBgFailed(true)}
            style={{
              opacity: bgLoaded ? 1 : 0,
              filter: bgLoaded ? 'blur(0px)' : 'blur(12px)',
              transition: 'opacity 420ms ease-out, filter 420ms ease-out',
            }}
          />
        )}
      </div>

      <div className="foreon-login-vignette" aria-hidden="true" />

      <div className="foreon-login-bi-wrap">
        <button
          type="button"
          onClick={handleBiTap}
          className="foreon-login-bi-trigger"
          aria-label="OLYMPIC PARK FOREON"
        >
          <ForeonWordmarkSvg />
        </button>
      </div>

      <div className="foreon-login-bottom">
        {authErrorMessage && (
          <p role="alert" className="foreon-login-error m-0">
            {authErrorMessage}
          </p>
        )}

        <div ref={btnParallaxRef} className="foreon-login-btn-parallax">
          <div
            ref={glassBtnRef}
            onPointerEnter={handleButtonPointerEnter}
            onPointerMove={handleButtonPointerMove}
            onPointerDown={() => setIsPressed(true)}
            onPointerUp={() => setIsPressed(false)}
            onPointerCancel={() => setIsPressed(false)}
            onPointerLeave={() => {
              setIsPressed(false);
              setHoverSheen(false);
            }}
            className={`foreon-glass-btn${isPressed ? ' is-pressed' : ''}${hoverSheen ? ' is-sheen-hover' : ''}`}
            style={{
              opacity: authLoading ? 0.85 : gisUnavailable ? 0.65 : 1,
              pointerEvents: authLoading || gisUnavailable ? 'none' : 'auto',
            }}
          >
            {authLoading ? (
              <span className="apple-spinner" aria-hidden="true" />
            ) : (
              <GoogleGIcon />
            )}
            <span>
              {authLoading
                ? authStageText
                : gisUnavailable
                  ? 'Google 로그인 대기'
                  : 'Google로 계속하기'}
            </span>

            {!gisUnavailable && (
              <div
                ref={gisContainerRef}
                className="foreon-glass-gis-overlay"
                aria-label="Google로 계속하기"
              />
            )}
          </div>
        </div>

        {authLoading && authElapsedSec >= 10 && (
          <div className="flex w-[min(268px,calc(100%-28px))] flex-col items-center gap-2 pt-1">
            <div
              className="apple-progress-track"
              aria-hidden="true"
              style={{ background: 'rgba(255,255,255,0.2)' }}
            >
              <div
                className="apple-progress-fill"
                style={{
                  transform: `scaleX(${Math.min(0.92, 0.35 + (authElapsedSec - 10) * 0.04)})`,
                  background: 'var(--apple-on-accent)',
                }}
              />
            </div>
            {onCancelAuth && (
              <button
                type="button"
                onClick={onCancelAuth}
                className="foreon-login-pin-link"
              >
                로그인 중단
              </button>
            )}
          </div>
        )}

        {hasCache && !authLoading && (
          <button
            type="button"
            onClick={() => setPinSheetOpen(true)}
            className="foreon-login-pin-link"
          >
            PIN으로 잠금 해제
            {savedAtKst ? ` · ${formatKstShort(savedAtKst)}` : ''}
          </button>
        )}

        {showInAppFallback && !authLoading && (
          <div className="flex items-center gap-3 pt-0.5">
            <button
              type="button"
              onClick={() => {
                const target = buildExternalBrowserUrl(window.location.href);
                if (target) {
                  window.location.href = target;
                }
              }}
              className="foreon-login-pin-link"
            >
              Chrome으로 열기
            </button>
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(window.location.href);
                  setCopiedUrl(true);
                  window.setTimeout(() => setCopiedUrl(false), 2000);
                } catch {
                  // ignore if clipboard blocked
                }
              }}
              className="foreon-login-pin-link"
            >
              {copiedUrl ? '주소 복사됨' : '주소 복사'}
            </button>
          </div>
        )}
      </div>

      {/* #66 Offline PIN Unlock Modal with 6-dot visual indicator & touch numeric keypad */}
      <SheetDialog
        open={pinSheetOpen && hasCache}
        title="PIN 잠금 해제"
        onClose={() => {
          setPinSheetOpen(false);
          setPin('');
          setPinError(null);
        }}
      >
        <form onSubmit={handlePinSubmit} className="flex flex-col items-center gap-3.5">
          {/* Visual 6-dot indicator */}
          <div
            className="flex items-center justify-center gap-3 py-2"
            aria-label={`PIN ${pin.length}자리 입력됨`}
          >
            {[0, 1, 2, 3, 4, 5].map((idx) => (
              <span
                key={idx}
                className={`pin-dot${idx < pin.length ? ' is-filled' : ''}`}
                aria-hidden="true"
              />
            ))}
          </div>

          {/* Accessible direct keyboard input (compact) */}
          <input
            id="offline-pin-input"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            maxLength={6}
            value={pin}
            onChange={(e) => {
              const cleaned = e.target.value.replace(/[^\d]/g, '').slice(0, 6);
              setPin(cleaned);
              if (pinError) setPinError(null);
            }}
            placeholder="키보드 또는 아래 패드 입력 (4~6자리)"
            aria-label="로컬 PIN"
            className={`apple-input w-full px-3 text-center font-semibold tracking-[0.25em] ${
              pinError ? 'input-error' : ''
            }`}
            style={{ fontSize: 'var(--text-caption)', minHeight: 'var(--touch-min)' }}
          />

          {failCount > 0 && !pinError && (
            <p
              className="m-0"
              style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-orange-text)' }}
            >
              실패 {failCount}/3
            </p>
          )}
          {pinError && (
            <p
              role="alert"
              className="m-0"
              style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-red-text)' }}
            >
              {pinError}
            </p>
          )}

          {/* Touch numeric keypad */}
          <div className="grid w-full max-w-[280px] grid-cols-3 gap-2">
            {KEYPAD_KEYS.map((k) => (
              <button
                key={k}
                type="button"
                disabled={unlocking}
                onClick={() => handleKeypadPress(k)}
                aria-label={k === 'CLEAR' ? '전체 지우기' : k === 'BACK' ? '한 글자 지우기' : k}
                className="apple-btn-secondary apple-pressable flex items-center justify-center font-semibold"
                style={{
                  minHeight: '3rem',
                  fontSize: k === 'CLEAR' ? 'var(--text-caption)' : 'var(--text-title)',
                }}
              >
                {k === 'CLEAR' ? (
                  '지움'
                ) : k === 'BACK' ? (
                  <Delete size={18} strokeWidth={1.75} aria-hidden="true" />
                ) : (
                  k
                )}
              </button>
            ))}
          </div>

          <button
            type="submit"
            disabled={unlocking || pin.length < 4}
            className="apple-btn-primary apple-pressable w-full px-4"
            style={{ fontSize: 'var(--text-subhead)' }}
          >
            {unlocking ? '확인 중...' : '읽기 전용 열기'}
          </button>
        </form>
      </SheetDialog>

      {/* Hidden Diagnostics Modal */}
      <SheetDialog
        open={diagOpen}
        title="법령 엔진 자가진단"
        onClose={() => setDiagOpen(false)}
      >
        <div className="flex flex-col gap-3">
          <GoldenTestPanel defaultOpen={true} title="순수 법령 자가진단" />

          {IS_DEV_SANDBOX_ALLOWED && onEnterDevSandbox && (
            <button
              type="button"
              onClick={() => {
                setDiagOpen(false);
                onEnterDevSandbox();
              }}
              className="apple-btn-secondary apple-pressable flex w-full items-center justify-center gap-1.5 px-4"
              style={{ fontSize: 'var(--text-subhead)' }}
            >
              <Wrench size={15} strokeWidth={1.5} aria-hidden="true" />
              <span>개발 샌드박스</span>
            </button>
          )}
        </div>
      </SheetDialog>
    </main>
  );
}
