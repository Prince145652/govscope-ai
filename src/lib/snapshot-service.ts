import {
  ALLOWED_SNAPSHOT_SPACES,
  type AllowedSnapshotSpaceId,
  type LiveSnapshotProposal,
  LiveSnapshotVote,
  SnapshotAnalysisDossier,
  SnapshotChoiceScore,
  SnapshotFilterState,
  SnapshotOutcomeSummary,
  SnapshotProposalDetail,
  SnapshotProposalRaw,
  SnapshotProposalsPage,
  SnapshotProposalState,
  SnapshotSpaceRaw,
  SnapshotVoteRaw,
  WeightedChoiceAllocation,
} from "@/lib/snapshot-types";

export const SNAPSHOT_GRAPHQL_URL = "https://hub.snapshot.org/graphql";
export const SNAPSHOT_FETCH_TIMEOUT_MS = 8_000;
export const SNAPSHOT_PROPOSALS_TTL_MS = 60_000;
const MAX_CACHE_ENTRIES = 200;

const SPACE_ID_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
const PROPOSAL_ID_RE = /^(?:0x[a-fA-F0-9]{64}|[a-zA-Z0-9_-]{8,128})$/;
const HEX64_PROPOSAL_ID_RE = /^(?:0x)?([a-fA-F0-9]{64})$/;

export class SnapshotServiceError extends Error {
  readonly status: number;

  constructor(message: string, status = 502) {
    super(message);
    this.name = "SnapshotServiceError";
    this.status = status;
  }
}

interface CacheEntry {
  value: unknown;
  expiresAt: number;
}

const responseCache = new Map<string, CacheEntry>();
const inFlightRequests = new Map<string, Promise<unknown>>();

export function resetSnapshotCacheForTest(): void {
  responseCache.clear();
  inFlightRequests.clear();
}

const ALLOWED_SNAPSHOT_SPACE_SET = new Set<string>(ALLOWED_SNAPSHOT_SPACES);

export function normalizeSnapshotSpaceId(raw: string): string | null {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || trimmed.length > 100) return null;
  return SPACE_ID_RE.test(trimmed) ? trimmed : null;
}

export function isAllowedSnapshotSpaceId(raw: string): raw is AllowedSnapshotSpaceId {
  const normalized = normalizeSnapshotSpaceId(raw);
  return normalized !== null && ALLOWED_SNAPSHOT_SPACE_SET.has(normalized);
}

export function stripSnapshotPrefix(raw: string): string {
  const trimmed = raw.trim();
  return trimmed.startsWith("snapshot:") ? trimmed.slice("snapshot:".length) : trimmed;
}

export function normalizeSnapshotProposalId(raw: string): string | null {
  const stripped = stripSnapshotPrefix(raw);
  if (!stripped) return null;
  const hexMatch = HEX64_PROPOSAL_ID_RE.exec(stripped);
  if (hexMatch) {
    return `0x${hexMatch[1].toLowerCase()}`;
  }
  if (!PROPOSAL_ID_RE.test(stripped)) return null;
  return stripped;
}

export function toSnapshotAnalyzerId(proposalId: string): string {
  const normalized = normalizeSnapshotProposalId(proposalId);
  return normalized ? `snapshot:${normalized}` : proposalId;
}

export function isSnapshotAnalyzerId(value: string): boolean {
  return value.startsWith("snapshot:") && normalizeSnapshotProposalId(value) !== null;
}

