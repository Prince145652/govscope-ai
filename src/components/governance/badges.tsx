"use client";

import type { ProposalStatus, RiskSeverity, VoteChoice } from "@/lib/dao-types";
import { formatCompactVotes } from "@/lib/governance-service";

export function StatCard({
  label,
  value,
  hint,
  accent = "blue",
}: {
  label: string;
  value: string;
  hint: string;
  accent?: "blue" | "indigo" | "emerald" | "amber";
}) {
  return (
    <div className={`gs-stat-card gs-stat-card--${accent}`}>
      <div className="gs-stat-card__label">{label}</div>
      <div className="gs-stat-card__value">{value}</div>
      <div className="gs-stat-card__hint">{hint}</div>
    </div>
  );
}

export function StatusBadge({
  status,
}: {
  status: ProposalStatus | RiskSeverity | VoteChoice;
}) {
  const labels: Record<ProposalStatus | RiskSeverity | VoteChoice, string> = {
    active: "Active",
    passed: "Passed",
    rejected: "Rejected",
    pending: "Pending",
    low: "Low Risk",
    medium: "Medium Risk",
    high: "High Risk",
    for: "For",
    against: "Against",
    abstain: "Abstain",
  };
  return <span className={`gs-badge gs-badge--${status}`}>{labels[status]}</span>;
}

export function VoteBreakdownBar({
  votesFor,
  votesAgainst,
  votesAbstain,
  compact = false,
}: {
  votesFor: number;
  votesAgainst: number;
  votesAbstain: number;
  compact?: boolean;
}) {
  const total = votesFor + votesAgainst + votesAbstain;
  const forPct = total > 0 ? (votesFor / total) * 100 : 0;
  const againstPct = total > 0 ? (votesAgainst / total) * 100 : 0;
  const abstainPct = total > 0 ? (votesAbstain / total) * 100 : 0;

  return (
    <div className="gs-vote-bar">
      <div className="gs-vote-bar__track" aria-label="Voting breakdown">
        {total > 0 ? (
          <>
            <div className="gs-vote-bar__for" style={{ width: `${forPct}%` }} />
            <div className="gs-vote-bar__against" style={{ width: `${againstPct}%` }} />
            <div className="gs-vote-bar__abstain" style={{ width: `${abstainPct}%` }} />
          </>
        ) : (
          <div className="gs-vote-bar__empty" />
        )}
      </div>
      {!compact && (
        <div className="gs-vote-bar__legend">
          <span className="gs-vote-legend--for">
            For {formatCompactVotes(votesFor)} ({forPct.toFixed(1)}%)
          </span>
          <span className="gs-vote-legend--against">
            Against {formatCompactVotes(votesAgainst)} ({againstPct.toFixed(1)}%)
          </span>
          <span className="gs-vote-legend--abstain">
            Abstain {formatCompactVotes(votesAbstain)} ({abstainPct.toFixed(1)}%)
          </span>
        </div>
      )}
    </div>
  );
}
