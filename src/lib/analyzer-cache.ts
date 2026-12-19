import { DEMO_PROPOSALS } from "@/data/dao-data";
import type { AnalyzerFocus } from "@/lib/prompts";

export const ANALYZER_CACHE_STORAGE_KEY = "govscope:analyzer-cache:v1";
export const ANALYZER_CACHE_VERSION = 1;
export const ANALYZER_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_RESPONSE_CHARS = 200_000;

export interface AnalyzerCacheEntry {
  response: string;
  isOfflineFallback: boolean;
  model: string;
  updatedAt: number;
}

export type AnalyzerCacheMap = Record<string, AnalyzerCacheEntry>;

interface PersistedAnalyzerCachePayload {
  version: number;
  entries: AnalyzerCacheMap;
}

const VALID_PROPOSAL_IDS = new Set(DEMO_PROPOSALS.map((p) => p.id));
const VALID_FOCUSES = new Set<AnalyzerFocus>(["comprehensive", "risk", "treasury", "voting"]);
const SNAPSHOT_CACHE_KEY_RE =
  /^snapshot:(?:0x)?[a-fA-F0-9]{64}:(?:comprehensive|risk|treasury|voting)$/;
const SNAPSHOT_TARGET_CAPTURE_RE = /^snapshot:(?:0x)?([a-fA-F0-9]{64})$/;
const SNAPSHOT_KEY_CAPTURE_RE =
  /^snapshot:(?:0x)?([a-fA-F0-9]{64}):(comprehensive|risk|treasury|voting)$/;

let memoryCache: AnalyzerCacheMap = {};

export function canonicalizeAnalyzerProposalId(proposalId: string): string {
  const trimmed = proposalId.trim();
  const match = SNAPSHOT_TARGET_CAPTURE_RE.exec(trimmed);
  return match ? `snapshot:0x${match[1].toLowerCase()}` : trimmed;
}

export function canonicalizeAnalyzerCacheKey(key: string): string {
  const trimmed = key.trim();
  const match = SNAPSHOT_KEY_CAPTURE_RE.exec(trimmed);
  return match ? `snapshot:0x${match[1].toLowerCase()}:${match[2]}` : trimmed;
}

export function makeAnalyzerCacheKey(proposalId: string, focus: AnalyzerFocus): string {
  return `${canonicalizeAnalyzerProposalId(proposalId)}:${focus}`;
}

function mergePreferredCacheEntry(
  map: AnalyzerCacheMap,
  rawKey: string,
  value: AnalyzerCacheEntry,
): void {
  const canonicalKey = canonicalizeAnalyzerCacheKey(rawKey);
  const prev = map[canonicalKey];
  const isAlreadyCanonical = rawKey.trim() === canonicalKey;
  if (
    !prev ||
    value.updatedAt > prev.updatedAt ||
    (value.updatedAt === prev.updatedAt && isAlreadyCanonical)
  ) {
    map[canonicalKey] = value;
  }
}

export function isValidSnapshotAnalyzerTarget(proposalId: string): boolean {
  return SNAPSHOT_CACHE_KEY_RE.test(makeAnalyzerCacheKey(proposalId, "comprehensive"));
}

export function isValidAnalyzerCacheKey(key: string): boolean {
  if (SNAPSHOT_CACHE_KEY_RE.test(key)) {
    return true;
  }
  const idx = key.lastIndexOf(":");
  if (idx <= 0) return false;
  const proposalId = key.slice(0, idx);
  const focus = key.slice(idx + 1) as AnalyzerFocus;
  return VALID_PROPOSAL_IDS.has(proposalId) && VALID_FOCUSES.has(focus);
}