export function sanitizeSnapshotHttpUrl(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

const SAFE_GOVERNANCE_OPEN_HOSTS = new Set<string>([
  "snapshot.org",
  "snapshot.box",
  "governance.aave.com",
  "gov.aave.com",
  "forum.arbitrum.foundation",
  "docs.arbitrum.foundation",
  "docs.aave.com",
]);

/**
 * Strict client-action guard for model-emitted `open_url` actions:
 * enforces HTTPS without embedded credentials or non-default ports, and restricts
 * destinations to official Snapshot hash routes and curated Aave/Arbitrum governance hosts.
 */
export function getSafeGovernanceOpenUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return null;
    if (parsed.port !== "") return null;
    if (parsed.username || parsed.password) return null;
    const host = parsed.hostname.toLowerCase();
    if (!SAFE_GOVERNANCE_OPEN_HOSTS.has(host)) return null;
    if (host === "snapshot.org" || host === "snapshot.box") {
      const validRootPath = parsed.pathname === "/" || parsed.pathname === "";
      if (!validRootPath) return null;
      if (parsed.hash && !parsed.hash.startsWith("#/")) return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function formatSnapshotVotingPower(vp: number, symbol?: string): string {
  if (!Number.isFinite(vp) || vp <= 0) return symbol ? `0 ${symbol}` : "0";
  const abs = Math.abs(vp);
  let numStr: string;
  if (abs >= 1_000_000_000) numStr = `${(vp / 1_000_000_000).toFixed(2)}B`;
  else if (abs >= 1_000_000) numStr = `${(vp / 1_000_000).toFixed(2)}M`;
  else if (abs >= 1_000) numStr = `${(vp / 1_000).toFixed(2)}K`;
  else if (abs >= 10) numStr = vp.toFixed(1);
  else numStr = vp.toFixed(2);
  return symbol ? `${numStr} ${symbol}` : numStr;
}

function resolveChoiceIndexLabel(index: number, choices: string[]): string {
  if (!Number.isInteger(index) || index < 1) return `Choice #${String(index)}`;
  const label = choices[index - 1]?.trim();
  return label || `Choice #${index}`;
}

function parseNumericWeight(value: unknown): number {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : Number.NaN;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return Number.NaN;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : Number.NaN;
  }
  return Number.NaN;
}

export function parseWeightedVoteAllocations(
  choice: unknown,
  choices: string[],
): WeightedChoiceAllocation[] | undefined {
  if (!choice || typeof choice !== "object" || Array.isArray(choice)) {
    return undefined;
  }

  const entries = Object.entries(choice as Record<string, unknown>)
    .map(([k, v]) => ({
      idx: Number(k),
      rawKey: k,
      rawWeight: parseNumericWeight(v),
    }))
    .filter((item) => Number.isFinite(item.rawWeight) && item.rawWeight > 0)
    .sort((a, b) => b.rawWeight - a.rawWeight);

  if (entries.length === 0) return [];
  const totalWeight = entries.reduce((sum, item) => sum + item.rawWeight, 0);

  return entries.map((item) => ({
    choiceIndex: Number.isInteger(item.idx) ? item.idx : -1,
    label: Number.isInteger(item.idx)
      ? resolveChoiceIndexLabel(item.idx, choices)
      : item.rawKey,
    rawWeight: item.rawWeight,
    relativePct: totalWeight > 0 ? Number(((item.rawWeight / totalWeight) * 100).toFixed(1)) : 0,
  }));
}

/**
 * Preserves Snapshot's original choice semantics across single-choice/basic (integer),
 * approval/ranked-choice (integer array), and weighted/quadratic (choice-weight map).
 */
export function formatSnapshotVoteChoice(choice: unknown, choices: string[]): string {
  if (typeof choice === "number" && Number.isFinite(choice)) {
    return resolveChoiceIndexLabel(choice, choices);
  }

  if (typeof choice === "string") {
    const trimmed = choice.trim();
    if (!trimmed) return "Unspecified";
    if (/^\d+$/.test(trimmed)) {
      return resolveChoiceIndexLabel(Number(trimmed), choices);
    }
    if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
      try {
        return formatSnapshotVoteChoice(JSON.parse(trimmed), choices);
      } catch {
        return trimmed;
      }
    }
    return trimmed;
  }

  if (Array.isArray(choice)) {
    if (choice.length === 0) return "No choice selected";
    const labels = choice.map((entry) =>
      typeof entry === "number"
        ? resolveChoiceIndexLabel(entry, choices)
        : formatSnapshotVoteChoice(entry, choices),
    );
    return labels.join(", ");
  }

  const allocations = parseWeightedVoteAllocations(choice, choices);
  if (allocations) {
    if (allocations.length === 0) return "No weighted choice";
    return allocations
      .map((item) => `${item.label} (wt ${item.rawWeight}, ${item.relativePct}% rel. alloc.)`)
      .join(", ");
  }

  return "Unspecified";
}

function normalizeState(rawState: string | null | undefined): SnapshotProposalState {
  if (rawState === "active" || rawState === "pending" || rawState === "closed") {
    return rawState;
  }
  return "unknown";
}

function toIsoDate(epochSec: number | null | undefined): string {
  if (typeof epochSec !== "number" || !Number.isFinite(epochSec) || epochSec <= 0) {
    return "Unknown";
  }
  const date = new Date(epochSec * 1000);
  if (Number.isNaN(date.getTime())) {
    return "Unknown";
  }
  return date.toISOString().slice(0, 10);
}

