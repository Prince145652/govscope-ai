"use client";

import { StatusBadge } from "@/components/governance/badges";
import { SparklesIcon } from "@/components/icons";
import type { Delegate } from "@/lib/dao-types";
import { formatCompactVotes } from "@/lib/governance-service";
import { useEffect, useRef } from "react";

export function DelegateDetailPanel({
  delegate,
  onClose,
  onAnalyzeDelegate,
  onCompareDelegate,
}: {
  delegate: Delegate;
  onClose: () => void;
  onAnalyzeDelegate: (delegate: Delegate) => void;
  onCompareDelegate: (delegate: Delegate) => void;
}) {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    closeBtnRef.current?.focus({ preventScroll: true });
  }, [delegate.id]);

  return (
    <aside
      className="gs-detail-panel gs-detail-panel--drawer"
      aria-label={`Delegate details for ${delegate.handle}`}
      data-testid="delegate-detail-panel"
    >
      <div className="gs-detail-panel__header">
        <div className="gs-detail-panel__title-bar">
          <div>
            <div className="gs-proposal-card__meta">
              <span className="gs-code-tag">Rank #{delegate.rank}</span>
              <span className="gs-category-tag">{delegate.roleTag}</span>
            </div>
            <h2 className="gs-detail-panel__title">{delegate.handle}</h2>
            <p className="gs-detail-panel__author gs-mono">
              {delegate.address} · {delegate.delegators} delegators
            </p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="gs-icon-close"
            onClick={onClose}
            aria-label="Close delegate details"
            title="Close (Esc)"
          >
            ✕
          </button>
        </div>

        <div className="gs-detail-panel__cta">
          <button
            type="button"
            className="gs-btn gs-btn--primary"
            onClick={() => onAnalyzeDelegate(delegate)}
          >
            <SparklesIcon />
            <span>Analyze with AI</span>
          </button>
          <button
            type="button"
            className="gs-btn gs-btn--outline"
            onClick={() => onCompareDelegate(delegate)}
          >
            <span>Compare vs Top Delegates</span>
          </button>
        </div>
      </div>

      <p className="gs-body-text">{delegate.statement}</p>

      <div className="gs-tag-row">
        {delegate.focusAreas.map((area) => (
          <span key={area} className="gs-category-tag">
            {area}
          </span>
        ))}
      </div>

      <div className="gs-delegate-metrics-grid">
        <div className="gs-mini-metric">
          <span>Voting Power</span>
          <strong className="gs-mono">
            {formatCompactVotes(delegate.votingPower)} AETH ({delegate.votingPowerPct.toFixed(2)}%)
          </strong>
        </div>
        <div className="gs-mini-metric">
          <span>Participation Rate</span>
          <strong className="gs-mono">
            {delegate.participationRatePct}% ({delegate.votesCast}/{delegate.totalProposalsEligible})
          </strong>
        </div>
        <div className="gs-mini-metric gs-mini-metric--wide">
          <span>For / Against / Abstain</span>
          <strong className="gs-mono">
            {delegate.forRatePct}% / {delegate.againstRatePct}% / {delegate.abstainRatePct}%
          </strong>
        </div>
      </div>

      <div className="gs-detail-section">
        <h3>Voting History ({delegate.recentHistory.length})</h3>
        {delegate.recentHistory.length === 0 ? (
          <p className="gs-muted">No recorded votes in DEMO DATA for this delegate.</p>
        ) : (
          <div className="gs-vote-list">
            {delegate.recentHistory.map((item) => (
              <div key={item.proposalId} className="gs-vote-row">
                <div className="gs-vote-row__head">
                  <div>
                    <span className="gs-code-tag">{item.proposalCode}</span>{" "}
                    <span className="gs-vote-row__title">{item.proposalTitle}</span>
                  </div>
                  <StatusBadge status={item.choice} />
                </div>
                <p>{item.rationale || "No voting rationale provided."}</p>
                <span className="gs-muted gs-mono">
                  Proposal ID: {item.proposalId} · Voted {item.votedAt} ·{" "}
                  {formatCompactVotes(item.votingPowerUsed)} AETH
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
