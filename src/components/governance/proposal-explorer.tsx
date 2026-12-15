"use client";

import {
  GovernancePageShell,
  StatusBadge,
  VoteBreakdownBar,
} from "@/components/governance/shared";
import { BrainScanIcon, SearchIcon, SparklesIcon } from "@/components/icons";
import type { Proposal, ProposalCategory, ProposalStatus } from "@/lib/dao-types";
import {
  formatCompactUsd,
  formatCompactVotes,
  getProposalVoteMetrics,
  queryProposals,
} from "@/lib/governance-service";
import { useMemo, useState } from "react";

interface ProposalExplorerProps {
  onAnalyzeProposal: (proposalId: string) => void;
  onDiscussProposal: (proposal: Proposal) => void;
}

const STATUS_FILTERS: Array<{ id: ProposalStatus | "all"; label: string }> = [
  { id: "all", label: "All" },
  { id: "active", label: "Active" },
  { id: "passed", label: "Passed" },
  { id: "rejected", label: "Rejected" },
  { id: "pending", label: "Pending" },
];

const CATEGORIES: Array<ProposalCategory | "all"> = [
  "all",
  "Treasury",
  "Security",
  "Governance",
  "Protocol",
  "Ecosystem",
];

export function ProposalExplorer({
  onAnalyzeProposal,
  onDiscussProposal,
}: ProposalExplorerProps) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<ProposalStatus | "all">("all");
  const [categoryFilter, setCategoryFilter] = useState<ProposalCategory | "all">("all");
  const [selectedId, setSelectedId] = useState<string>("gip-105");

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

  return (
    <GovernancePageShell
      title="Proposal Explorer"
      mobileTitle="Proposals"
      subtitle="Search governance proposals, inspect For/Against/Abstain consensus, and trigger OpenUI AI risk analysis."
      actions={
        selectedProposal ? (
          <button
            type="button"
            className="gs-btn gs-btn--primary"
            onClick={() => onAnalyzeProposal(selectedProposal.id)}
          >
            <BrainScanIcon />
            <span>Analyze {selectedProposal.code} with AI</span>
          </button>
        ) : null
      }
    >
      <div className="gs-toolbar">
        <div className="gs-search-field">
          <SearchIcon />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by GIP code, title, author, or topic..."
            aria-label="Search proposals"
          />
        </div>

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
      </div>

      {proposals.length === 0 ? (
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
      )}
    </GovernancePageShell>
  );
}
