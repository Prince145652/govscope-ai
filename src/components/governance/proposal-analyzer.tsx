"use client";

import { GovernancePageShell, StatusBadge } from "@/components/governance/shared";
import { AlertTriangleIcon, BrainScanIcon, SparklesIcon } from "@/components/icons";
import { DEMO_PROPOSALS } from "@/data/dao-data";
import {
  canonicalizeAnalyzerProposalId,
  isValidSnapshotAnalyzerTarget,
  loadAnalyzerCache,
  makeAnalyzerCacheKey,
  saveAnalyzerCacheEntry,
  type AnalyzerCacheMap,
} from "@/lib/analyzer-cache";
import type { Proposal } from "@/lib/dao-types";
import { buildProposalAnalysisDossier, formatCompactUsd, formatCompactVotes } from "@/lib/governance-service";
import type { AnalyzerFocus } from "@/lib/prompts";
import { isSafeThesysConsoleUrl, type OpenUIGatewayErrorInfo } from "@/lib/openui-errors";
import { getSafeGovernanceOpenUrl } from "@/lib/snapshot-service";
import {
  ALLOWED_SNAPSHOT_SPACES,
  type AllowedSnapshotSpaceId,
  type SnapshotProposalDetail,
  type SnapshotProposalState,
} from "@/lib/snapshot-types";
import { GOVSCOPE_DARK_THEME, GOVSCOPE_LIGHT_THEME } from "@/lib/theme";
import { library, ThemeProvider } from "@openuidev/intelligent-ui-library";
import type { ActionEvent, OpenUIError } from "@openuidev/lang-core";
import { Renderer } from "@openuidev/react-lang";
import type { ThemeMode } from "@openuidev/react-ui";
import { DotMatrixLoader, ModelSwitcher } from "@openuidev/react-ui";
import { MODEL_OPTIONS } from "@/lib/models";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

interface ProposalAnalyzerProps {
  selectedProposalId: string;
  onSelectProposalId: (id: string) => void;
  autoRunKey: number;
  selectedModel: string;
  onSelectModel: (model: string) => void;
  mode: ThemeMode;
  onAskInChat: (prompt: string) => void;
}

const FOCUS_OPTIONS: Array<{ id: AnalyzerFocus; label: string }> = [
  { id: "comprehensive", label: "Full Governance Brief" },
  { id: "risk", label: "Risk & Security Audit" },
  { id: "treasury", label: "Treasury Impact" },
  { id: "voting", label: "Voting & Quorum" },
];

// Persist consumed handoff keys across route unmount/remount so returning to
// the Analyzer tab does not automatically re-stream an already handled key.
const consumedAutoRunKeys = new Set<number>();

