import assert from "node:assert/strict";
import test from "node:test";
import {
  ANALYZER_CACHE_STORAGE_KEY,
  ANALYZER_CACHE_TTL_MS,
  ANALYZER_CACHE_VERSION,
  canonicalizeAnalyzerCacheKey,
  canonicalizeAnalyzerProposalId,
  isValidAnalyzerCacheKey,
  isValidSnapshotAnalyzerTarget,
  loadAnalyzerCache,
  makeAnalyzerCacheKey,
  parseAnalyzerCache,
  resetAnalyzerMemoryCacheForTest,
  saveAnalyzerCacheEntry,
} from "@/lib/analyzer-cache";

function createMemoryStorage(): Pick<Storage, "getItem" | "setItem"> {
  const store = new Map<string, string>();
  return {
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

test("analyzer cache saves and loads valid entries across simulated reloads", () => {
  resetAnalyzerMemoryCacheForTest();
  const storage = createMemoryStorage();
  const now = 1_700_000_000_000;
  const key = makeAnalyzerCacheKey("gip-105", "comprehensive");

  saveAnalyzerCacheEntry(
    key,
    {
      response: 'root = Col([Title("GIP-105")])',
      isOfflineFallback: false,
      model: "google/gemini-4-hydrogen-free",
      updatedAt: now,
    },
    storage,
  );

  // Simulate a full page refresh by clearing only the in-memory layer.
  resetAnalyzerMemoryCacheForTest();
  const reloaded = loadAnalyzerCache(storage, now + 5_000);
  assert.ok(reloaded[key]);
  assert.equal(reloaded[key]?.response, 'root = Col([Title("GIP-105")])');
  assert.equal(reloaded[key]?.isOfflineFallback, false);
});

test("parseAnalyzerCache safely rejects corrupt JSON, wrong version, stale entries, and unknown keys", () => {
  const now = 1_700_000_000_000;
  assert.deepEqual(parseAnalyzerCache("{not-json", now), {});
  assert.deepEqual(parseAnalyzerCache(JSON.stringify({ version: 999, entries: {} }), now), {});

  const payload = {
    version: ANALYZER_CACHE_VERSION,
    entries: {
      "gip-105:risk": {
        response: 'root = Col([Title("Fresh Risk Brief")])',
        isOfflineFallback: false,
        model: "google/gemini-4-hydrogen-free",
        updatedAt: now - 1000,
      },
      "gip-105:treasury": {
        response: 'root = Col([Title("Expired")])',
        isOfflineFallback: false,
        model: "google/gemini-4-hydrogen-free",
        updatedAt: now - ANALYZER_CACHE_TTL_MS - 100,
      },
      "unknown-proposal:risk": {
        response: 'root = Col([Title("Invalid Key")])',
        isOfflineFallback: false,
        model: "google/gemini-4-hydrogen-free",
        updatedAt: now - 1000,
      },
      "gip-104:voting": {
        response: "   ",
        isOfflineFallback: true,
        model: "offline-fallback",
        updatedAt: now - 1000,
      },
    },
  };

  const parsed = parseAnalyzerCache(JSON.stringify(payload), now);
  assert.deepEqual(Object.keys(parsed), ["gip-105:risk"]);
});

test("loadAnalyzerCache prunes corrupt storage payload safely", () => {
  resetAnalyzerMemoryCacheForTest();
  const storage = createMemoryStorage();
  storage.setItem(ANALYZER_CACHE_STORAGE_KEY, "corrupt-data");

  const loaded = loadAnalyzerCache(storage, 1_700_000_000_000);
  assert.deepEqual(loaded, {});
  const cleanedRaw = storage.getItem(ANALYZER_CACHE_STORAGE_KEY);
  assert.ok(cleanedRaw);
  assert.equal(JSON.parse(cleanedRaw).version, ANALYZER_CACHE_VERSION);
});

test("analyzer cache validates strict snapshot:<64-hex>:<focus> keys and isolates them from AetherDAO demo keys", () => {
  resetAnalyzerMemoryCacheForTest();
  const storage = createMemoryStorage();
  const now = 1_700_000_000_000;
  const hex64 = "a1b2c3d4".repeat(8);
  const prefixedTarget = `snapshot:0x${hex64}`;
  const unprefixedTarget = `snapshot:${hex64}`;

  // Valid Snapshot analyzer targets and cache keys (with or without 0x) across all 4 focus modes
  assert.equal(isValidSnapshotAnalyzerTarget(prefixedTarget), true);
  assert.equal(isValidSnapshotAnalyzerTarget(unprefixedTarget), true);
  for (const focus of ["comprehensive", "risk", "treasury", "voting"] as const) {
    assert.equal(isValidAnalyzerCacheKey(makeAnalyzerCacheKey(prefixedTarget, focus)), true);
    assert.equal(isValidAnalyzerCacheKey(makeAnalyzerCacheKey(unprefixedTarget, focus)), true);
  }

  // Invalid Snapshot keys and targets
  assert.equal(isValidSnapshotAnalyzerTarget("snapshot:0x1234"), false);
  assert.equal(isValidSnapshotAnalyzerTarget(`snapshot:${"a".repeat(63)}`), false);
  assert.equal(isValidSnapshotAnalyzerTarget(`snapshot:${"a".repeat(65)}`), false);
  assert.equal(isValidSnapshotAnalyzerTarget(`snapshot:${"g".repeat(64)}`), false);
  assert.equal(isValidSnapshotAnalyzerTarget("gip-105"), false);
  assert.equal(isValidAnalyzerCacheKey(`snapshot:0x${hex64}:unknown`), false);
  assert.equal(isValidAnalyzerCacheKey(`snapshot:0x${hex64}`), false);
  assert.equal(isValidAnalyzerCacheKey(`snapshot:not-hex:comprehensive`), false);

  // Backward compatibility with existing AetherDAO demo keys and collision-free persistence
  const demoKey = makeAnalyzerCacheKey("gip-105", "risk");
  const snapKey = makeAnalyzerCacheKey(prefixedTarget, "risk");
  assert.equal(isValidAnalyzerCacheKey(demoKey), true);

  saveAnalyzerCacheEntry(
    demoKey,
    {
      response: 'root = Col([Title("AetherDAO GIP-105 Demo")])',
      isOfflineFallback: false,
      model: "google/gemini-4-hydrogen-free",
      updatedAt: now,
    },
    storage,
  );
  saveAnalyzerCacheEntry(
    snapKey,
    {
      response: 'root = Col([Title("Live Snapshot Risk Brief")])',
      isOfflineFallback: false,
      model: "google/gemini-4-hydrogen-free",
      updatedAt: now,
    },
    storage,
  );

  resetAnalyzerMemoryCacheForTest();
  const reloaded = loadAnalyzerCache(storage, now + 1_000);
  assert.equal(reloaded[demoKey]?.response, 'root = Col([Title("AetherDAO GIP-105 Demo")])');
  assert.equal(reloaded[snapKey]?.response, 'root = Col([Title("Live Snapshot Risk Brief")])');
});

test("analyzer cache canonicalizes optional 0x/case 64-hex Snapshot IDs and migrates legacy entries safely", () => {
  resetAnalyzerMemoryCacheForTest();
  const storage = createMemoryStorage();
  const now = 1_700_000_000_000;
  const lowerHex = "a1b2c3d4".repeat(8);
  const upperHex = lowerHex.toUpperCase();
  const canonicalTarget = `snapshot:0x${lowerHex}`;
  const canonicalRiskKey = `snapshot:0x${lowerHex}:risk`;
  const canonicalVotingKey = `snapshot:0x${lowerHex}:voting`;

  // Equivalent Snapshot targets and cache keys canonicalize identically
  assert.equal(canonicalizeAnalyzerProposalId(`snapshot:${upperHex}`), canonicalTarget);
  assert.equal(canonicalizeAnalyzerProposalId(`snapshot:0x${upperHex}`), canonicalTarget);
  assert.equal(canonicalizeAnalyzerProposalId(` snapshot:${lowerHex} `), canonicalTarget);
  assert.equal(canonicalizeAnalyzerProposalId("gip-105"), "gip-105");

  assert.equal(canonicalizeAnalyzerCacheKey(`snapshot:${upperHex}:risk`), canonicalRiskKey);
  assert.equal(canonicalizeAnalyzerCacheKey(`snapshot:0x${upperHex}:risk`), canonicalRiskKey);
  assert.equal(makeAnalyzerCacheKey(`snapshot:${upperHex}`, "risk"), canonicalRiskKey);
  assert.equal(makeAnalyzerCacheKey(`snapshot:0x${upperHex}`, "risk"), canonicalRiskKey);
  assert.equal(makeAnalyzerCacheKey(`snapshot:${lowerHex}`, "risk"), canonicalRiskKey);
  assert.equal(makeAnalyzerCacheKey("gip-105", "risk"), "gip-105:risk");

  // Saving under unprefixed uppercase ID hits under canonical 0x lowercase key across reloads
  saveAnalyzerCacheEntry(
    makeAnalyzerCacheKey(`snapshot:${upperHex}`, "voting"),
    {
      response: 'root = Col([Title("Canonical Voting Brief")])',
      isOfflineFallback: false,
      model: "google/gemini-4-hydrogen-free",
      updatedAt: now,
    },
    storage,
  );
  resetAnalyzerMemoryCacheForTest();
  const reloaded = loadAnalyzerCache(storage, now + 1_000);
  assert.deepEqual(Object.keys(reloaded), [canonicalVotingKey]);
  assert.equal(
    reloaded[makeAnalyzerCacheKey(canonicalTarget, "voting")]?.response,
    'root = Col([Title("Canonical Voting Brief")])',
  );

  // Legacy unprefixed/mixed-case cache entries migrate to canonical key, while newer canonical wins
  const payload = {
    version: ANALYZER_CACHE_VERSION,
    entries: {
      [`snapshot:${upperHex}:voting`]: {
        response: 'root = Col([Title("Legacy Migrated Voting")])',
        isOfflineFallback: false,
        model: "google/gemini-4-hydrogen-free",
        updatedAt: now - 5_000,
      },
      [canonicalRiskKey]: {
        response: 'root = Col([Title("Newer Canonical Risk")])',
        isOfflineFallback: false,
        model: "google/gemini-4-hydrogen-free",
        updatedAt: now - 1_000,
      },
      [`snapshot:${upperHex}:risk`]: {
        response: 'root = Col([Title("Older Legacy Risk")])',
        isOfflineFallback: false,
        model: "google/gemini-4-hydrogen-free",
        updatedAt: now - 9_000,
      },
      "gip-105:comprehensive": {
        response: 'root = Col([Title("AetherDAO GIP-105 Compat")])',
        isOfflineFallback: false,
        model: "google/gemini-4-hydrogen-free",
        updatedAt: now - 2_000,
      },
    },
  };

  const parsed = parseAnalyzerCache(JSON.stringify(payload), now);
  assert.equal(parsed[canonicalVotingKey]?.response, 'root = Col([Title("Legacy Migrated Voting")])');
  assert.equal(parsed[canonicalRiskKey]?.response, 'root = Col([Title("Newer Canonical Risk")])');
  assert.equal(parsed["gip-105:comprehensive"]?.response, 'root = Col([Title("AetherDAO GIP-105 Compat")])');
  assert.equal(Object.keys(parsed).length, 3);
});