export function isValidAnalyzerCacheEntry(
  raw: unknown,
  now = Date.now(),
): raw is AnalyzerCacheEntry {
  if (!raw || typeof raw !== "object") return false;
  const entry = raw as Partial<AnalyzerCacheEntry>;
  if (typeof entry.response !== "string") return false;
  const trimmed = entry.response.trim();
  if (!trimmed || entry.response.length > MAX_RESPONSE_CHARS) return false;
  if (typeof entry.isOfflineFallback !== "boolean") return false;
  if (typeof entry.model !== "string") return false;
  if (typeof entry.updatedAt !== "number" || !Number.isFinite(entry.updatedAt)) return false;
  if (entry.updatedAt <= 0 || entry.updatedAt > now + 60_000) return false;
  if (now - entry.updatedAt > ANALYZER_CACHE_TTL_MS) return false;
  return true;
}

export function parseAnalyzerCache(rawJson: string | null, now = Date.now()): AnalyzerCacheMap {
  if (!rawJson) return {};
  try {
    const parsed = JSON.parse(rawJson) as Partial<PersistedAnalyzerCachePayload> | null;
    if (!parsed || typeof parsed !== "object") return {};
    if (parsed.version !== ANALYZER_CACHE_VERSION) return {};
    if (!parsed.entries || typeof parsed.entries !== "object" || Array.isArray(parsed.entries)) {
      return {};
    }
    const clean: AnalyzerCacheMap = {};
    for (const [key, value] of Object.entries(parsed.entries)) {
      if (isValidAnalyzerCacheKey(key) && isValidAnalyzerCacheEntry(value, now)) {
        mergePreferredCacheEntry(clean, key, value);
      }
    }
    return clean;
  } catch {
    return {};
  }
}

function getSafeStorage(storageOverride?: Pick<Storage, "getItem" | "setItem">): Pick<
  Storage,
  "getItem" | "setItem"
> | null {
  if (storageOverride) return storageOverride;
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadAnalyzerCache(
  storageOverride?: Pick<Storage, "getItem" | "setItem">,
  now = Date.now(),
): AnalyzerCacheMap {
  const storage = getSafeStorage(storageOverride);
  let loaded: AnalyzerCacheMap = {};

  if (storage) {
    try {
      const raw = storage.getItem(ANALYZER_CACHE_STORAGE_KEY);
      loaded = parseAnalyzerCache(raw, now);
      // Prune stale/corrupt storage automatically if raw content differed from cleaned payload.
      if (raw !== null && Object.keys(loaded).length === 0) {
        storage.setItem(
          ANALYZER_CACHE_STORAGE_KEY,
          JSON.stringify({ version: ANALYZER_CACHE_VERSION, entries: {} }),
        );
      }
    } catch {
      loaded = {};
    }
  }

  const merged: AnalyzerCacheMap = { ...loaded };
  for (const [key, value] of Object.entries(memoryCache)) {
    if (isValidAnalyzerCacheKey(key) && isValidAnalyzerCacheEntry(value, now)) {
      mergePreferredCacheEntry(merged, key, value);
    }
  }
  memoryCache = merged;
  return { ...merged };
}

export function saveAnalyzerCacheEntry(
  key: string,
  entry: AnalyzerCacheEntry,
  storageOverride?: Pick<Storage, "getItem" | "setItem">,
): AnalyzerCacheMap {
  const canonicalKey = canonicalizeAnalyzerCacheKey(key);
  if (!isValidAnalyzerCacheKey(canonicalKey) || !isValidAnalyzerCacheEntry(entry, entry.updatedAt)) {
    return loadAnalyzerCache(storageOverride);
  }
  const current = loadAnalyzerCache(storageOverride, entry.updatedAt);
  const next: AnalyzerCacheMap = { ...current, [canonicalKey]: entry };
  memoryCache = next;

  const storage = getSafeStorage(storageOverride);
  if (storage) {
    try {
      const payload: PersistedAnalyzerCachePayload = {
        version: ANALYZER_CACHE_VERSION,
        entries: next,
      };
      storage.setItem(ANALYZER_CACHE_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota / private-mode write failures; memoryCache preserves session state.
    }
  }
  return { ...next };
}

export function resetAnalyzerMemoryCacheForTest(): void {
  memoryCache = {};
}