function buildOfflineFallbackOpenUI(proposal: Proposal): string {
  const dossier = buildProposalAnalysisDossier(proposal.id);
  const metrics = dossier?.voteMetrics;
  const riskBadgeColor =
    dossier?.overallRisk === "High"
      ? "danger"
      : dossier?.overallRisk === "Moderate"
        ? "warning"
        : "success";
  const esc = (v: string) => JSON.stringify(v);

  const prosItems = proposal.pros.map((p) => `ListItem(${esc(p)})`).join(", ");
  const consItems = proposal.cons.map((c) => `ListItem(${esc(c)})`).join(", ");
  const riskCards = proposal.riskFactors
    .map((r, i) => {
      const sevColor =
        r.severity === "high" ? "danger" : r.severity === "medium" ? "warning" : "success";
      return `risk${i} = Card([Row([Text(${esc(r.area)}, "sm", null, "semibold"), Spacer(), Badge(${esc(r.severity.toUpperCase())}, ${esc(sevColor)})], 2), Text(${esc(r.detail)}, "sm", "muted")], "outline")`;
    })
    .join("\n");
  const riskRefs = proposal.riskFactors.map((_, i) => `risk${i}`).join(", ");

  return `root = Col([header, kpis, summaryCard, voteCard, riskSection, prosCons, financeCard, ctaRow])
header = Col([Title(${esc(`${proposal.code}: ${proposal.title}`)}, "xl"), Row([Badge(${esc(proposal.status.toUpperCase())}, "info"), Badge(${esc(proposal.category)}, "purple"), Badge(${esc(`${dossier?.overallRisk ?? "Moderate"} Risk`)}, ${esc(riskBadgeColor)}), Badge("OFFLINE DEMO FALLBACK", "warning")], 2, null, null, true)], 2)
kpis = Grid([kpi1, kpi2, kpi3], 3, 180, 3)
kpi1 = Card([Caption("Requested Funding"), Title(${esc(proposal.requestedAmountUsd > 0 ? formatCompactUsd(proposal.requestedAmountUsd) : "$0 (Parameter)")}, "xl"), Text(${esc(`${dossier?.treasuryContext.pctOfLiquidReserves ?? 0}% of liquid reserves`)}, "xs", "muted")], "soft")
kpi2 = Card([Caption("Quorum Progress"), Title(${esc(`${metrics?.quorumPct.toFixed(1) ?? "0"}%`)}, "xl"), Text(${esc(`${formatCompactVotes(metrics?.totalVotes ?? 0)} / ${formatCompactVotes(proposal.quorumRequired)} AETH`)}, "xs", "muted")], "soft")
kpi3 = Card([Caption("For Consensus"), Title(${esc(`${metrics?.forPct.toFixed(1) ?? "0"}%`)}, "xl"), Text(${esc(metrics?.quorumReached ? "Quorum met" : `${formatCompactVotes(metrics?.quorumGap ?? 0)} AETH to quorum`)}, "xs", "muted")], "soft")
summaryCard = Card([Title("Proposal Summary & Clear Explanation", "md"), Text(${esc(proposal.summary)}), Text(${esc(proposal.specification)}, "sm", "muted")], "outline")
voteCard = Card([Title("Voting Breakdown (DEMO DATA)", "md"), Chart("bar", [{choice: "For", votes: ${proposal.votesFor}}, {choice: "Against", votes: ${proposal.votesAgainst}}, {choice: "Abstain", votes: ${proposal.votesAbstain}}], "choice", ["votes"], null, false, 200)], "outline")
riskSection = Col([Title("Risk Assessment", "lg"), Grid([${riskRefs}], 2, 240, 3)], 3)
${riskCards}
prosCons = Grid([prosCard, consCard], 2, 240, 3)
prosCard = Card([Title("Pros & Strengths", "md"), List([${prosItems}], "bullet")], "soft")
consCard = Card([Title("Cons & Trade-offs", "md"), List([${consItems}], "bullet")], "soft")
financeCard = Card([Title("Financial Impact", "md"), Text(${esc(proposal.financialImpact)})], "outline")
ctaRow = Row([Button("Ask follow-up in Governance Copilot", @ToAssistant(${esc(`Discuss risks and trade-offs of ${proposal.code}`)}), "solid", "primary", "md", "sparkles")], 2)`;
}

const VALID_SNAPSHOT_STATES = new Set<SnapshotProposalState>([
  "pending",
  "active",
  "closed",
  "unknown",
]);
const ALLOWED_SNAPSHOT_SPACE_SET = new Set<string>(ALLOWED_SNAPSHOT_SPACES);
const SNAPSHOT_PROPOSAL_HEX_RE = /^(?:0x)?[a-fA-F0-9]{64}$/;

function normalizeOptionalHexId(rawId: string): string {
  const lower = rawId.trim().toLowerCase();
  return lower.startsWith("0x") ? lower.slice(2) : lower;
}

function getSnapshotStateOpenUIColor(state: SnapshotProposalState): "info" | "warning" | "neutral" {
  if (state === "active") return "info";
  if (state === "pending") return "warning";
  return "neutral";
}

function getSnapshotOutcomeBadgeClass(state: SnapshotProposalState): string {
  if (state === "active") return "gs-badge gs-badge--active";
  if (state === "pending") return "gs-badge gs-badge--pending";
  return "gs-category-tag";
}

