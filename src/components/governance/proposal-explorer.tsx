"use client";

import {
  GovernancePageShell,
  StatusBadge,
  VoteBreakdownBar,
} from "@/components/governance/shared";
import { AlertTriangleIcon, BrainScanIcon, SearchIcon, SparklesIcon } from "@/components/icons";
import { isValidSnapshotAnalyzerTarget } from "@/lib/analyzer-cache";
import type { Proposal, ProposalCategory, ProposalStatus } from "@/lib/dao-types";
import {
  formatCompactUsd,
  formatCompactVotes,
  getProposalVoteMetrics,
  queryProposals,
} from "@/lib/governance-service";
import { toSnapshotAnalyzerId } from "@/lib/snapshot-service";
import {
  ALLOWED_SNAPSHOT_SPACES,
  CURATED_SNAPSHOT_SPACES,
  type AllowedSnapshotSpaceId,
  type LiveSnapshotProposal,
  type LiveSnapshotVote,
  type SnapshotFilterState,
  type SnapshotProposalDetail,
  type SnapshotProposalState,
  type SnapshotProposalsPage,
} from "@/lib/snapshot-types";
import { useEffect, useMemo, useState } from "react";

interface ProposalExplorerProps {
  onAnalyzeProposal: (proposalId: string) => void;
  onDiscussProposal: (proposal: Proposal) => void;
  onAskAi?: (prompt: string) => void;
}

type ExplorerSourceId = "aether-demo" | AllowedSnapshotSpaceId;

const SNAPSHOT_PAGE_SIZE = 10;
const MAX_SNAPSHOT_SKIP = 200;

const SOURCE_TABS: Array<{ id: ExplorerSourceId; label: string; tag: "DEMO DATA" | "LIVE SNAPSHOT" }> = [
  { id: "aether-demo", label: "AetherDAO", tag: "DEMO DATA" },
  ...CURATED_SNAPSHOT_SPACES.map((s) => ({
    id: s.id as ExplorerSourceId,
    label: s.name,
    tag: "LIVE SNAPSHOT" as const,
  })),
];

const STATUS_FILTERS: Array<{ id: ProposalStatus | "all"; label: string }> = [
  { id: "all", label: "All" },
  { id: "active", label: "Active" },
  { id: "passed", label: "Passed" },
  { id: "rejected", label: "Rejected" },
  { id: "pending", label: "Pending" },
];

const SNAPSHOT_STATE_FILTERS: Array<{ id: SnapshotFilterState | "all"; label: string }> = [
  { id: "all", label: "All" },
  { id: "active", label: "Active" },
  { id: "pending", label: "Pending" },
  { id: "closed", label: "Closed" },
];

const CATEGORIES: Array<ProposalCategory | "all"> = [
  "all",
  "Treasury",
  "Security",
  "Governance",
  "Protocol",
  "Ecosystem",
];

const VALID_SNAPSHOT_STATES = new Set<SnapshotProposalState>([
  "pending",
  "active",
  "closed",
  "unknown",
]);
const ALLOWED_SPACE_SET = new Set<string>(ALLOWED_SNAPSHOT_SPACES);
const SNAPSHOT_PROPOSAL_ID_RE = /^(?:0x[a-fA-F0-9]{64}|[a-zA-Z0-9_-]{8,128})$/;

function isAllowedSpace(value: string): value is AllowedSnapshotSpaceId {
  return ALLOWED_SPACE_SET.has(value);
}

function getSnapshotStateBadgeClass(state: SnapshotProposalState): string {
  if (state === "active") return "gs-badge gs-badge--active";
  if (state === "pending") return "gs-badge gs-badge--pending";
  return "gs-category-tag";
}

function getSafeSnapshotProposalUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return null;
    if (parsed.hostname !== "snapshot.org" && parsed.hostname !== "snapshot.box") return null;
    if ((parsed.pathname !== "/" && parsed.pathname !== "") || !parsed.hash.startsWith("#/")) {
      return null;
    }
    if (!parsed.hash.includes("/proposal/")) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function getSafeHttpsUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function isValidLiveSnapshotProposal(
  value: unknown,
  expectedSpace?: AllowedSnapshotSpaceId,
): value is LiveSnapshotProposal {
  if (!value || typeof value !== "object") return false;
  const p = value as Partial<LiveSnapshotProposal>;
  return (
    p.isDemoData === false &&
    p.source === "snapshot_graphql" &&
    typeof p.id === "string" &&
    SNAPSHOT_PROPOSAL_ID_RE.test(p.id) &&
    typeof p.cacheId === "string" &&
    typeof p.spaceId === "string" &&
    isAllowedSpace(p.spaceId) &&
    (!expectedSpace || p.spaceId.toLowerCase() === expectedSpace.toLowerCase()) &&
    typeof p.spaceName === "string" &&
    typeof p.symbol === "string" &&
    typeof p.title === "string" &&
    typeof p.body === "string" &&
    typeof p.votingType === "string" &&
    typeof p.state === "string" &&
    VALID_SNAPSHOT_STATES.has(p.state as SnapshotProposalState) &&
    typeof p.author === "string" &&
    typeof p.createdAtIso === "string" &&
    typeof p.startAtIso === "string" &&
    typeof p.endAtIso === "string" &&
    Array.isArray(p.choices) &&
    p.choices.every((c) => typeof c === "string") &&
    Array.isArray(p.choiceScores) &&
    p.choiceScores.every(
      (item) =>
        Boolean(item) &&
        typeof item === "object" &&
        typeof item.index === "number" &&
        Number.isInteger(item.index) &&
        item.index >= 1 &&
        typeof item.label === "string" &&
        typeof item.score === "number" &&
        Number.isFinite(item.score) &&
        item.score >= 0 &&
        typeof item.pct === "number" &&
        Number.isFinite(item.pct) &&
        item.pct >= 0 &&
        item.pct <= 100,
    ) &&
    typeof p.scoresTotal === "number" &&
    Number.isFinite(p.scoresTotal) &&
    p.scoresTotal >= 0 &&
    typeof p.scoresState === "string" &&
    typeof p.votesCount === "number" &&
    Number.isFinite(p.votesCount) &&
    p.votesCount >= 0 &&
    typeof p.quorum === "number" &&
    Number.isFinite(p.quorum) &&
    p.quorum >= 0 &&
    typeof p.quorumType === "string" &&
    Boolean(p.outcome) &&
    typeof p.outcome === "object" &&
    typeof p.outcome.label === "string" &&
    typeof p.outcome.established === "boolean" &&
    typeof p.outcome.quorumConfigured === "boolean" &&
    typeof p.outcome.quorumVerified === "boolean" &&
    (p.outcome.quorumMet === null || typeof p.outcome.quorumMet === "boolean") &&
    (p.outcome.quorumPct === null ||
      (typeof p.outcome.quorumPct === "number" && Number.isFinite(p.outcome.quorumPct))) &&
    (p.outcome.leadingChoice === null || typeof p.outcome.leadingChoice === "string") &&
    typeof p.outcome.isTie === "boolean" &&
    typeof p.snapshotUrl === "string" &&
    (p.discussionUrl === null || typeof p.discussionUrl === "string")
  );
}

function isValidLiveSnapshotVote(value: unknown): value is LiveSnapshotVote {
  if (!value || typeof value !== "object") return false;
  const v = value as Partial<LiveSnapshotVote>;
  return (
    typeof v.id === "string" &&
    typeof v.voter === "string" &&
    typeof v.choiceLabel === "string" &&
    typeof v.vp === "number" &&
    Number.isFinite(v.vp) &&
    v.vp >= 0 &&
    typeof v.vpFormatted === "string" &&
    typeof v.reason === "string" &&
    typeof v.createdAtIso === "string" &&
    (v.weightedAllocations === undefined ||
      (Array.isArray(v.weightedAllocations) &&
        v.weightedAllocations.every(
          (w) =>
            Boolean(w) &&
            typeof w === "object" &&
            typeof w.choiceIndex === "number" &&
            Number.isInteger(w.choiceIndex) &&
            w.choiceIndex >= 1 &&
            typeof w.label === "string" &&
            typeof w.rawWeight === "number" &&
            Number.isFinite(w.rawWeight) &&
            w.rawWeight >= 0 &&
            typeof w.relativePct === "number" &&
            Number.isFinite(w.relativePct) &&
            w.relativePct >= 0 &&
            w.relativePct <= 100,
        )))
  );
}

function isValidSnapshotProposalsPage(
  value: unknown,
  expectedSpace: AllowedSnapshotSpaceId,
): value is SnapshotProposalsPage {
  if (!value || typeof value !== "object") return false;
  const page = value as Partial<SnapshotProposalsPage>;
  return (
    page.isDemoData === false &&
    page.source === "snapshot_graphql" &&
    Boolean(page.space) &&
    typeof page.space === "object" &&
    typeof page.space.id === "string" &&
    page.space.id.toLowerCase() === expectedSpace &&
    Array.isArray(page.proposals) &&
    page.proposals.every((proposal) => isValidLiveSnapshotProposal(proposal, expectedSpace)) &&
    typeof page.hasMore === "boolean" &&
    typeof page.skip === "number" &&
    typeof page.first === "number"
  );
}

function isValidSnapshotDetailResponse(
  value: unknown,
  expectedProposalId: string,
  expectedSpaceId: AllowedSnapshotSpaceId,
): value is SnapshotProposalDetail {
  if (!value || typeof value !== "object") return false;
  const detail = value as Partial<SnapshotProposalDetail>;
  return (
    detail.isDemoData === false &&
    detail.source === "snapshot_graphql" &&
    isValidLiveSnapshotProposal(detail.proposal, expectedSpaceId) &&
    detail.proposal.id.toLowerCase() === expectedProposalId.toLowerCase() &&
    Array.isArray(detail.topVotes) &&
    detail.topVotes.every(isValidLiveSnapshotVote)
  );
}

