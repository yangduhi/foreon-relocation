import type {
  AppStatePayload,
  AppStateRecord,
  BootstrapResponse,
  ChecklistItem,
  ListingItem,
  RuleConfig,
} from '../types/domain';

/**
 * Clock abstraction so all time-dependent logic is 100% deterministic in tests.
 */
export interface ClockPort {
  nowMs(): number;
  nowDate(): Date;
}

export const systemClock: ClockPort = {
  nowMs: () => Date.now(),
  nowDate: () => new Date(),
};

export function createFixedClock(isoOrMs: string | number): ClockPort {
  let currentMs = typeof isoOrMs === 'number' ? isoOrMs : Date.parse(isoOrMs);
  return {
    nowMs: () => currentMs,
    nowDate: () => new Date(currentMs),
  };
}

export interface MutableClockPort extends ClockPort {
  advanceMs(deltaMs: number): void;
  setMs(nextMs: number): void;
}

export function createMutableClock(isoOrMs: string | number): MutableClockPort {
  let currentMs = typeof isoOrMs === 'number' ? isoOrMs : Date.parse(isoOrMs);
  return {
    nowMs: () => currentMs,
    nowDate: () => new Date(currentMs),
    advanceMs: (deltaMs: number) => {
      currentMs += deltaMs;
    },
    setMs: (nextMs: number) => {
      currentMs = nextMs;
    },
  };
}

/**
 * Key-value storage abstraction isolating browser localStorage/sessionStorage.
 * Every operation fails safely without throwing on quota/private-mode errors.
 */
export interface StoragePort {
  getItem(key: string): string | null;
  setItem(key: string, value: string): boolean;
  removeItem(key: string): void;
  clear(): void;
}

export function createBrowserStorage(kind: 'local' | 'session'): StoragePort {
  const resolve = (): Storage | null => {
    try {
      if (typeof window === 'undefined') return null;
      return kind === 'local' ? window.localStorage : window.sessionStorage;
    } catch {
      return null;
    }
  };
  return {
    getItem(key: string): string | null {
      try {
        return resolve()?.getItem(key) ?? null;
      } catch {
        return null;
      }
    },
    setItem(key: string, value: string): boolean {
      try {
        const s = resolve();
        if (!s) return false;
        s.setItem(key, value);
        return true;
      } catch {
        return false;
      }
    },
    removeItem(key: string): void {
      try {
        resolve()?.removeItem(key);
      } catch {
        // ignore storage errors
      }
    },
    clear(): void {
      try {
        resolve()?.clear();
      } catch {
        // ignore storage errors
      }
    },
  };
}

export function createMemoryStorage(initial?: Record<string, string>): StoragePort {
  const map = new Map<string, string>(Object.entries(initial ?? {}));
  return {
    getItem: (key) => (map.has(key) ? map.get(key)! : null),
    setItem: (key, value) => {
      map.set(key, String(value));
      return true;
    },
    removeItem: (key) => {
      map.delete(key);
    },
    clear: () => {
      map.clear();
    },
  };
}

/**
 * Minimal HTTP transport abstraction for API client and fault injection.
 */
export interface HttpPort {
  fetch(input: string, init?: RequestInit): Promise<Response>;
}

export const browserHttpPort: HttpPort = {
  fetch: (input, init) => globalThis.fetch(input, init),
};

/**
 * Web Crypto abstraction for offline cache encryption and deterministic tests.
 */
export interface CryptoPort {
  subtle: SubtleCrypto;
  getRandomValues<T extends ArrayBufferView<ArrayBuffer>>(array: T): T;
}

export function getDefaultCryptoPort(): CryptoPort {
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.subtle) {
    return globalThis.crypto;
  }
  throw new Error('Web Crypto API is unavailable in this environment.');
}

/**
 * Backend REST API port — swap Cloudflare Worker, Dev Sandbox, or In-Memory mock
 * without touching business logic or UI components.
 */
export type CreateListingInput = Omit<
  ListingItem,
  'id' | 'firstSeenAtKst' | 'observedAtKst' | 'priceHistory'
>;

export interface ApiPort {
  fetchBootstrap(idToken: string): Promise<BootstrapResponse>;
  putAppState(
    idToken: string,
    expectedRevision: number,
    patch: Partial<AppStatePayload>
  ): Promise<{ revision: number; updatedAt: string; appState: AppStateRecord }>;
  postCheckBriefing(idToken: string): Promise<{ lastCheckedAtKst: string }>;
  postListing(idToken: string, input: CreateListingInput): Promise<{ item: ListingItem }>;
  patchListing(
    idToken: string,
    id: string,
    patch: Partial<
      Pick<ListingItem, 'notes' | 'rating' | 'kbAssessedPriceManwon' | 'occupancyStatus' | 'isActive'>
    >
  ): Promise<{ item: ListingItem }>;
  postAckPolicyAlert(
    idToken: string,
    id: string
  ): Promise<{ id: string; acknowledgedHashes: string[] }>;
  postApplyRuleConfig(
    idToken: string,
    payload: { alertId?: string; nextVersion: string; patch: Partial<RuleConfig> }
  ): Promise<{ ruleConfig: RuleConfig }>;
  putChecklistItem(
    idToken: string,
    id: string,
    patch: Partial<Pick<ChecklistItem, 'owner' | 'completed' | 'dueDate' | 'memo'>>
  ): Promise<{ item: ChecklistItem }>;
}

/**
 * FIFO async task serializer that eliminates data races across concurrent mutations
 * while isolating individual task failures so one rejection never stalls subsequent work.
 */
export interface SerializedTaskRunner {
  enqueue<T>(task: () => Promise<T>): Promise<T>;
  pendingCount(): number;
}

export function createSerializedTaskRunner(): SerializedTaskRunner {
  let tail: Promise<unknown> = Promise.resolve();
  let pending = 0;

  return {
    enqueue<T>(task: () => Promise<T>): Promise<T> {
      pending += 1;
      const next = tail.then(
        () => task(),
        () => task()
      );
      tail = next.then(
        () => {
          pending -= 1;
        },
        () => {
          pending -= 1;
        }
      );
      return next;
    },
    pendingCount: () => pending,
  };
}