function getOfficialSnapshotProposalUrl(rawUrl: string | undefined): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return null;
    if (parsed.hostname !== "snapshot.org" && parsed.hostname !== "snapshot.box") {
      return null;
    }
    if ((parsed.pathname !== "/" && parsed.pathname !== "") || !parsed.hash.startsWith("#/")) {
      return null;
    }
    if (!parsed.hash.includes("/proposal/")) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function isValidSnapshotProposalDetail(
  value: unknown,
  expectedRawId: string,
): value is SnapshotProposalDetail {
  if (!value || typeof value !== "object") return false;
  const obj = value as Partial<SnapshotProposalDetail>;
  if (obj.isDemoData !== false || obj.source !== "snapshot_graphql") return false;
  if (!obj.proposal || typeof obj.proposal !== "object") return false;
  const p = obj.proposal as Partial<SnapshotProposalDetail["proposal"]>;
  if (
    typeof p.id !== "string" ||
    !SNAPSHOT_PROPOSAL_HEX_RE.test(p.id) ||
    !SNAPSHOT_PROPOSAL_HEX_RE.test(expectedRawId) ||
    normalizeOptionalHexId(p.id) !== normalizeOptionalHexId(expectedRawId) ||
    typeof p.spaceId !== "string" ||
    !ALLOWED_SNAPSHOT_SPACE_SET.has(p.spaceId as AllowedSnapshotSpaceId) ||
    typeof p.spaceName !== "string" ||
    typeof p.symbol !== "string" ||
    typeof p.title !== "string" ||
    typeof p.body !== "string" ||
    typeof p.votingType !== "string" ||
    typeof p.state !== "string" ||
    !VALID_SNAPSHOT_STATES.has(p.state as SnapshotProposalState) ||
    typeof p.quorumType !== "string" ||
    typeof p.snapshotUrl !== "string" ||
    typeof p.votesCount !== "number" ||
    !Number.isFinite(p.votesCount) ||
    p.votesCount < 0 ||
    typeof p.scoresTotal !== "number" ||
    !Number.isFinite(p.scoresTotal) ||
    p.scoresTotal < 0 ||
    typeof p.quorum !== "number" ||
    !Number.isFinite(p.quorum) ||
    p.quorum < 0 ||
    !Array.isArray(p.choices) ||
    !p.choices.every((c) => typeof c === "string") ||
    !Array.isArray(p.choiceScores) ||
    !p.choiceScores.every(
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
    ) ||
    !p.outcome ||
    typeof p.outcome !== "object" ||
    typeof p.outcome.label !== "string" ||
    typeof p.outcome.established !== "boolean" ||
    (p.outcome.leadingChoice !== null && typeof p.outcome.leadingChoice !== "string")
  ) {
    return false;
  }
  if (!Array.isArray(obj.topVotes)) return false;
  return obj.topVotes.every(
    (v) =>
      Boolean(v) &&
      typeof v === "object" &&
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
          ))),
  );
}

function buildSnapshotOfflineFallbackOpenUI(detail: SnapshotProposalDetail): string {
  const { proposal, topVotes } = detail;
  const esc = (v: string) => JSON.stringify(v);
  const trimmedBody = proposal.body.trim();
  const bodyExcerpt =
    trimmedBody.length > 1200 ? `${trimmedBody.slice(0, 1200)}…` : trimmedBody;
  const bodyTruncated = trimmedBody.length > 1200;
  const stateColor = getSnapshotStateOpenUIColor(proposal.state);
  const chartRows = JSON.stringify(
    proposal.choiceScores.map((c) => ({ choice: c.label, score: c.score })),
  );
  const choiceItems = proposal.choiceScores
    .map((c) => `ListItem(${esc(`${c.label}: ${c.score.toLocaleString()} (${c.pct}% of recorded total)`)})`)
    .join(", ");
  const voterItems = topVotes
    .slice(0, 8)
    .map((v) =>
      `ListItem(${esc(`${v.voter} — ${v.choiceLabel} · ${v.vpFormatted} (${v.createdAtIso})`)})`,
    )
    .join(", ");

  return [
    `root = Col([header, kpis, summaryCard, voteCard, ${topVotes.length > 0 ? "votersCard, " : ""}limitsCard, ctaRow])`,
    `header = Col([Title(${esc(`${proposal.spaceName}: ${proposal.title}`)}, "xl"), Row([Badge("LIVE SNAPSHOT", "success"), Badge(${esc(proposal.spaceId)}, "purple"), Badge(${esc(proposal.state.toUpperCase())}, ${esc(stateColor)}), Badge(${esc(proposal.votingType)}, "info"), Badge("OFFLINE TEMPLATE", "warning")], 2, null, null, true)], 2)`,
    `kpis = Grid([kpi1, kpi2, kpi3], 3, 180, 3)`,
    `kpi1 = Card([Caption("Recorded Votes"), Title(${esc(String(proposal.votesCount))}, "xl"), Text(${esc(`Total score: ${proposal.scoresTotal.toLocaleString()} ${proposal.symbol}`.trim())}, "xs", "muted")], "soft")`,
    `kpi2 = Card([Caption("Quorum Metadata"), Title(${esc(proposal.quorum > 0 ? proposal.quorum.toLocaleString() : "Not Configured")}, "xl"), Text(${esc(`quorumType: ${proposal.quorumType || "unspecified"}`)}, "xs", "muted")], "soft")`,
    `kpi3 = Card([Caption("Snapshot Status"), Title(${esc(proposal.outcome.leadingChoice ? `Leading: ${proposal.outcome.leadingChoice}` : proposal.state.toUpperCase())}, "md"), Text(${esc(proposal.outcome.label)}, "xs", "muted")], "soft")`,
    `summaryCard = Card([Title("Proposal Excerpt", "md"), Text(${esc(bodyExcerpt || "No proposal body text provided in Snapshot metadata.")})${bodyTruncated ? ', Text("Excerpt truncated at 1,200 characters for offline fallback; inspect full text on Snapshot.", "xs", "muted")' : ""}], "outline")`,
    `voteCard = Card([Title(${esc(`Recorded Choice Distribution (${proposal.votingType} · LIVE SNAPSHOT)`)}, "md"), ${proposal.choiceScores.length > 0 ? `Chart("bar", ${chartRows}, "choice", ["score"], null, false, 200), List([${choiceItems}], "bullet")` : `Text("No choice score entries recorded yet.", "sm", "muted")`}, Text(${esc(`${proposal.outcome.label}. Closed status alone does not establish on-chain execution or Passed/Rejected outcome.`)}, "xs", "muted")], "outline")`,
    ...(topVotes.length > 0
      ? [`votersCard = Card([Title("Sampled Recorded Voters (Not Delegates)", "md"), List([${voterItems}], "bullet")], "outline")`]
      : []),
    `limitsCard = Card([Title("Verification & Risk Limits", "md"), Text("Snapshot Hub provides off-chain voting metadata only—not treasury balances, delegate rosters, technical audits, or on-chain verification. Omitted or truncated details are unverified, not zero risk.", "sm", "muted")], "soft")`,
    `ctaRow = Row([Button("Ask follow-up in Governance Copilot", @ToAssistant(${esc(`Discuss live Snapshot proposal ${proposal.id} in ${proposal.spaceId} ("${proposal.title}") using LIVE SNAPSHOT facts without inferring unverified outcomes.`)}), "solid", "primary", "md", "sparkles")], 2)`,
  ].join("\n");
}