/**
 * Evaluates Snapshot proposal status & quorum conservatively:
 * - Unknown/missing states remain "unknown" (never coerced to "closed").
 * - Only quorumType === "default" supports `scores_total >= quorum`; other quorum types
 *   (e.g. "rejection", custom, or missing) report `quorumVerified: false` and `quorumMet: null`.
 * - `established` stays `false` because Snapshot Hub does not publish an authoritative passed/rejected verdict.
 */
export function computeSnapshotOutcome(
  state: SnapshotProposalState,
  choiceScores: SnapshotChoiceScore[],
  scoresTotal: number,
  quorum: number,
  rawQuorumType?: string,
): SnapshotOutcomeSummary {
  const quorumConfigured = quorum > 0;
  const normalizedQuorumType = (rawQuorumType ?? "").trim().toLowerCase();
  const quorumVerified = quorumConfigured && normalizedQuorumType === "default";
  const quorumMet = quorumVerified ? scoresTotal >= quorum : null;
  const quorumPct =
    quorumVerified && quorum > 0
      ? Number(Math.min(200, (scoresTotal / quorum) * 100).toFixed(1))
      : null;

  const sorted = [...choiceScores].sort((a, b) => b.score - a.score);
  const top = sorted[0];
  const runnerUp = sorted[1];
  const hasScores = scoresTotal > 0 && Boolean(top) && top.score > 0;
  const isTie = Boolean(hasScores && runnerUp && Math.abs(top.score - runnerUp.score) < 1e-9);
  const leadingChoice = hasScores && !isTie ? top.label : null;

  if (state === "unknown") {
    return {
      label: "Status Unverified (Unknown State)",
      established: false,
      quorumConfigured,
      quorumVerified,
      quorumMet,
      quorumPct,
      leadingChoice: null,
      isTie: false,
    };
  }

  if (state === "pending") {
    return {
      label: "Pending (Voting Not Started)",
      established: false,
      quorumConfigured,
      quorumVerified,
      quorumMet,
      quorumPct,
      leadingChoice: null,
      isTie: false,
    };
  }

  if (state === "active") {
    return {
      label: leadingChoice ? `Active · Leading: ${leadingChoice}` : "Active",
      established: false,
      quorumConfigured,
      quorumVerified,
      quorumMet,
      quorumPct,
      leadingChoice,
      isTie,
    };
  }

  // Closed proposals: never infer Passed/Rejected because Snapshot Hub has no authoritative verdict field.
  if (!hasScores) {
    return {
      label: "Closed · No Recorded Tally",
      established: false,
      quorumConfigured,
      quorumVerified,
      quorumMet,
      quorumPct,
      leadingChoice: null,
      isTie: false,
    };
  }

  if (quorumConfigured && !quorumVerified) {
    const qNote = normalizedQuorumType
      ? `Quorum Type "${normalizedQuorumType}" Unverified`
      : "Quorum Type Unspecified";
    return {
      label: leadingChoice ? `Closed · Leading: ${leadingChoice} (${qNote})` : `Closed · ${qNote}`,
      established: false,
      quorumConfigured,
      quorumVerified: false,
      quorumMet: null,
      quorumPct: null,
      leadingChoice,
      isTie,
    };
  }

  if (quorumVerified && quorumMet === false) {
    return {
      label: "Closed · Default Quorum Not Met (Outcome Unverified)",
      established: false,
      quorumConfigured,
      quorumVerified: true,
      quorumMet: false,
      quorumPct,
      leadingChoice,
      isTie,
    };
  }

  if (isTie) {
    return {
      label: quorumVerified ? "Closed · Tied (Default Quorum Met)" : "Closed · Tied",
      established: false,
      quorumConfigured,
      quorumVerified,
      quorumMet,
      quorumPct,
      leadingChoice: null,
      isTie: true,
    };
  }

  if (quorumVerified && quorumMet === true && leadingChoice) {
    return {
      label: `Closed · Leading: ${leadingChoice} (Default Quorum Met · Outcome Unverified)`,
      established: false,
      quorumConfigured,
      quorumVerified: true,
      quorumMet: true,
      quorumPct,
      leadingChoice,
      isTie: false,
    };
  }

  return {
    label: leadingChoice
      ? `Closed · Leading: ${leadingChoice} (Quorum N/A)`
      : "Closed · Outcome Unverified",
    established: false,
    quorumConfigured,
    quorumVerified,
    quorumMet,
    quorumPct,
    leadingChoice,
    isTie: false,
  };
}

