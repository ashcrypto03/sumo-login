const GOOGLE_ID_SCRIPT = 'https://accounts.google.com/gsi/client';

let googleScriptPromise: Promise<void> | null = null;

const loadGoogleScript = (): Promise<void> => {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Google Identity Services requires a browser'));
  }

  const existing = (window as typeof window & {
    google?: { accounts?: { id?: unknown } };
  }).google?.accounts?.id;
  if (existing) return Promise.resolve();

  if (googleScriptPromise) return googleScriptPromise;

  googleScriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = GOOGLE_ID_SCRIPT;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Failed to load Google Identity Services'));
    document.head.appendChild(script);
  });

  return googleScriptPromise;
};

export const requestGoogleIdToken = async (clientId: string): Promise<string> => {
  await loadGoogleScript();

  return new Promise((resolve, reject) => {
    const google = (window as typeof window & {
      google?: {
        accounts?: {
          id?: {
            initialize: (config: {
              client_id: string;
              callback: (response: { credential?: string }) => void;
              ux_mode?: string;
            }) => void;
            prompt: (callback?: (notification: {
              isNotDisplayed: () => boolean;
              isSkippedMoment: () => boolean;
              getNotDisplayedReason?: () => string;
              getSkippedReason?: () => string;
            }) => void) => void;
          };
        };
      };
    }).google;

    if (!google?.accounts?.id) {
      reject(new Error('Google Identity Services is unavailable'));
      return;
    }

    let resolved = false;

    google.accounts.id.initialize({
      client_id: clientId,
      ux_mode: 'popup',
      callback: (response) => {
        if (resolved) return;
        resolved = true;
        if (response?.credential) {
          resolve(response.credential);
          return;
        }
        reject(new Error('Google did not return an ID token'));
      },
    });

    google.accounts.id.prompt((notification) => {
      if (resolved) return;
      if (notification.isNotDisplayed() || notification.isSkippedMoment()) {
        const reason =
          notification.getNotDisplayedReason?.() ??
          notification.getSkippedReason?.() ??
          'unknown';
        resolved = true;
        reject(new Error(`Google sign-in was not displayed (${reason})`));
      }
    });
  });
};
