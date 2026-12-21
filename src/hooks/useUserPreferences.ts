import { useCallback, useState } from 'react';
import type { PreferredUnit, ViewDensity } from '../utils/userComfort';

interface StoredUxPrefs {
  preferredUnit: PreferredUnit;
  viewDensity: ViewDensity;
  lastSeenSpouseActivityId: number;
}

const STORAGE_KEY = 'foreon_ux_prefs_v1';

function loadPrefs(): StoredUxPrefs {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        preferredUnit: 'ALL',
        viewDensity: 'detailed',
        lastSeenSpouseActivityId: 0,
      };
    }
    const parsed = JSON.parse(raw) as Partial<StoredUxPrefs>;
    return {
      preferredUnit:
        parsed.preferredUnit === 'FOREON_59' || parsed.preferredUnit === 'FOREON_84'
          ? parsed.preferredUnit
          : 'ALL',
      viewDensity: parsed.viewDensity === 'simple' ? 'simple' : 'detailed',
      lastSeenSpouseActivityId:
        typeof parsed.lastSeenSpouseActivityId === 'number'
          ? parsed.lastSeenSpouseActivityId
          : 0,
    };
  } catch {
    return {
      preferredUnit: 'ALL',
      viewDensity: 'detailed',
      lastSeenSpouseActivityId: 0,
    };
  }
}

function savePrefs(next: StoredUxPrefs) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
}

export function useUserPreferences() {
  const [prefs, setPrefs] = useState<StoredUxPrefs>(() => loadPrefs());

  const setPreferredUnit = useCallback((preferredUnit: PreferredUnit) => {
    setPrefs((prev) => {
      const next = { ...prev, preferredUnit };
      savePrefs(next);
      return next;
    });
  }, []);

  const setViewDensity = useCallback((viewDensity: ViewDensity) => {
    setPrefs((prev) => {
      const next = { ...prev, viewDensity };
      savePrefs(next);
      return next;
    });
  }, []);

  const markSpouseActivitySeen = useCallback((activityId: number) => {
    setPrefs((prev) => {
      if (activityId <= prev.lastSeenSpouseActivityId) return prev;
      const next = { ...prev, lastSeenSpouseActivityId: activityId };
      savePrefs(next);
      return next;
    });
  }, []);

  return {
    preferredUnit: prefs.preferredUnit,
    viewDensity: prefs.viewDensity,
    lastSeenSpouseActivityId: prefs.lastSeenSpouseActivityId,
    setPreferredUnit,
    setViewDensity,
    markSpouseActivitySeen,
  };
}
