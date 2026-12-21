import { GOOGLE_CLIENT_ID } from '../config/env';

interface GoogleCredentialResponse {
  credential?: string;
}

interface GoogleAccountsId {
  initialize: (config: {
    client_id: string;
    callback: (response: GoogleCredentialResponse) => void;
    auto_select?: boolean;
    cancel_on_tap_outside?: boolean;
  }) => void;
  renderButton: (
    parent: HTMLElement,
    options: {
      theme?: 'outline' | 'filled_blue' | 'filled_black';
      size?: 'large' | 'medium' | 'small';
      text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
      shape?: 'rectangular' | 'pill' | 'circle' | 'square';
      logo_alignment?: 'left' | 'center';
      width?: number;
      locale?: string;
    }
  ) => void;
  disableAutoSelect?: () => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: GoogleAccountsId;
      };
    };
  }
}

export function isGisReady(): boolean {
  return Boolean(window.google?.accounts?.id && GOOGLE_CLIENT_ID);
}

export function mountGoogleSignInButton(
  container: HTMLElement,
  onCredential: (idToken: string) => void,
  onUnavailable?: () => void
): () => void {
  if (!GOOGLE_CLIENT_ID) {
    onUnavailable?.();
    return () => {};
  }

  let cancelled = false;
  let attempts = 0;

  const tryRender = () => {
    if (cancelled) return;
    const gisId = window.google?.accounts?.id;
    if (gisId) {
      gisId.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: (res) => {
          if (res.credential) {
            onCredential(res.credential);
          }
        },
        auto_select: false,
        cancel_on_tap_outside: true,
      });
      container.replaceChildren();
      const targetWidth = Math.min(320, Math.max(240, container.clientWidth || 280));
      gisId.renderButton(container, {
        theme: 'filled_blue',
        size: 'large',
        text: 'signin_with',
        shape: 'rectangular',
        width: targetWidth,
        locale: 'ko',
      });
      return;
    }
    attempts += 1;
    if (attempts < 25) {
      window.setTimeout(tryRender, 200);
    } else {
      onUnavailable?.();
    }
  };

  tryRender();
  return () => {
    cancelled = true;
  };
}

export function disableGoogleAutoSelect(): void {
  try {
    window.google?.accounts?.id?.disableAutoSelect?.();
  } catch {
    // ignore if GIS not loaded
  }
}
