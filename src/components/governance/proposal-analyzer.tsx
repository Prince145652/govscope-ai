"use client";

import { GovernancePageShell, StatusBadge } from "@/components/governance/shared";
import { AlertTriangleIcon, BrainScanIcon, SparklesIcon } from "@/components/icons";
import { DEMO_PROPOSALS } from "@/data/dao-data";
import type { Proposal } from "@/lib/dao-types";
import { buildProposalAnalysisDossier, formatCompactUsd, formatCompactVotes } from "@/lib/governance-service";
import type { AnalyzerFocus } from "@/lib/prompts";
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
  const [cache, setCache] = useState<Record<string, string>>({});
  const [isStreaming, setIsStreaming] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [rendererErrors, setRendererErrors] = useState<OpenUIError[]>([]);
  const [isOfflineFallback, setIsOfflineFallback] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const lastAutoRunRef = useRef<number>(0);

  const selectedProposal = useMemo(
    () => DEMO_PROPOSALS.find((p) => p.id === selectedProposalId) ?? DEMO_PROPOSALS[0],
    [selectedProposalId],
  );

  const cacheKey = `${selectedProposal.id}:${focus}`;
  const currentResponse = cache[cacheKey] ?? "";

  const runAnalysis = useCallback(
    async (proposalId: string, nextFocus: AnalyzerFocus) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      const key = `${proposalId}:${nextFocus}`;
      setIsStreaming(true);
      setErrorMsg(null);
      setRendererErrors([]);
      setIsOfflineFallback(false);
      setCache((prev) => ({ ...prev, [key]: "" }));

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

        if (!res.ok) {
          let message = `Request failed with status ${res.status}`;
          try {
            const errJson = (await res.json()) as { error?: { message?: string } };
            if (errJson.error?.message) message = errJson.error.message;
          } catch {
            // Keep default message.
          }
          throw new Error(message);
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
              | { type: "error"; message: string };
            if (parsed.type === "error") {
              throw new Error(parsed.message);
            }
            if (parsed.type === "delta") {
              accumulated += parsed.text;
              setCache((prev) => ({ ...prev, [key]: accumulated }));
            }
          }
        }

        if (!accumulated.trim()) {
          throw new Error("The model returned an empty analysis.");
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        const message = err instanceof Error ? err.message : String(err);
        setErrorMsg(message);
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
          setIsStreaming(false);
        }
      }
    },
    [selectedModel],
  );

  useEffect(() => {
    if (autoRunKey > 0 && autoRunKey !== lastAutoRunRef.current) {
      lastAutoRunRef.current = autoRunKey;
      void runAnalysis(selectedProposal.id, focus);
    }
  }, [autoRunKey, focus, runAnalysis, selectedProposal.id]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleRendererAction = useCallback(
    (event: ActionEvent) => {
      if (event.type === "continue_conversation" || event.humanFriendlyMessage) {
        const prompt = event.humanFriendlyMessage?.trim();
        if (prompt) {
          onAskInChat(
            `Regarding ${selectedProposal.code} (${selectedProposal.title}): ${prompt}`,
          );
        }
      }
    },
    [onAskInChat, selectedProposal.code, selectedProposal.title],
  );

  const visibleValidationErrors = isStreaming
    ? []
    : rendererErrors.filter((e) => e.severity !== "warning");

  return (
    <GovernancePageShell
      title="AI Proposal Analyzer"
      mobileTitle="AI Analyzer"
      subtitle="Live OpenUI Lang generation: streams interactive summary, risk assessment, pros & cons, financial impact, and voting analysis."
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
            disabled={isStreaming}
            onClick={() => void runAnalysis(selectedProposal.id, focus)}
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
            value={selectedProposal.id}
            onChange={(e) => {
              setErrorMsg(null);
              setIsOfflineFallback(false);
              onSelectProposalId(e.target.value);
            }}
          >
            {DEMO_PROPOSALS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} · {p.title} ({p.status.toUpperCase()})
              </option>
            ))}
          </select>
        </div>

        <div className="gs-analyzer-field">
          <label>Analysis Lens</label>
          <div className="gs-segmented" role="tablist" aria-label="Analysis lens">
            {FOCUS_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={focus === opt.id}
                className={`gs-segmented__btn ${focus === opt.id ? "is-active" : ""}`}
                onClick={() => setFocus(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="gs-context-strip">
        <div className="gs-proposal-card__meta">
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
        </div>
        <button
          type="button"
          className="gs-btn gs-btn--ghost"
          onClick={() =>
            onAskInChat(
              `Analyze proposal ${selectedProposal.code} ("${selectedProposal.title}") in detail—include risk assessment, pros & cons, financial impact, and voting outlook.`,
            )
          }
        >
          <SparklesIcon />
          <span>Continue in Governance Chat</span>
        </button>
      </div>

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
            <button
              type="button"
              className="gs-btn gs-btn--outline"
              onClick={() => void runAnalysis(selectedProposal.id, focus)}
            >
              Retry Live Generation
            </button>
            <button
              type="button"
              className="gs-btn gs-btn--ghost"
              onClick={() => {
                setIsOfflineFallback(true);
                setErrorMsg(null);
                setCache((prev) => ({
                  ...prev,
                  [cacheKey]: buildOfflineFallbackOpenUI(selectedProposal),
                }));
              }}
            >
              Load Offline Fallback Template
            </button>
          </div>
        </div>
      ) : null}

      {isStreaming ? (
        <div className="gs-streaming-pill">
          <DotMatrixLoader />
          <span>
            Streaming OpenUI Lang for {selectedProposal.code} via {selectedModel}...
          </span>
        </div>
      ) : null}

      {isOfflineFallback ? (
        <div className="gs-fallback-notice">
          Showing deterministic offline OpenUI fallback template (DEMO DATA). Click{" "}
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
              onError={setRendererErrors}
            />
          </ThemeProvider>
        </section>
      ) : !isStreaming && !errorMsg ? (
        <div className="gs-empty-state gs-empty-state--analyzer">
          <BrainScanIcon width={32} height={32} />
          <h3>Ready to generate an interactive OpenUI brief for {selectedProposal.code}</h3>
          <p>
            OpenUI Gateway will stream live components (risk matrices, voting charts, financial
            impact cards, and interactive follow-ups) directly from the proposal dossier.
          </p>
          <button
            type="button"
            className="gs-btn gs-btn--primary"
            onClick={() => void runAnalysis(selectedProposal.id, focus)}
          >
            <SparklesIcon />
            <span>Generate OpenUI Analysis</span>
          </button>
        </div>
      ) : null}
    </GovernancePageShell>
  );
}
