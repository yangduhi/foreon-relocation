import { useEffect, useState } from 'react';

const LAUNCH_PLAYED_KEY = 'foreon_launch_played_v1';

function shouldPlayLaunchCurtain(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(LAUNCH_PLAYED_KEY) !== '1';
  } catch {
    return true;
  }
}

export function LaunchCurtain() {
  const [visible, setVisible] = useState<boolean>(() => shouldPlayLaunchCurtain());
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    try {
      window.sessionStorage.setItem(LAUNCH_PLAYED_KEY, '1');
    } catch {
      // ignore private mode
    }

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const leaveDelay = prefersReduced ? 180 : 760;
    const unmountDelay = prefersReduced ? 380 : 1220;

    const leaveTimer = window.setTimeout(() => {
      setLeaving(true);
    }, leaveDelay);

    const unmountTimer = window.setTimeout(() => {
      setVisible(false);
    }, unmountDelay);

    return () => {
      window.clearTimeout(leaveTimer);
      window.clearTimeout(unmountTimer);
    };
  }, [visible]);

  if (!visible) {
    return null;
  }

  return (
    <div
      className={`foreon-launch-curtain${leaving ? ' is-leaving' : ''}`}
      aria-hidden="true"
    >
      <div className="foreon-launch-glow" />
      <div className="foreon-launch-center">
        <div className="foreon-launch-mark-wrap">
          <svg
            width="92"
            height="148"
            viewBox="122 6 76 110"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="foreon-launch-mark"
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
          </svg>
          <span className="foreon-launch-sheen" />
        </div>
        <span className="foreon-launch-word">FOREON</span>
      </div>
    </div>
  );
}