export function ProposalExplorer({
  onAnalyzeProposal,
  onDiscussProposal,
  onAskAi,
}: ProposalExplorerProps) {
  const [source, setSource] = useState<ExplorerSourceId>("aether-demo");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<ProposalStatus | "all">("all");
  const [categoryFilter, setCategoryFilter] = useState<ProposalCategory | "all">("all");
  const [selectedId, setSelectedId] = useState<string>("gip-105");

  const [snapshotStateFilter, setSnapshotStateFilter] = useState<SnapshotFilterState | "all">("all");
  const [snapshotSkip, setSnapshotSkip] = useState(0);
  const [snapshotReloadTick, setSnapshotReloadTick] = useState(0);
  const [snapshotSelectedId, setSnapshotSelectedId] = useState<string | null>(null);
  const [snapshotPageState, setSnapshotPageState] = useState<{
    requestKey: string;
    status: "ready" | "error";
    page: SnapshotProposalsPage | null;
    error: string | null;
    isRateLimited: boolean;
  } | null>(null);

  const [detailReloadTick, setDetailReloadTick] = useState(0);
  const [snapshotDetailState, setSnapshotDetailState] = useState<{
    requestKey: string;
    status: "ready" | "error";
    detail: SnapshotProposalDetail | null;
    error: string | null;
    isRateLimited: boolean;
  } | null>(null);

  const isLiveSnapshot = source !== "aether-demo";
  const activeSnapshotSpace: AllowedSnapshotSpaceId | null = isLiveSnapshot ? source : null;
  const listRequestKey = activeSnapshotSpace
    ? `${activeSnapshotSpace}:${snapshotStateFilter}:${snapshotSkip}:${snapshotReloadTick}`
    : "";

  const proposals = useMemo(
    () =>
      queryProposals({
        status: statusFilter,
        category: categoryFilter,
        query: search,
      }),
    [statusFilter, categoryFilter, search],
  );

  const selectedProposal = useMemo(
    () => proposals.find((p) => p.id === selectedId) ?? proposals[0] ?? null,
    [proposals, selectedId],
  );

  const selectedMetrics = useMemo(
    () => (selectedProposal ? getProposalVoteMetrics(selectedProposal) : null),
    [selectedProposal],
  );

  useEffect(() => {
    if (!activeSnapshotSpace || !listRequestKey) return;
    const controller = new AbortController();

    void (async () => {
      try {
        const params = new URLSearchParams({
          action: "proposals",
          space: activeSnapshotSpace,
          state: snapshotStateFilter,
          first: String(SNAPSHOT_PAGE_SIZE),
          skip: String(snapshotSkip),
        });
        const res = await fetch(`/api/snapshot?${params.toString()}`, {
          signal: controller.signal,
        });
        const json: unknown = await res.json();
        if (controller.signal.aborted) return;
        if (!res.ok) {
          const errObj = json as { error?: { message?: string } };
          const msg =
            res.status === 429
              ? errObj?.error?.message ||
                "Snapshot Hub rate limit reached (HTTP 429). Please wait a moment and retry."
              : errObj?.error?.message || `Failed to load Snapshot proposals (${res.status}).`;
          setSnapshotPageState({
            requestKey: listRequestKey,
            status: "error",
            page: null,
            error: msg,
            isRateLimited: res.status === 429,
          });
          return;
        }
        if (!isValidSnapshotProposalsPage(json, activeSnapshotSpace)) {
          throw new Error("Malformed Snapshot proposals response received from /api/snapshot.");
        }
        if (!controller.signal.aborted) {
          setSnapshotPageState({
            requestKey: listRequestKey,
            status: "ready",
            page: json,
            error: null,
            isRateLimited: false,
          });
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        setSnapshotPageState({
          requestKey: listRequestKey,
          status: "error",
          page: null,
          error: err instanceof Error ? err.message : String(err),
          isRateLimited: false,
        });
      }
    })();

    return () => controller.abort();
  }, [activeSnapshotSpace, listRequestKey, snapshotSkip, snapshotStateFilter]);

  const activeListResult =
    activeSnapshotSpace && snapshotPageState?.requestKey === listRequestKey
      ? snapshotPageState
      : null;
  const isListLoading = Boolean(activeSnapshotSpace) && activeListResult === null;
  const snapshotPage = activeListResult?.page ?? null;

  const filteredSnapshotProposals = useMemo(() => {
    if (!snapshotPage) return [];
    const q = search.trim().toLowerCase();
    if (!q) return snapshotPage.proposals;
    return snapshotPage.proposals.filter((p) => {
      const hay = `${p.id} ${p.title} ${p.author} ${p.choices.join(" ")}`.toLowerCase();
      return hay.includes(q);
    });
  }, [search, snapshotPage]);

  const selectedSnapshotSummary = useMemo(() => {
    if (filteredSnapshotProposals.length === 0) return null;
    return (
      filteredSnapshotProposals.find((p) => p.id === snapshotSelectedId) ??
      filteredSnapshotProposals[0]
    );
  }, [filteredSnapshotProposals, snapshotSelectedId]);

  const detailRequestKey =
    isLiveSnapshot && activeSnapshotSpace && selectedSnapshotSummary
      ? `${activeSnapshotSpace}:${selectedSnapshotSummary.id}:${detailReloadTick}`
      : "";

  useEffect(() => {
    if (!detailRequestKey || !selectedSnapshotSummary || !activeSnapshotSpace) return;
    const controller = new AbortController();
    const expectedProposalId = selectedSnapshotSummary.id;
    const expectedSpaceId = activeSnapshotSpace;

    void (async () => {
      try {
        const params = new URLSearchParams({
          action: "proposal",
          id: expectedProposalId,
          votesFirst: "15",
        });
        const res = await fetch(`/api/snapshot?${params.toString()}`, {
          signal: controller.signal,
        });
        const json: unknown = await res.json();
        if (controller.signal.aborted) return;
        if (!res.ok) {
          const errObj = json as { error?: { message?: string } };
          const msg =
            res.status === 429
              ? errObj?.error?.message ||
                "Snapshot Hub rate limit reached (HTTP 429). Please wait a moment and retry."
              : errObj?.error?.message || `Failed to load Snapshot proposal details (${res.status}).`;
          setSnapshotDetailState({
            requestKey: detailRequestKey,
            status: "error",
            detail: null,
            error: msg,
            isRateLimited: res.status === 429,
          });
          return;
        }
        if (!isValidSnapshotDetailResponse(json, expectedProposalId, expectedSpaceId)) {
          throw new Error("Malformed or mismatched Snapshot proposal detail from /api/snapshot.");
        }
        if (!controller.signal.aborted) {
          setSnapshotDetailState({
            requestKey: detailRequestKey,
            status: "ready",
            detail: json,
            error: null,
            isRateLimited: false,
          });
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        setSnapshotDetailState({
          requestKey: detailRequestKey,
          status: "error",
          detail: null,
          error: err instanceof Error ? err.message : String(err),
          isRateLimited: false,
        });
      }
    })();

    return () => controller.abort();
  }, [activeSnapshotSpace, detailRequestKey, selectedSnapshotSummary]);

  const activeDetailResult =
    detailRequestKey && snapshotDetailState?.requestKey === detailRequestKey
      ? snapshotDetailState
      : null;
  const isDetailLoading = Boolean(detailRequestKey) && activeDetailResult === null;
  const snapshotDetail = activeDetailResult?.detail ?? null;
  const activeSnapshotProposal = snapshotDetail?.proposal ?? selectedSnapshotSummary;
  const activeAnalyzerId = activeSnapshotProposal
    ? toSnapshotAnalyzerId(activeSnapshotProposal.id)
    : "";
  const canAnalyzeSnapshot = Boolean(
    activeAnalyzerId && isValidSnapshotAnalyzerTarget(activeAnalyzerId),
  );
  const safeSnapshotUrl = getSafeSnapshotProposalUrl(activeSnapshotProposal?.snapshotUrl);
  const safeDiscussionUrl = getSafeHttpsUrl(activeSnapshotProposal?.discussionUrl);

  const handleSourceChange = (nextSource: ExplorerSourceId) => {
    setSource(nextSource);
    setSnapshotSkip(0);
    setSnapshotSelectedId(null);
  };

  return (
    <GovernancePageShell
      title="Proposal Explorer"
      mobileTitle="Proposals"
      sourceMode={isLiveSnapshot ? "live" : "demo"}
      subtitle={
        isLiveSnapshot
          ? "Inspect LIVE SNAPSHOT proposals from Aave DAO and Arbitrum DAO, choice distributions, recorded voter ballots, and trigger OpenUI AI analysis."
          : "Search governance proposals, inspect For/Against/Abstain consensus, and trigger OpenUI AI risk analysis."
      }
      actions={
        !isLiveSnapshot && selectedProposal ? (
          <button
            type="button"
            className="gs-btn gs-btn--primary"
            onClick={() => onAnalyzeProposal(selectedProposal.id)}
          >
            <BrainScanIcon />
            <span>Analyze {selectedProposal.code} with AI</span>
          </button>
        ) : isLiveSnapshot && activeSnapshotProposal ? (
          <button
            type="button"
            className="gs-btn gs-btn--primary"
            disabled={!canAnalyzeSnapshot}
            title={
              canAnalyzeSnapshot
                ? "Open in AI Proposal Analyzer"
                : "Analyzer currently supports 64-character hex Snapshot proposal IDs."
            }
            onClick={() => canAnalyzeSnapshot && onAnalyzeProposal(activeAnalyzerId)}
          >
            <BrainScanIcon />
            <span>Analyze Snapshot Proposal</span>
          </button>
        ) : null
      }
    >
      <div className="gs-context-strip">
        <div className="gs-segmented" role="tablist" aria-label="Proposal data source">
          {SOURCE_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={source === tab.id}
              className={`gs-segmented__btn ${source === tab.id ? "is-active" : ""}`}
              onClick={() => handleSourceChange(tab.id)}
            >
              {tab.label} ({tab.tag})
            </button>
          ))}
        </div>
        {isLiveSnapshot ? (
          <div className="gs-proposal-card__meta">
            <span className="gs-badge gs-badge--low">LIVE SNAPSHOT</span>
            <span className="gs-code-tag">{source}</span>
            <span className="gs-muted">Read-only Snapshot GraphQL</span>
          </div>
        ) : (
          <div className="gs-proposal-card__meta">
            <span className="gs-demo-pill">DEMO DATA</span>
            <span className="gs-muted">AetherDAO Off-Chain Simulation</span>
          </div>
        )}
      </div>

      <div className="gs-toolbar">
        <div className="gs-search-field">
          <SearchIcon />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              isLiveSnapshot
                ? "Filter loaded Snapshot page by title, 0x id, author, or choice..."
                : "Search by GIP code, title, author, or topic..."
            }
            aria-label="Search proposals"
          />
        </div>

        {!isLiveSnapshot ? (
          <>
            <div className="gs-segmented" role="tablist" aria-label="Proposal status filter">
              {STATUS_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  role="tab"
                  aria-selected={statusFilter === f.id}
                  className={`gs-segmented__btn ${statusFilter === f.id ? "is-active" : ""}`}
                  onClick={() => setStatusFilter(f.id)}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <select
              className="gs-select"
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as ProposalCategory | "all")}
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c === "all" ? "All Categories" : c}
                </option>
              ))}
            </select>
          </>
        ) : (
          <div className="gs-segmented" role="tablist" aria-label="Snapshot state filter">
            {SNAPSHOT_STATE_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={snapshotStateFilter === f.id}
                className={`gs-segmented__btn ${snapshotStateFilter === f.id ? "is-active" : ""}`}
                onClick={() => {
                  setSnapshotStateFilter(f.id);
                  setSnapshotSkip(0);
                  setSnapshotSelectedId(null);
                }}
              >
                {f.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {!isLiveSnapshot ? (
        proposals.length === 0 ? (
          <div className="gs-empty-state">
            <h3>No proposals match your filters</h3>
            <p>Try clearing the search query or switching status/category filters.</p>
            <button
              type="button"
              className="gs-btn gs-btn--outline"
              onClick={() => {
                setSearch("");
                setStatusFilter("all");
                setCategoryFilter("all");
              }}
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="gs-split-layout">
            <div className="gs-list-column">
              {proposals.map((proposal) => {
                const metrics = getProposalVoteMetrics(proposal);
                const isSelected = selectedProposal?.id === proposal.id;
                return (
                  <button
                    key={proposal.id}
                    type="button"
                    onClick={() => setSelectedId(proposal.id)}
                    className={`gs-proposal-card ${isSelected ? "is-selected" : ""}`}
                  >
                    <div className="gs-proposal-card__top">
                      <div className="gs-proposal-card__meta">
                        <span className="gs-code-tag">{proposal.code}</span>
                        <span className="gs-category-tag">{proposal.category}</span>
                      </div>
                      <StatusBadge status={proposal.status} />
                    </div>
                    <h3 className="gs-proposal-card__title">{proposal.title}</h3>
                    <p className="gs-proposal-card__summary">{proposal.summary}</p>
                    <VoteBreakdownBar
                      votesFor={proposal.votesFor}
                      votesAgainst={proposal.votesAgainst}
                      votesAbstain={proposal.votesAbstain}
                      compact
                    />
                    <div className="gs-proposal-card__footer">
                      <span>
                        Quorum {metrics.quorumPct.toFixed(0)}% (
                        {formatCompactVotes(metrics.totalVotes)} /{" "}
                        {formatCompactVotes(proposal.quorumRequired)})
                      </span>
                      <span className="gs-mono">
                        {proposal.requestedAmountUsd > 0
                          ? formatCompactUsd(proposal.requestedAmountUsd)
                          : "Parameter"}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {selectedProposal && selectedMetrics ? (
              <aside className="gs-detail-panel">
                <div className="gs-detail-panel__header">
                  <div>
                    <div className="gs-proposal-card__meta">
                      <span className="gs-code-tag">{selectedProposal.code}</span>
                      <span className="gs-category-tag">{selectedProposal.category}</span>
                      <StatusBadge status={selectedProposal.status} />
                    </div>
                    <h2 className="gs-detail-panel__title">{selectedProposal.title}</h2>
                    <p className="gs-detail-panel__author">
                      Proposed by <span className="gs-mono">{selectedProposal.author}</span> ·
                      Voting ends {selectedProposal.votingEndsAt}
                    </p>
                  </div>

                  <div className="gs-detail-panel__cta">
                    <button
                      type="button"
                      className="gs-btn gs-btn--primary"
                      onClick={() => onAnalyzeProposal(selectedProposal.id)}
                    >
                      <BrainScanIcon />
                      <span>OpenUI Analyzer</span>
                    </button>
                    <button
                      type="button"
                      className="gs-btn gs-btn--outline"
                      onClick={() => onDiscussProposal(selectedProposal)}
                    >
                      <SparklesIcon />
                      <span>Ask Copilot</span>
                    </button>
                  </div>
                </div>

                <div className="gs-detail-section">
                  <h3>Voting & Quorum</h3>
                  <VoteBreakdownBar
                    votesFor={selectedProposal.votesFor}
                    votesAgainst={selectedProposal.votesAgainst}
                    votesAbstain={selectedProposal.votesAbstain}
                  />
                  <div className="gs-quorum-row">
                    <span>
                      Quorum Progress:{" "}
                      <strong>
                        {formatCompactVotes(selectedMetrics.totalVotes)} /{" "}
                        {formatCompactVotes(selectedProposal.quorumRequired)} AETH
                      </strong>{" "}
                      ({selectedMetrics.quorumPct.toFixed(1)}%)
                    </span>
                    <span className={selectedMetrics.quorumReached ? "gs-text-pos" : "gs-text-warn"}>
                      {selectedMetrics.quorumReached
                        ? "Quorum Reached"
                        : `${formatCompactVotes(selectedMetrics.quorumGap)} AETH needed`}
                    </span>
                  </div>
                </div>

                <div className="gs-detail-section">
                  <h3>Specification & Financial Impact</h3>
                  <p className="gs-body-text">{selectedProposal.specification}</p>
                  <div className="gs-callout-box">
                    <strong>Financial Impact:</strong> {selectedProposal.financialImpact}
                  </div>
                </div>

                <div className="gs-detail-section">
                  <h3>Key Risk Signals</h3>
                  <div className="gs-risk-list">
                    {selectedProposal.riskFactors.map((risk) => (
                      <div key={risk.area} className="gs-risk-item">
                        <div className="gs-risk-item__head">
                          <strong>{risk.area}</strong>
                          <StatusBadge status={risk.severity} />
                        </div>
                        <p>{risk.detail}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {selectedProposal.topVotes.length > 0 ? (
                  <div className="gs-detail-section">
                    <h3>Notable Delegate Votes</h3>
                    <div className="gs-vote-list">
                      {selectedProposal.topVotes.map((v) => (
                        <div key={v.delegateId} className="gs-vote-row">
                          <div className="gs-vote-row__head">
                            <span className="gs-mono">{v.delegateHandle}</span>
                            <div className="gs-vote-row__right">
                              <span className="gs-muted gs-mono">
                                {formatCompactVotes(v.votingPower)} AETH
                              </span>
                              <StatusBadge status={v.choice} />
                            </div>
                          </div>
                          <p>{v.rationale}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
              </aside>
            ) : null}
          </div>
        )
      ) : isListLoading ? (
        <div className="gs-empty-state">
          <h3>Loading live Snapshot proposals for {source}...</h3>
          <p>Fetching read-only governance metadata via /api/snapshot.</p>
        </div>
      ) : activeListResult?.status === "error" ? (
        <div className="gs-error-banner" role="alert">
          <div className="gs-error-banner__body">
            <AlertTriangleIcon />
            <div>
              <strong>
                {activeListResult.isRateLimited
                  ? "Snapshot Hub Rate Limit Reached"
                  : "Unable to Load Live Snapshot Proposals"}
              </strong>
              <p>{activeListResult.error}</p>
            </div>
          </div>
          <div className="gs-error-banner__actions">
            <button
              type="button"
              className="gs-btn gs-btn--outline"
              onClick={() => setSnapshotReloadTick((n) => n + 1)}
            >
              Retry Snapshot Query
            </button>
          </div>
        </div>
      ) : filteredSnapshotProposals.length === 0 ? (
        <div className="gs-empty-state">
          <h3>No Snapshot proposals match your view</h3>
          <p>
            {search.trim()
              ? "Search filters only the currently loaded Snapshot page. Clear search or page forward."
              : `No proposals returned for ${source} with state "${snapshotStateFilter}".`}
          </p>
          <div className="gs-error-banner__actions">
            {search.trim() ? (
              <button
                type="button"
                className="gs-btn gs-btn--outline"
                onClick={() => setSearch("")}
              >
                Clear Search
              </button>
            ) : null}
            {snapshotStateFilter !== "all" ? (
              <button
                type="button"
                className="gs-btn gs-btn--outline"
                onClick={() => {
                  setSnapshotStateFilter("all");
                  setSnapshotSkip(0);
                }}
              >
                Show All States
              </button>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="gs-split-layout">
          <div className="gs-list-column">
            {filteredSnapshotProposals.map((proposal) => {
              const isSelected = selectedSnapshotSummary?.id === proposal.id;
              const topChoices = [...proposal.choiceScores]
                .sort((a, b) => b.score - a.score)
                .slice(0, 3);
              return (
                <button
                  key={proposal.id}
                  type="button"
                  onClick={() => setSnapshotSelectedId(proposal.id)}
                  className={`gs-proposal-card ${isSelected ? "is-selected" : ""}`}
                >
                  <div className="gs-proposal-card__top">
                    <div className="gs-proposal-card__meta">
                      <span className="gs-badge gs-badge--low">LIVE SNAPSHOT</span>
                      <span className="gs-code-tag">{proposal.spaceId}</span>
                      <span className="gs-category-tag">{proposal.votingType}</span>
                    </div>
                    <span className={getSnapshotStateBadgeClass(proposal.state)}>
                      {proposal.state.toUpperCase()}
                    </span>
                  </div>
                  <h3 className="gs-proposal-card__title">{proposal.title}</h3>
                  <p className="gs-proposal-card__summary">
                    {proposal.outcome.label}
                    {proposal.body.trim() ? ` — ${proposal.body.trim()}` : ""}
                  </p>
                  {topChoices.length > 0 ? (
                    <div className="gs-tag-row">
                      {topChoices.map((c) => (
                        <span key={c.index} className="gs-category-tag">
                          {c.label}: {c.pct}%
                        </span>
                      ))}
                    </div>
                  ) : null}
                  <div className="gs-proposal-card__footer">
                    <span>
                      {proposal.votesCount.toLocaleString()} votes · Ends {proposal.endAtIso}
                    </span>
                    <span className="gs-mono">
                      {proposal.quorum > 0
                        ? `Quorum ${proposal.quorum.toLocaleString()} (${proposal.quorumType || "unspecified"})`
                        : "No quorum"}
                    </span>
                  </div>
                </button>
              );
            })}

            <div className="gs-context-strip">
              <span className="gs-muted">
                Showing {snapshotSkip + 1}–{snapshotSkip + (snapshotPage?.proposals.length ?? 0)}
                {search.trim() ? ` (${filteredSnapshotProposals.length} matching filter)` : ""}
              </span>
              <div className="gs-error-banner__actions">
                <button
                  type="button"
                  className="gs-btn gs-btn--outline"
                  disabled={snapshotSkip <= 0}
                  onClick={() => {
                    setSnapshotSkip((prev) => Math.max(0, prev - SNAPSHOT_PAGE_SIZE));
                    setSnapshotSelectedId(null);
                  }}
                >
                  Previous
                </button>
                <button
                  type="button"
                  className="gs-btn gs-btn--outline"
                  disabled={!snapshotPage?.hasMore || snapshotSkip >= MAX_SNAPSHOT_SKIP}
                  onClick={() => {
                    setSnapshotSkip((prev) => Math.min(MAX_SNAPSHOT_SKIP, prev + SNAPSHOT_PAGE_SIZE));
                    setSnapshotSelectedId(null);
                  }}
                >
                  Next
                </button>
              </div>
            </div>
          </div>

          {activeSnapshotProposal ? (
            <aside className="gs-detail-panel">
              <div className="gs-detail-panel__header">
                <div>
                  <div className="gs-proposal-card__meta">
                    <span className="gs-badge gs-badge--low">LIVE SNAPSHOT</span>
                    <span className="gs-code-tag">{activeSnapshotProposal.spaceId}</span>
                    <span className="gs-category-tag">{activeSnapshotProposal.votingType}</span>
                    <span className={getSnapshotStateBadgeClass(activeSnapshotProposal.state)}>
                      {activeSnapshotProposal.outcome.label}
                    </span>
                  </div>
                  <h2 className="gs-detail-panel__title">{activeSnapshotProposal.title}</h2>
                  <p className="gs-detail-panel__author">
                    Author <span className="gs-mono">{activeSnapshotProposal.author}</span> ·{" "}
                    {activeSnapshotProposal.startAtIso} → {activeSnapshotProposal.endAtIso}
                  </p>
                </div>

                <div className="gs-detail-panel__cta">
                  <button
                    type="button"
                    className="gs-btn gs-btn--primary"
                    disabled={!canAnalyzeSnapshot}
                    title={
                      canAnalyzeSnapshot
                        ? "Open in AI Proposal Analyzer"
                        : "Analyzer supports 64-character hex Snapshot proposal IDs."
                    }
                    onClick={() => canAnalyzeSnapshot && onAnalyzeProposal(activeAnalyzerId)}
                  >
                    <BrainScanIcon />
                    <span>OpenUI Analyzer</span>
                  </button>
                  <button
                    type="button"
                    className="gs-btn gs-btn--outline"
                    disabled={!onAskAi}
                    title={onAskAi ? "Discuss in AI Governance Copilot" : "Copilot callback unavailable"}
                    onClick={() =>
                      onAskAi?.(
                        `Analyze live Snapshot proposal ${activeSnapshotProposal.id} in ${activeSnapshotProposal.spaceId} ("${activeSnapshotProposal.title}") using LIVE SNAPSHOT facts: preserve choices/scores (${activeSnapshotProposal.votingType}), label recorded voters separately from delegates, and do not infer Passed/Rejected from closed status.`,
                      )
                    }
                  >
                    <SparklesIcon />
                    <span>Ask Copilot</span>
                  </button>
                  {safeSnapshotUrl ? (
                    <a
                      href={safeSnapshotUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="gs-btn gs-btn--ghost"
                    >
                      Snapshot
                    </a>
                  ) : null}
                  {safeDiscussionUrl ? (
                    <a
                      href={safeDiscussionUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="gs-btn gs-btn--ghost"
                    >
                      Discussion
                    </a>
                  ) : null}
                </div>
              </div>

              <div className="gs-detail-section">
                <h3>
                  Choice Distribution ({activeSnapshotProposal.votingType} ·{" "}
                  {activeSnapshotProposal.scoresState})
                </h3>
                {activeSnapshotProposal.choiceScores.length === 0 ? (
                  <p className="gs-muted">No recorded choice scores yet.</p>
                ) : (
                  <div className="gs-vote-list">
                    {activeSnapshotProposal.choiceScores.map((c) => (
                      <div key={c.index} className="gs-vote-row">
                        <div className="gs-vote-row__head">
                          <span className="gs-vote-row__title">{c.label}</span>
                          <span className="gs-mono">
                            {c.score.toLocaleString()} {activeSnapshotProposal.symbol} ({c.pct}%)
                          </span>
                        </div>
                        <div className="gs-mini-progress" style={{ width: "100%" }}>
                          <div style={{ width: `${Math.min(100, Math.max(0, c.pct))}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                <div className="gs-quorum-row">
                  <span>
                    Total Votes:{" "}
                    <strong>
                      {activeSnapshotProposal.votesCount.toLocaleString()} ballots ·{" "}
                      {activeSnapshotProposal.scoresTotal.toLocaleString()}{" "}
                      {activeSnapshotProposal.symbol}
                    </strong>
                  </span>
                  <span>
                    {activeSnapshotProposal.outcome.quorumConfigured
                      ? `Quorum ${activeSnapshotProposal.quorum.toLocaleString()} (${activeSnapshotProposal.quorumType || "unspecified"}${activeSnapshotProposal.outcome.quorumVerified ? (activeSnapshotProposal.outcome.quorumMet ? " · Met" : " · Not Met") : " · Unverified"})`
                      : "Quorum Not Configured"}
                  </span>
                </div>
              </div>

              <div className="gs-detail-section">
                <h3>Proposal Text</h3>
                <p className="gs-body-text" style={{ whiteSpace: "pre-wrap" }}>
                  {activeSnapshotProposal.body.trim()
                    ? activeSnapshotProposal.body.trim().slice(0, 2400) +
                      (activeSnapshotProposal.body.trim().length > 2400 ? "…" : "")
                    : "No proposal text provided in Snapshot metadata."}
                </p>
              </div>

              <div className="gs-detail-section">
                <h3>Top Recorded Voters (Not Delegates)</h3>
                <p className="gs-muted">
                  Sampled top Snapshot votes ordered by voting power. These addresses are recorded
                  Snapshot voters, not DAO delegates, and closed status alone does not establish an
                  on-chain outcome.
                </p>
                {isDetailLoading ? (
                  <p className="gs-muted">Loading recorded Snapshot ballots...</p>
                ) : activeDetailResult?.status === "error" ? (
                  <div className="gs-error-banner" role="alert">
                    <div className="gs-error-banner__body">
                      <AlertTriangleIcon />
                      <div>
                        <strong>
                          {activeDetailResult.isRateLimited
                            ? "Snapshot Rate Limit Reached"
                            : "Unable to Load Ballots"}
                        </strong>
                        <p>{activeDetailResult.error}</p>
                      </div>
                    </div>
                    <div className="gs-error-banner__actions">
                      <button
                        type="button"
                        className="gs-btn gs-btn--outline"
                        onClick={() => setDetailReloadTick((n) => n + 1)}
                      >
                        Retry Ballots
                      </button>
                    </div>
                  </div>
                ) : snapshotDetail && snapshotDetail.topVotes.length > 0 ? (
                  <div className="gs-vote-list">
                    {snapshotDetail.topVotes.map((v) => (
                      <div key={v.id} className="gs-vote-row">
                        <div className="gs-vote-row__head">
                          <span className="gs-mono">{v.voter}</span>
                          <div className="gs-vote-row__right">
                            <span className="gs-muted gs-mono">{v.vpFormatted}</span>
                            <span className="gs-category-tag">{v.choiceLabel}</span>
                          </div>
                        </div>
                        {v.weightedAllocations && v.weightedAllocations.length > 0 ? (
                          <div className="gs-tag-row">
                            {v.weightedAllocations.map((w) => (
                              <span key={`${v.id}-${w.choiceIndex}`} className="gs-code-tag">
                                {w.label}: {w.relativePct}% rel. (wt {w.rawWeight})
                              </span>
                            ))}
                          </div>
                        ) : null}
                        {v.reason ? <p>{v.reason}</p> : null}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="gs-muted">No recorded votes returned for this proposal.</p>
                )}
              </div>
            </aside>
          ) : null}
        </div>
      )}
    </GovernancePageShell>
  );
}