export function normalizeSnapshotProposal(raw: SnapshotProposalRaw): LiveSnapshotProposal {
  const choices = Array.isArray(raw.choices)
    ? raw.choices.map((c, idx) => (typeof c === "string" && c.trim() ? c.trim() : `Choice #${idx + 1}`))
    : [];
  const rawScores = Array.isArray(raw.scores) ? raw.scores : [];
  const scoresTotal =
    typeof raw.scores_total === "number" && Number.isFinite(raw.scores_total) && raw.scores_total >= 0
      ? raw.scores_total
      : rawScores.reduce((sum, s) => sum + (typeof s === "number" && Number.isFinite(s) ? s : 0), 0);

  const choiceScores: SnapshotChoiceScore[] = choices.map((label, idx) => {
    const rawVal = rawScores[idx];
    const score = typeof rawVal === "number" && Number.isFinite(rawVal) && rawVal >= 0 ? rawVal : 0;
    const pct = scoresTotal > 0 ? Number(((score / scoresTotal) * 100).toFixed(1)) : 0;
    return {
      index: idx + 1,
      label,
      score,
      pct,
    };
  });

  const state = normalizeState(raw.state);
  const quorum =
    typeof raw.quorum === "number" && Number.isFinite(raw.quorum) && raw.quorum >= 0
      ? raw.quorum
      : 0;
  const quorumType = raw.quorumType?.trim() || "";
  const spaceId = raw.space?.id?.trim() || "unknown.eth";
  const spaceName = raw.space?.name?.trim() || spaceId;
  const symbol = raw.symbol?.trim() || raw.space?.symbol?.trim() || "";

  const fallbackSnapshotUrl = `https://snapshot.org/#/${encodeURIComponent(spaceId)}/proposal/${encodeURIComponent(raw.id)}`;
  const snapshotUrl = sanitizeSnapshotHttpUrl(raw.link) ?? fallbackSnapshotUrl;
  const discussionUrl = sanitizeSnapshotHttpUrl(raw.discussion);

  return {
    isDemoData: false,
    source: "snapshot_graphql",
    id: raw.id,
    cacheId: toSnapshotAnalyzerId(raw.id),
    spaceId,
    spaceName,
    symbol,
    title: raw.title?.trim() || "Untitled Proposal",
    body: typeof raw.body === "string" ? raw.body : "",
    votingType: raw.type?.trim() || "single-choice",
    state,
    author: raw.author?.trim() || "Unknown",
    createdAtIso: toIsoDate(raw.created),
    startAtIso: toIsoDate(raw.start),
    endAtIso: toIsoDate(raw.end),
    choices,
    choiceScores,
    scoresTotal,
    scoresState: raw.scores_state?.trim() || "unknown",
    votesCount:
      typeof raw.votes === "number" && Number.isFinite(raw.votes) && raw.votes >= 0 ? raw.votes : 0,
    quorum,
    quorumType,
    outcome: computeSnapshotOutcome(state, choiceScores, scoresTotal, quorum, quorumType),
    snapshotUrl,
    discussionUrl,
  };
}

export function normalizeSnapshotVote(
  raw: SnapshotVoteRaw,
  choices: string[],
  symbol?: string,
): LiveSnapshotVote {
  const vp = typeof raw.vp === "number" && Number.isFinite(raw.vp) && raw.vp >= 0 ? raw.vp : 0;
  const weightedAllocations = parseWeightedVoteAllocations(raw.choice, choices);
  return {
    id: raw.id,
    voter: raw.voter,
    choiceRaw: raw.choice,
    choiceLabel: formatSnapshotVoteChoice(raw.choice, choices),
    ...(weightedAllocations ? { weightedAllocations } : {}),
    vp,
    vpFormatted: formatSnapshotVotingPower(vp, symbol),
    reason: typeof raw.reason === "string" ? raw.reason.trim() : "",
    createdAtIso: toIsoDate(raw.created),
  };
}

function setBoundedCache(key: string, value: unknown, ttlMs: number): void {
  if (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey) responseCache.delete(oldestKey);
  }
  responseCache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

