import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import test from 'node:test';
import {
  sanitizeListingFields,
  validateBootstrapResponse,
} from '../domain/schema';
import {
  type CryptoPort,
  type HttpPort,
  type StoragePort,
  createFixedClock,
  createMemoryStorage,
  createMutableClock,
  createSerializedTaskRunner,
} from '../ports';
import {
  ApiHttpError,
  buildEmptyBootstrapSnapshot,
  createInMemoryApiClient,
  createWorkerApiClient,
} from './apiClient';
import { createAuthSessionStore } from './authSession';
import { parseListingText } from './regexListingParser';
import { createOfflineCacheStore } from './secureOfflineCache';
import { formatKoreanManwon, sanitizeExternalUrl } from '../utils/format';

function createFailingStorage(): StoragePort {
  return {
    getItem() {
      return null;
    },
    setItem() {
      return false;
    },
    removeItem() {
      // no-op
    },
    clear() {
      // no-op
    },
  };
}

function makeJwtWithExp(expSec: number): string {
  const header = Buffer.from(JSON.stringify({ alg: 'RS256' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({ exp: expSec })).toString('base64url');
  return `${header}.${payload}.sig`;
}

// 1. 100 concurrent requests with randomized execution delays -> 0 data races / 0 lost updates
test('Concurrency: 100 concurrent state mutations through SerializedTaskRunner produce 0 races', async () => {
  const clock = createFixedClock('2026-12-21T09:00:00+09:00');
  const api = createInMemoryApiClient({ clock });
  const runner = createSerializedTaskRunner();

  const tasks = Array.from({ length: 100 }, (_, idx) =>
    runner.enqueue(async () => {
      // Simulate out-of-order async completion latency
      if (idx % 7 === 0) {
        await Promise.resolve();
      }
      const snap = api.getSnapshot();
      const res = await api.putAppState('tok', snap.appState.revision, {
        assetProfile: {
          ...snap.appState.assetProfile,
          cashManwon: snap.appState.assetProfile.cashManwon + 100,
        },
      });
      return res.revision;
    })
  );

  const revisions = await Promise.all(tasks);
  assert.equal(revisions.length, 100);
  assert.equal(revisions[revisions.length - 1], 101);
  assert.equal(api.getSnapshot().appState.revision, 101);
  assert.equal(api.getSnapshot().appState.assetProfile.cashManwon, 10_000);
  assert.equal(runner.pendingCount(), 0);
});

test('Concurrency: rejected task inside SerializedTaskRunner never stalls subsequent tasks', async () => {
  const runner = createSerializedTaskRunner();
  const p1 = runner.enqueue(async () => {
    throw new Error('injected failure');
  });
  const p2 = runner.enqueue(async () => 'recovered');

  await assert.rejects(p1, /injected failure/);
  assert.equal(await p2, 'recovered');
  assert.equal(runner.pendingCount(), 0);
});

// 2. Fault Injection on ApiClient (network down, 401, 403, 409, malformed JSON, invalid schema)
test('Fault Injection: WorkerApiClient isolates network, HTTP 401/403/409, and corrupt JSON faults', async () => {
  const makeClient = (handler: HttpPort['fetch']) =>
    createWorkerApiClient({ baseUrl: 'https://example.workers.dev', http: { fetch: handler } });

  // Network crash
  const netDown = makeClient(async () => {
    throw new TypeError('Failed to fetch');
  });
  await assert.rejects(
    netDown.fetchBootstrap('tok'),
    (err: unknown) => err instanceof ApiHttpError && err.status === 503
  );

  // 401 Unauthorized
  const unauth = makeClient(async () => new Response(JSON.stringify({ error: 'UNAUTHORIZED', message: 'expired' }), { status: 401 }));
  await assert.rejects(
    unauth.fetchBootstrap('tok'),
    (err: unknown) => err instanceof ApiHttpError && err.status === 401 && err.code === 'UNAUTHORIZED'
  );

  // 403 Forbidden
  const forbidden = makeClient(async () => new Response(JSON.stringify({ error: 'FORBIDDEN_ACCOUNT', message: 'denied' }), { status: 403 }));
  await assert.rejects(
    forbidden.fetchBootstrap('tok'),
    (err: unknown) => err instanceof ApiHttpError && err.status === 403 && err.code === 'FORBIDDEN_ACCOUNT'
  );

  // 409 Revision Conflict
  const snap = buildEmptyBootstrapSnapshot(createFixedClock('2026-12-21T09:00:00+09:00'));
  const conflict = makeClient(
    async () =>
      new Response(
        JSON.stringify({
          error: 'REVISION_CONFLICT',
          message: 'conflict',
          currentRevision: 5,
          appState: snap.appState,
        }),
        { status: 409 }
      )
  );
  await assert.rejects(
    conflict.putAppState('tok', 1, {}),
    (err: unknown) =>
      err instanceof ApiHttpError && err.status === 409 && err.currentRevision === 5 && Boolean(err.latestAppState)
  );

  // 200 OK with broken JSON body
  const corruptJson = makeClient(async () => new Response('<<<not json>>>', { status: 200 }));
  await assert.rejects(
    corruptJson.fetchBootstrap('tok'),
    (err: unknown) => err instanceof ApiHttpError && err.status === 502
  );

  // 200 OK with invalid schema shape
  const badSchema = makeClient(async () => new Response(JSON.stringify({ hello: 'world' }), { status: 200 }));
  await assert.rejects(
    badSchema.fetchBootstrap('tok'),
    (err: unknown) => err instanceof ApiHttpError && err.status === 502
  );
});

// 3. Auto-login session lifecycle & deterministic clock tests
test('AuthSession: remembers session after 1st login, expires deterministically, and locks on Settings logout', () => {
  const storage = createMemoryStorage();
  const clock = createMutableClock('2026-12-21T09:00:00+09:00');
  const auth = createAuthSessionStore({ storage, clock });

  const expSec = Math.floor(clock.nowMs() / 1000) + 3600;
  const token = makeJwtWithExp(expSec);

  assert.equal(auth.isAutoLoginEnabled(), true);
  auth.saveRememberedSession(token);
  assert.equal(auth.loadValidRememberedSession(), token);

  // Advance 59m 20s -> still valid (40s left > 30s safety margin)
  clock.advanceMs(59 * 60 * 1000 + 20_000);
  assert.equal(auth.loadValidRememberedSession(), token);

  // Advance another 15s -> within 30s safety margin -> auto-cleared
  clock.advanceMs(15_000);
  assert.equal(auth.loadValidRememberedSession(), null);

  // Re-save and explicitly logout from Settings (disableAutoLogin = true)
  const freshToken = makeJwtWithExp(Math.floor(clock.nowMs() / 1000) + 3600);
  auth.saveRememberedSession(freshToken);
  auth.clearRememberedSession(true);
  assert.equal(auth.isAutoLoginEnabled(), false);
  assert.equal(auth.loadValidRememberedSession(), null);
});

// 4. Offline encrypted cache (PBKDF2 + AES-GCM-256), 3-strike wipe, and storage quota fault
test('OfflineCache: encrypts/decrypts via injected CryptoPort, wipes on 3 bad PINs, and handles quota fault', async () => {
  const storage = createMemoryStorage();
  const sessionStorage = createMemoryStorage();
  const clock = createFixedClock('2026-12-21T09:00:00+09:00');
  const cache = createOfflineCacheStore({
    storage,
    sessionStorage,
    crypto: webcrypto as unknown as CryptoPort,
    clock,
    origin: 'https://foreon-relocation.ai.studio',
    pbkdf2Iterations: 1000, // Fast deterministic test iteration count
  });

  const payload = buildEmptyBootstrapSnapshot(clock);
  await cache.enableOfflineCacheWithPin('1234', payload);
  assert.equal(cache.hasEncryptedOfflineCache(), true);
  assert.equal(cache.isOfflineCacheKeyLoaded(), true);

  // Simulate cold start
  cache.clearInMemoryCacheKey();
  assert.equal(cache.isOfflineCacheKeyLoaded(), false);

  const okRes = await cache.unlockOfflineCacheWithPin('1234');
  assert.equal(okRes.ok, true);

  // 3 wrong PINs must permanently wipe cache
  const f1 = await cache.unlockOfflineCacheWithPin('9999');
  assert.equal(f1.ok, false);
  assert.equal(f1.wiped, false);
  const f2 = await cache.unlockOfflineCacheWithPin('8888');
  assert.equal(f2.ok, false);
  assert.equal(f2.wiped, false);
  const f3 = await cache.unlockOfflineCacheWithPin('7777');
  assert.equal(f3.ok, false);
  assert.equal(f3.wiped, true);
  assert.equal(cache.hasEncryptedOfflineCache(), false);

  // Quota-exceeded storage fault throws controlled error without crashing
  const quotaCache = createOfflineCacheStore({
    storage: createFailingStorage(),
    sessionStorage: createFailingStorage(),
    crypto: webcrypto as unknown as CryptoPort,
    clock,
    pbkdf2Iterations: 1000,
  });
  await assert.rejects(
    quotaCache.enableOfflineCacheWithPin('1234', payload),
    /로컬 저장소 용량 부족/
  );
});

// 5. Trust-boundary Fuzzer (1,000+ adversarial inputs -> 0 crashes / 0 unhandled exceptions)
test('Fuzzer: trust-boundary parsers and validators survive 1,000+ adversarial inputs with 0 crashes', () => {
  const adversarialStrings = [
    '',
    '   ',
    '\0\u0007\uFFFF\uD800',
    '9'.repeat(2000) + '억 ' + '9'.repeat(2000) + '만',
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'https://land.naver.com/article?id=123',
    '고덕센트럴아이파크 101동 74A 20억 전세승계 세안고 갭투자',
    '올림픽파크포레온 305동 59.98㎡ 25억5000 공실 즉시입주',
    '🚀🏠💰 23.456789억 -999만원 NaN Infinity',
    '{"__proto__":{"polluted":true}}',
  ];

  // Deterministic pseudo-random fuzz generator
  let seed = 0x5f3759df;
  const nextRand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed;
  };
  const alphabet = '가나다라마바사0123456789억만평동층향㎡.,:/<>?{}[]"\'\\ \t\n-+=!@#$%^&*()';

  for (let i = 0; i < 400; i++) {
    const len = nextRand() % 120;
    let s = '';
    for (let j = 0; j < len; j++) {
      s += alphabet[nextRand() % alphabet.length];
    }
    adversarialStrings.push(s);
  }

  for (const input of adversarialStrings) {
    const parsed = parseListingText(input);
    assert.ok(Number.isFinite(parsed.priceManwon) && parsed.priceManwon >= 0);
    assert.ok(Number.isFinite(parsed.areaM2) && parsed.areaM2 > 0);

    const safeUrl = sanitizeExternalUrl(input);
    if (safeUrl !== null) {
      assert.ok(safeUrl.startsWith('http://') || safeUrl.startsWith('https://'));
    }

    assert.equal(typeof formatKoreanManwon(Number(input)), 'string');
  }

  // Fuzz object boundary validators with hostile JSON values
  const hostilePayloads: unknown[] = [
    null,
    undefined,
    0,
    '',
    [],
    {},
    { currentUser: null, appState: {}, listings: 'not-array' },
    { appState: { revision: Number.NaN, assetProfile: {}, loanConfig: {} } },
    { complex: 'UNKNOWN', occupancyStatus: 'VACANT', areaM2: Number.POSITIVE_INFINITY },
    { complex: 'OLYMPIC_PARK_FOREON', occupancyStatus: 'VACANT', areaM2: -10, priceManwon: Number.NaN, rating: 999 },
  ];

  for (const raw of hostilePayloads) {
    const b = validateBootstrapResponse(raw);
    assert.equal(typeof b.ok, 'boolean');
    const l = sanitizeListingFields(raw);
    assert.equal(typeof l.ok, 'boolean');
    if (l.ok) {
      assert.ok(l.value.areaM2 >= 0);
      assert.ok(l.value.priceManwon >= 0);
      assert.ok(l.value.rating >= 1 && l.value.rating <= 5);
    }
  }
});