export function ProposalAnalyzer({
  selectedProposalId,
  onSelectProposalId,
  autoRunKey,
  selectedModel,
  onSelectModel,
  mode,
  onAskInChat,
}: ProposalAnalyzerProps) {
  const [focus, setFocus] = useState<AnalyzerFocus>("comprehensive");
  const [cache, setCache] = useState<AnalyzerCacheMap>(() => loadAnalyzerCache());
  const [streamingState, setStreamingState] = useState<{
    key: string;
    response: string;
  } | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const [errorState, setErrorState] = useState<
    (Partial<Omit<OpenUIGatewayErrorInfo, "message">> & {
      key: string;
      message: string;
    }) | null
  >(null);
  const [rendererErrorState, setRendererErrorState] = useState<{
    key: string;
    errors: OpenUIError[];
  } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const lastAutoRunRef = useRef<number>(0);
  const [snapshotReloadTick, setSnapshotReloadTick] = useState(0);
  const [snapshotDetailState, setSnapshotDetailState] = useState<{
    targetId: string;
    reloadTick: number;
    status: "ready" | "error";
    detail: SnapshotProposalDetail | null;
    error: string | null;
  } | null>(null);

  const trimmedSelectedId = selectedProposalId.trim();
  const isSnapshotAttempt = trimmedSelectedId.startsWith("snapshot:");
  const isValidSnapshotTarget = isValidSnapshotAnalyzerTarget(trimmedSelectedId);
  const canonicalSelectedId = isValidSnapshotTarget
    ? canonicalizeAnalyzerProposalId(trimmedSelectedId)
    : trimmedSelectedId;

  const selectedProposal = useMemo(
    () => DEMO_PROPOSALS.find((p) => p.id === selectedProposalId) ?? DEMO_PROPOSALS[0],
    [selectedProposalId],
  );

  useEffect(() => {
    if (!isValidSnapshotTarget) return;
    const rawId = canonicalSelectedId.slice("snapshot:".length);
    const controller = new AbortController();

    void (async () => {
      try {
        const res = await fetch(
          `/api/snapshot?action=proposal&id=${encodeURIComponent(rawId)}`,
          { signal: controller.signal },
        );
        const json: unknown = await res.json();
        if (!res.ok) {
          const errObj = json as { error?: { message?: string } };
          throw new Error(
            errObj?.error?.message || `Failed to load Snapshot proposal (${res.status}).`,
          );
        }
        if (!isValidSnapshotProposalDetail(json, rawId)) {
          throw new Error("Malformed Snapshot proposal response received from /api/snapshot.");
        }
        if (!controller.signal.aborted) {
          setSnapshotDetailState({
            targetId: canonicalSelectedId,
            reloadTick: snapshotReloadTick,
            status: "ready",
            detail: json,
            error: null,
          });
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        setSnapshotDetailState({
          targetId: canonicalSelectedId,
          reloadTick: snapshotReloadTick,
          status: "error",
          detail: null,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    })();

    return () => controller.abort();
  }, [canonicalSelectedId, isValidSnapshotTarget, snapshotReloadTick]);

  const activeSnapshotState =
    isValidSnapshotTarget &&
    snapshotDetailState?.targetId === canonicalSelectedId &&
    snapshotDetailState?.reloadTick === snapshotReloadTick
      ? snapshotDetailState
      : null;
  const isSnapshotLoading = isValidSnapshotTarget && activeSnapshotState === null;
  const snapshotDetail = activeSnapshotState?.detail ?? null;
  const activeProposalId = isSnapshotAttempt ? canonicalSelectedId : selectedProposal.id;
  const cacheKey =
    isValidSnapshotTarget || !isSnapshotAttempt ? makeAnalyzerCacheKey(activeProposalId, focus) : "";
  const errorScopeKey = cacheKey || trimmedSelectedId;
  const activeError = errorState?.key === errorScopeKey ? errorState : null;
  const errorMsg = activeError?.message ?? null;
  const safeRemediationUrl = isSafeThesysConsoleUrl(activeError?.remediationUrl)
    ? activeError?.remediationUrl
    : undefined;
  const rendererErrors =
    rendererErrorState?.key === errorScopeKey ? rendererErrorState.errors : [];
  const cachedEntry = cacheKey ? cache[cacheKey] : undefined;
  const isShowingLiveStream = Boolean(cacheKey) && isStreaming && streamingState?.key === cacheKey;
  const currentResponse = isShowingLiveStream
    ? streamingState.response
    : (cachedEntry?.response ?? "");
  const isOfflineFallback = !isShowingLiveStream && Boolean(cachedEntry?.isOfflineFallback);

  const runAnalysis = useCallback(
    async (proposalId: string, nextFocus: AnalyzerFocus, triggeredAutoRunKey?: number) => {
      if (proposalId.startsWith("snapshot:") && !isValidSnapshotAnalyzerTarget(proposalId)) {
        setErrorState({
          key: proposalId.trim(),
          message: "Invalid Snapshot proposalId format. Expected snapshot:<64-character-hex>.",
          retryable: false,
        });
        return;
      }
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      const key = makeAnalyzerCacheKey(proposalId, nextFocus);
      setIsStreaming(true);
      setErrorState(null);
      setRendererErrorState(null);
      setStreamingState({ key, response: "" });

      try {
        const res = await fetch("/api/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            proposalId,
            focus: nextFocus,
            model: selectedModel,
          }),
          signal: controller.signal,
        });

        if (triggeredAutoRunKey && !controller.signal.aborted) {
          consumedAutoRunKeys.add(triggeredAutoRunKey);
        }

        if (!res.ok) {
          let message = `Request failed with status ${res.status}`;
          let errMeta: Partial<OpenUIGatewayErrorInfo> = {};
          try {
            const errJson = (await res.json()) as { error?: Partial<OpenUIGatewayErrorInfo> };
            if (errJson.error?.message) message = errJson.error.message;
            errMeta = {
              errorType: errJson.error?.errorType,
              retryable: errJson.error?.retryable,
              remediationUrl: errJson.error?.remediationUrl,
              remediationLabel: errJson.error?.remediationLabel,
            };
          } catch {
            // Keep default message.
          }
          throw Object.assign(new Error(message), errMeta);
        }

        if (!res.body) {
          throw new Error("No streaming response body returned from /api/analyze.");
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let accumulated = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";

          for (const line of lines) {
            if (!line.trim()) continue;
            const parsed = JSON.parse(line) as
              | { type: "delta"; text: string }
              | ({ type: "error"; message: string } & Partial<OpenUIGatewayErrorInfo>);
            if (parsed.type === "error") {
              throw Object.assign(new Error(parsed.message), {
                errorType: parsed.errorType,
                retryable: parsed.retryable,
                remediationUrl: parsed.remediationUrl,
                remediationLabel: parsed.remediationLabel,
              });
            }
            if (parsed.type === "delta") {
              accumulated += parsed.text;
              setStreamingState({ key, response: accumulated });
            }
          }
        }

        if (!accumulated.trim()) {
          throw new Error("The model returned an empty analysis.");
        }

        const updatedCache = saveAnalyzerCacheEntry(key, {
          response: accumulated,
          isOfflineFallback: false,
          model: selectedModel,
          updatedAt: Date.now(),
        });
        setCache(updatedCache);
      } catch (err) {
        if (controller.signal.aborted) return;
        if (triggeredAutoRunKey) {
          consumedAutoRunKeys.add(triggeredAutoRunKey);
        }
        const message = err instanceof Error ? err.message : String(err);
        const errMeta = (typeof err === "object" && err !== null ? err : {}) as Partial<OpenUIGatewayErrorInfo>;
        setErrorState({
          key,
          message,
          errorType: errMeta.errorType,
          retryable: errMeta.retryable,
          remediationUrl: errMeta.remediationUrl,
          remediationLabel: errMeta.remediationLabel,
        });
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
          setIsStreaming(false);
          setStreamingState(null);
        }
      }
    },
    [selectedModel],
  );

  useEffect(() => {
    if (
      autoRunKey <= 0 ||
      autoRunKey === lastAutoRunRef.current ||
      consumedAutoRunKeys.has(autoRunKey) ||
      (isSnapshotAttempt && !isValidSnapshotTarget)
    ) {
      return;
    }
    const key = makeAnalyzerCacheKey(activeProposalId, focus);
    const existing = loadAnalyzerCache()[key];
    if (existing && !existing.isOfflineFallback) {
      lastAutoRunRef.current = autoRunKey;
      consumedAutoRunKeys.add(autoRunKey);
      return;
    }
    const timerId = window.setTimeout(() => {
      lastAutoRunRef.current = autoRunKey;
      consumedAutoRunKeys.add(autoRunKey);
      void runAnalysis(activeProposalId, focus, autoRunKey);
    }, 0);
    return () => window.clearTimeout(timerId);
  }, [activeProposalId, autoRunKey, focus, isSnapshotAttempt, isValidSnapshotTarget, runAnalysis]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleRendererAction = useCallback(
    (event: ActionEvent) => {
      if (event.type === "open_url") {
        const rawUrl = typeof event.params?.url === "string" ? event.params.url.trim() : "";
        const safeUrl = getSafeGovernanceOpenUrl(rawUrl);
        if (safeUrl) {
          window.open(safeUrl, "_blank", "noopener,noreferrer");
        }
        return;
      }
      if (event.type === "continue_conversation" || event.humanFriendlyMessage) {
        const prompt = event.humanFriendlyMessage?.trim();
        if (prompt) {
          const subject = isSnapshotAttempt
            ? snapshotDetail
              ? `live Snapshot proposal ${snapshotDetail.proposal.id} in ${snapshotDetail.proposal.spaceId} ("${snapshotDetail.proposal.title}")`
              : `live Snapshot proposal ${canonicalSelectedId}`
            : `${selectedProposal.code} (${selectedProposal.title})`;
          onAskInChat(
            `Regarding ${subject}: ${prompt}`,
          );
        }
      }
    },
    [canonicalSelectedId, isSnapshotAttempt, onAskInChat, selectedProposal.code, selectedProposal.title, snapshotDetail],
  );

  const handleRendererError = useCallback(
    (errors: OpenUIError[]) => {
      setRendererErrorState({ key: errorScopeKey, errors });
    },
    [errorScopeKey],
  );

  const visibleValidationErrors = isStreaming
    ? []
    : rendererErrors.filter((e) => e.severity !== "warning");
  const activeDisplayLabel = isSnapshotAttempt
    ? snapshotDetail?.proposal.title || canonicalSelectedId
    : selectedProposal.code;
  const safeSnapshotUrl = getOfficialSnapshotProposalUrl(snapshotDetail?.proposal.snapshotUrl);

  return (
    <GovernancePageShell
      title="AI Proposal Analyzer"
      mobileTitle="AI Analyzer"
      sourceMode={isSnapshotAttempt ? "live" : "demo"}
      subtitle={
        isSnapshotAttempt
          ? "LIVE SNAPSHOT OpenUI Lang generation: streams proposal summary, governance/quorum risks, and recorded voting distribution."
          : "Live OpenUI Lang generation: streams interactive summary, risk assessment, pros & cons, financial impact, and voting analysis."
      }
      actions={
        <div className="gs-analyzer-controls">
          <ModelSwitcher
            models={MODEL_OPTIONS}
            value={selectedModel}
            onValueChange={onSelectModel}
          />
          <button
            type="button"
            className="gs-btn gs-btn--primary"
            disabled={isStreaming || (isSnapshotAttempt && !isValidSnapshotTarget)}
            onClick={() => void runAnalysis(activeProposalId, focus)}
          >
            <BrainScanIcon />
            <span>{isStreaming ? "Generating UI..." : "Generate OpenUI Analysis"}</span>
          </button>
        </div>
      }
    >
      <div className="gs-analyzer-bar">
        <div className="gs-analyzer-field">
          <label htmlFor="analyzer-proposal-select">Target Proposal</label>
          <select
            id="analyzer-proposal-select"
            className="gs-select gs-select--wide"
            value={activeProposalId}
            onChange={(e) => {
              setErrorState(null);
              setRendererErrorState(null);
              onSelectProposalId(e.target.value);
            }}
          >
            {isSnapshotAttempt ? (
              <optgroup label={isValidSnapshotTarget ? "LIVE SNAPSHOT (Active Handoff)" : "Invalid Snapshot Target"}>
                <option value={activeProposalId}>
                  {snapshotDetail
                    ? `${snapshotDetail.proposal.spaceId} · ${snapshotDetail.proposal.title} (${snapshotDetail.proposal.state.toUpperCase()})`
                    : canonicalSelectedId}
                </option>
              </optgroup>
            ) : null}
            <optgroup label="AetherDAO (DEMO DATA)">
              {DEMO_PROPOSALS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} · {p.title} ({p.status.toUpperCase()})
                </option>
              ))}
            </optgroup>
          </select>
        </div>

        <div className="gs-analyzer-field">
          <label>Analysis Lens</label>
          <div className="gs-segmented" role="tablist" aria-label="Analysis lens">
            {FOCUS_OPTIONS.map((opt) => {
              const lensKey = cacheKey ? makeAnalyzerCacheKey(activeProposalId, opt.id) : "";
              const isCached = Boolean(cache[lensKey]?.response?.trim());
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={focus === opt.id}
                  data-cached={isCached ? "true" : "false"}
                  title={isCached ? `${opt.label} (cached)` : opt.label}
                  className={`gs-segmented__btn ${focus === opt.id ? "is-active" : ""}`}
                  onClick={() => {
                    setErrorState(null);
                    setRendererErrorState(null);
                    setFocus(opt.id);
                  }}
                >
                  <span>{opt.label}</span>
                  {isCached ? (
                    <span
                      className="gs-lens-cached-dot"
                      aria-label="Cached analysis available"
                    />
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {isSnapshotAttempt && !isValidSnapshotTarget ? (
        <div className="gs-error-banner" role="alert">
          <div className="gs-error-banner__body">
            <AlertTriangleIcon />
            <div>
              <strong>Invalid Snapshot Analyzer ID</strong>
              <p>Expected format: snapshot:&lt;64-character-hex&gt;.</p>
            </div>
          </div>
          <div className="gs-error-banner__actions">
            <button
              type="button"
              className="gs-btn gs-btn--outline"
              onClick={() => onSelectProposalId("gip-105")}
            >
              Switch to AetherDAO GIP-105
            </button>
          </div>
        </div>
      ) : null}

      <div className="gs-context-strip">
        <div className="gs-proposal-card__meta">
          {isSnapshotAttempt ? (
            <>
              <span className="gs-badge gs-badge--low">LIVE SNAPSHOT</span>
              {snapshotDetail ? (
                <>
                  <span className="gs-code-tag">{snapshotDetail.proposal.spaceId}</span>
                  <span className="gs-category-tag">{snapshotDetail.proposal.votingType}</span>
                  <span className={getSnapshotOutcomeBadgeClass(snapshotDetail.proposal.state)}>
                    {snapshotDetail.proposal.outcome.label}
                  </span>
                  {safeSnapshotUrl ? (
                    <a
                      href={safeSnapshotUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="gs-btn gs-btn--ghost"
                    >
                      View on Snapshot
                    </a>
                  ) : null}
                </>
              ) : activeSnapshotState?.status === "error" ? (
                <span className="gs-muted">{activeSnapshotState.error}</span>
              ) : isSnapshotLoading ? (
                <span className="gs-muted">Loading Snapshot metadata...</span>
              ) : (
                <span className="gs-muted">Invalid Snapshot proposal ID</span>
              )}
            </>
          ) : (
            <>
              <span className="gs-demo-pill">DEMO DATA</span>
              <span className="gs-code-tag">{selectedProposal.code}</span>
              <span className="gs-category-tag">{selectedProposal.category}</span>
              <StatusBadge status={selectedProposal.status} />
              <span className="gs-muted">
                Requested:{" "}
                <strong className="gs-mono">
                  {selectedProposal.requestedAmountUsd > 0
                    ? formatCompactUsd(selectedProposal.requestedAmountUsd)
                    : "$0 (Parameter)"}
                </strong>
              </span>
            </>
          )}
          {cachedEntry && !isShowingLiveStream ? (
            <span className="gs-cached-pill" title={`Generated with ${cachedEntry.model}`}>
              {cachedEntry.isOfflineFallback ? "Cached Fallback" : "Cached Brief"}
            </span>
          ) : null}
        </div>
        {!(isSnapshotAttempt && !isValidSnapshotTarget) ? (
          <button
            type="button"
            className="gs-btn gs-btn--ghost"
            onClick={() =>
              onAskInChat(
                isSnapshotAttempt
                  ? snapshotDetail
                    ? `Analyze live Snapshot proposal ${snapshotDetail.proposal.id} in ${snapshotDetail.proposal.spaceId} ("${snapshotDetail.proposal.title}") using LIVE SNAPSHOT facts—preserve choices/votes, do not label voters as delegates, and do not infer Passed/Rejected from closed status.`
                    : `Analyze live Snapshot proposal ${canonicalSelectedId} using LIVE SNAPSHOT facts without inferring Passed/Rejected.`
                  : `Analyze proposal ${selectedProposal.code} ("${selectedProposal.title}") in detail—include risk assessment, pros & cons, financial impact, and voting outlook.`,
              )
            }
          >
            <SparklesIcon />
            <span>Continue in Governance Chat</span>
          </button>
        ) : null}
      </div>

      {isValidSnapshotTarget && activeSnapshotState?.status === "error" && !errorMsg ? (
        <div className="gs-error-banner" role="alert">
          <div className="gs-error-banner__body">
            <AlertTriangleIcon />
            <div>
              <strong>Snapshot Metadata Error</strong>
              <p>{activeSnapshotState.error}</p>
            </div>
          </div>
          <div className="gs-error-banner__actions">
            <button
              type="button"
              className="gs-btn gs-btn--outline"
              onClick={() => setSnapshotReloadTick((n) => n + 1)}
            >
              Retry Metadata Fetch
            </button>
          </div>
        </div>
      ) : null}

      {errorMsg ? (
        <div className="gs-error-banner" role="alert">
          <div className="gs-error-banner__body">
            <AlertTriangleIcon />
            <div>
              <strong>OpenUI Gateway / Inference Error</strong>
              <p>{errorMsg}</p>
            </div>
          </div>
          <div className="gs-error-banner__actions">
            {safeRemediationUrl ? (
              <a
                href={safeRemediationUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="gs-btn gs-btn--primary"
              >
                {activeError?.remediationLabel || "Open Thesys Console"}
              </a>
            ) : null}
            {activeError?.retryable !== false ? (
              <button
                type="button"
                className="gs-btn gs-btn--outline"
                onClick={() => void runAnalysis(activeProposalId, focus)}
              >
                Retry Live Generation
              </button>
            ) : null}
            {cacheKey && (!isSnapshotAttempt || snapshotDetail) ? (
              <button
                type="button"
                className="gs-btn gs-btn--ghost"
                onClick={() => {
                  setErrorState(null);
                  const fallbackResponse = !isSnapshotAttempt
                    ? buildOfflineFallbackOpenUI(selectedProposal)
                    : buildSnapshotOfflineFallbackOpenUI(snapshotDetail!);
                  const updatedCache = saveAnalyzerCacheEntry(cacheKey, {
                    response: fallbackResponse,
                    isOfflineFallback: true,
                    model: "offline-fallback",
                    updatedAt: Date.now(),
                  });
                  setCache(updatedCache);
                }}
              >
                Load Offline Fallback Template
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {isStreaming ? (
        <div className="gs-streaming-pill">
          <DotMatrixLoader />
          <span>
            Streaming OpenUI Lang for {activeDisplayLabel} via {selectedModel}...
          </span>
        </div>
      ) : null}

      {isOfflineFallback ? (
        <div className="gs-fallback-notice">
          Showing deterministic offline OpenUI fallback template (
          {isSnapshotAttempt ? "LIVE SNAPSHOT metadata" : "DEMO DATA"}). Click{" "}
          <strong>Generate OpenUI Analysis</strong> to stream live AI output.
        </div>
      ) : null}

      {visibleValidationErrors.length > 0 ? (
        <div className="gs-validation-warn">
          <strong>OpenUI Validation Notes ({visibleValidationErrors.length}):</strong>{" "}
          {visibleValidationErrors[0]?.message}
        </div>
      ) : null}

      {currentResponse ? (
        <section className="gs-openui-stage">
          <ThemeProvider
            mode={mode}
            darkTheme={GOVSCOPE_DARK_THEME}
            lightTheme={GOVSCOPE_LIGHT_THEME}
          >
            <Renderer
              library={library}
              response={currentResponse}
              isStreaming={isStreaming}
              onAction={handleRendererAction}
              onError={handleRendererError}
            />
          </ThemeProvider>
        </section>
      ) : !isStreaming && !errorMsg ? (
        <div className="gs-empty-state gs-empty-state--analyzer">
          <BrainScanIcon width={32} height={32} />
          <h3>Ready to generate an interactive OpenUI brief for {activeDisplayLabel}</h3>
          <p>
            OpenUI Gateway will stream live components (risk matrices, voting charts, financial
            impact cards, and interactive follow-ups) directly from the proposal dossier.
          </p>
          <button
            type="button"
            className="gs-btn gs-btn--primary"
            disabled={isSnapshotAttempt && !isValidSnapshotTarget}
            onClick={() => void runAnalysis(activeProposalId, focus)}
          >
            <SparklesIcon />
            <span>Generate OpenUI Analysis</span>
          </button>
        </div>
      ) : null}
    </GovernancePageShell>
  );
}