function awaitWithCallerSignal<T>(promise: Promise<T>, callerSignal?: AbortSignal): Promise<T> {
  if (!callerSignal) return promise;
  if (callerSignal.aborted) {
    return Promise.reject(new SnapshotServiceError("Request aborted by caller.", 499));
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      reject(new SnapshotServiceError("Request aborted by caller.", 499));
    };
    callerSignal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (val) => {
        callerSignal.removeEventListener("abort", onAbort);
        resolve(val);
      },
      (err) => {
        callerSignal.removeEventListener("abort", onAbort);
        reject(err);
      },
    );
  });
}

async function fetchSnapshotGraphQL<TData>(
  cacheKey: string,
  ttlMs: number,
  query: string,
  variables: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<TData> {
  if (signal?.aborted) {
    throw new SnapshotServiceError("Request aborted by caller.", 499);
  }

  const now = Date.now();
  const cached = responseCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.value as TData;
  }
  if (cached) {
    responseCache.delete(cacheKey);
  }

  let sharedPromise = inFlightRequests.get(cacheKey) as Promise<TData> | undefined;
  if (!sharedPromise) {
    sharedPromise = (async () => {
      try {
        let res: Response;
        try {
          // Shared upstream fetch uses only the server timeout so one caller's abort cannot cancel others.
          res = await fetch(SNAPSHOT_GRAPHQL_URL, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Accept: "application/json",
            },
            body: JSON.stringify({ query, variables }),
            signal: AbortSignal.timeout(SNAPSHOT_FETCH_TIMEOUT_MS),
            cache: "no-store",
          });
        } catch (err) {
          if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
            throw new SnapshotServiceError("Snapshot Hub request timed out. Please retry.", 504);
          }
          throw new SnapshotServiceError(
            `Failed to reach Snapshot Hub: ${err instanceof Error ? err.message : String(err)}`,
            502,
          );
        }

        if (res.status === 429) {
          throw new SnapshotServiceError(
            "Snapshot Hub rate limit reached (HTTP 429). Please wait a moment and retry.",
            429,
          );
        }
        if (!res.ok) {
          throw new SnapshotServiceError(`Snapshot Hub returned HTTP ${res.status}.`, 502);
        }

        let json: { data?: TData; errors?: Array<{ message?: string }> };
        try {
          json = (await res.json()) as { data?: TData; errors?: Array<{ message?: string }> };
        } catch {
          throw new SnapshotServiceError("Snapshot Hub returned malformed JSON.", 502);
        }

        if (Array.isArray(json.errors) && json.errors.length > 0) {
          const msg = json.errors[0]?.message || "Snapshot GraphQL query failed.";
          throw new SnapshotServiceError(msg, 502);
        }
        if (!json.data) {
          throw new SnapshotServiceError("Snapshot Hub returned an empty response.", 502);
        }

        setBoundedCache(cacheKey, json.data, ttlMs);
        return json.data;
      } finally {
        inFlightRequests.delete(cacheKey);
      }
    })();

    inFlightRequests.set(cacheKey, sharedPromise);
  }

  return awaitWithCallerSignal(sharedPromise, signal);
}

const PROPOSALS_QUERY = `
  query GovScopeSnapshotProposals($space: String!, $where: ProposalWhere!, $first: Int!, $skip: Int!) {
    space(id: $space) {
      id
      name
      symbol
      followersCount
      proposalsCount
    }
    proposals(
      first: $first
      skip: $skip
      where: $where
      orderBy: "created"
      orderDirection: desc
    ) {
      id
      title
      body
      choices
      scores
      scores_total
      scores_state
      votes
      quorum
      quorumType
      type
      state
      start
      end
      created
      author
      link
      discussion
      symbol
      space {
        id
        name
        symbol
      }
    }
  }
`;

const PROPOSAL_DETAIL_QUERY = `
  query GovScopeSnapshotProposalDetail($id: String!, $votesWhere: VoteWhere!, $votesFirst: Int!) {
    proposal(id: $id) {
      id
      title
      body
      choices
      scores
      scores_total
      scores_state
      votes
      quorum
      quorumType
      type
      state
      start
      end
      created
      author
      link
      discussion
      symbol
      space {
        id
        name
        symbol
      }
    }
    votes(
      first: $votesFirst
      skip: 0
      where: $votesWhere
      orderBy: "vp"
      orderDirection: desc
    ) {
      id
      voter
      choice
      vp
      reason
      created
      app
    }
  }
`;

export async function fetchSnapshotProposals(options: {
  space: string;
  state?: SnapshotFilterState | "all";
  first?: number;
  skip?: number;
  signal?: AbortSignal;
}): Promise<SnapshotProposalsPage> {
  const spaceId = normalizeSnapshotSpaceId(options.space);
  if (!spaceId) {
    throw new SnapshotServiceError("Invalid Snapshot space ID.", 400);
  }

  const stateParam =
    options.state && options.state !== "all" ? options.state : undefined;
  const first = Math.max(1, Math.min(25, Math.floor(options.first ?? 12)));
  const skip = Math.max(0, Math.min(200, Math.floor(options.skip ?? 0)));

  const where: { space: string; state?: SnapshotFilterState } = stateParam
    ? { space: spaceId, state: stateParam }
    : { space: spaceId };

  const queryFirst = first + 1;
  const cacheKey = `proposals:${spaceId}:${stateParam ?? "all"}:${first}:${skip}`;

  const data = await fetchSnapshotGraphQL<{
    space: SnapshotSpaceRaw | null;
    proposals: SnapshotProposalRaw[] | null;
  }>(
    cacheKey,
    SNAPSHOT_PROPOSALS_TTL_MS,
    PROPOSALS_QUERY,
    {
      space: spaceId,
      where,
      first: queryFirst,
      skip,
    },
    options.signal,
  );

  if (!data.space) {
    throw new SnapshotServiceError(`Snapshot space "${spaceId}" was not found.`, 404);
  }

  const rawList = Array.isArray(data.proposals) ? data.proposals : [];
  const hasMore = rawList.length > first;
  const pageItems = rawList.slice(0, first).map(normalizeSnapshotProposal);

  return {
    isDemoData: false,
    source: "snapshot_graphql",
    space: {
      id: data.space.id,
      name: data.space.name?.trim() || data.space.id,
      symbol: data.space.symbol?.trim() || "",
      followersCount:
        typeof data.space.followersCount === "number" ? data.space.followersCount : null,
      proposalsCount:
        typeof data.space.proposalsCount === "number" ? data.space.proposalsCount : null,
    },
    proposals: pageItems,
    hasMore,
    skip,
    first,
  };
}

export async function fetchSnapshotProposalDetail(options: {
  proposalId: string;
  votesFirst?: number;
  signal?: AbortSignal;
}): Promise<SnapshotProposalDetail | null> {
  const cleanId = normalizeSnapshotProposalId(options.proposalId);
  if (!cleanId) {
    throw new SnapshotServiceError("Invalid Snapshot proposal ID.", 400);
  }
  const votesFirst = Math.max(1, Math.min(30, Math.floor(options.votesFirst ?? 15)));
  const cacheKey = `proposal:${cleanId}:${votesFirst}`;

  const data = await fetchSnapshotGraphQL<{
    proposal: SnapshotProposalRaw | null;
    votes: SnapshotVoteRaw[] | null;
  }>(
    cacheKey,
    SNAPSHOT_PROPOSALS_TTL_MS,
    PROPOSAL_DETAIL_QUERY,
    {
      id: cleanId,
      votesWhere: { proposal: cleanId },
      votesFirst,
    },
    options.signal,
  );

  if (!data.proposal) {
    return null;
  }

  const normalizedProposal = normalizeSnapshotProposal(data.proposal);
  const rawVotes = Array.isArray(data.votes) ? data.votes : [];
  const topVotes = rawVotes.map((v) =>
    normalizeSnapshotVote(v, normalizedProposal.choices, normalizedProposal.symbol),
  );

  return {
    isDemoData: false,
    source: "snapshot_graphql",
    proposal: normalizedProposal,
    topVotes,
  };
}

export async function buildSnapshotAnalysisDossier(
  proposalId: string,
  signal?: AbortSignal,
): Promise<SnapshotAnalysisDossier | null> {
  const detail = await fetchSnapshotProposalDetail({
    proposalId,
    votesFirst: 15,
    signal,
  });
  if (!detail) return null;

  const trimmedBody = detail.proposal.body.trim();
  const bodyTruncated = trimmedBody.length > 4000;
  const bodyExcerpt =
    bodyTruncated ? `${trimmedBody.slice(0, 4000)}…` : trimmedBody;

  return {
    isDemoData: false,
    source: "snapshot_graphql",
    proposal: detail.proposal,
    topVotes: detail.topVotes,
    bodyExcerpt,
    bodyTruncated,
  };
}
