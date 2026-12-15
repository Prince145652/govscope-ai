"use client";

import { DelegateDetailPanel } from "@/components/governance/delegate-detail-panel";
import { GovernancePageShell, StatCard } from "@/components/governance/shared";
import { SearchIcon, SparklesIcon } from "@/components/icons";
import { DEMO_DAO_METADATA, DEMO_DELEGATES } from "@/data/dao-data";
import type { Delegate, ProposalCategory } from "@/lib/dao-types";
import {
  buildDelegateComparisonPrompt,
  buildDelegateProfilePrompt,
  formatCompactVotes,
  queryDelegates,
  resolveSelectedDelegate,
} from "@/lib/governance-service";
import { useEffect, useMemo, useState, type KeyboardEvent } from "react";

export { DelegateDetailPanel };

interface DelegateExplorerProps {
  onAskAi: (prompt: string) => void;
  initialSelectedId?: string | null;
}

const FOCUS_OPTIONS: Array<ProposalCategory | "all"> = [
  "all",
  "Treasury",
  "Security",
  "Governance",
  "Protocol",
  "Ecosystem",
];

export function DelegateExplorer({
  onAskAi,
  initialSelectedId = null,
}: DelegateExplorerProps) {
  const [search, setSearch] = useState("");
  const [focus, setFocus] = useState<ProposalCategory | "all">("all");
  const [minParticipation, setMinParticipation] = useState<number>(0);
  const [sortBy, setSortBy] = useState<"votingPower" | "participation" | "votesCast">(
    "votingPower",
  );
  const [selectedId, setSelectedId] = useState<string | null>(initialSelectedId);

  const delegates = useMemo(
    () =>
      queryDelegates({
        query: search,
        focus,
        minParticipationPct: minParticipation,
        sortBy,
      }),
    [search, focus, minParticipation, sortBy],
  );

  const selectedDelegate: Delegate | null = useMemo(
    () => resolveSelectedDelegate(delegates, selectedId),
    [delegates, selectedId],
  );

  useEffect(() => {
    if (!selectedDelegate) return;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        setSelectedId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedDelegate]);

  const top5Share = useMemo(() => {
    const sorted = [...DEMO_DELEGATES].sort((a, b) => b.votingPower - a.votingPower);
    return sorted
      .slice(0, 5)
      .reduce((sum, d) => sum + d.votingPowerPct, 0)
      .toFixed(2);
  }, []);

  const avgParticipation = useMemo(() => {
    const total = DEMO_DELEGATES.reduce((sum, d) => sum + d.participationRatePct, 0);
    return (total / DEMO_DELEGATES.length).toFixed(1);
  }, []);

  const handleRowKeyDown = (event: KeyboardEvent<HTMLTableRowElement>, delegateId: string) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      setSelectedId(delegateId);
    }
  };

  return (
    <GovernancePageShell
      title="Delegate Explorer"
      mobileTitle="Delegates"
      subtitle="Inspect voting power concentration, attendance rates, and historical proposal rationales."
      actions={
        <button
          type="button"
          className="gs-btn gs-btn--primary"
          onClick={() => onAskAi(buildDelegateComparisonPrompt(delegates, selectedDelegate))}
        >
          <SparklesIcon />
          <span>Compare with AI</span>
        </button>
      }
    >
      <div className="gs-stats-grid">
        <StatCard
          label="Delegated Supply"
          value={`${formatCompactVotes(DEMO_DAO_METADATA.totalDelegatedSupply)} AETH`}
          hint="42.5% of 100M circulating supply"
          accent="blue"
        />
        <StatCard
          label="Top-5 Voting Share"
          value={`${top5Share}%`}
          hint="Of total delegated AETH power"
          accent="indigo"
        />
        <StatCard
          label="Avg Participation"
          value={`${avgParticipation}%`}
          hint="Across tracked active delegates"
          accent="emerald"
        />
        <StatCard
          label="Quorum Bar"
          value={`${DEMO_DAO_METADATA.quorumThresholdPct.toFixed(1)}%`}
          hint={`${formatCompactVotes(DEMO_DAO_METADATA.quorumThresholdVotes)} AETH required`}
          accent="amber"
        />
      </div>

      <div className="gs-toolbar">
        <div className="gs-search-field">
          <SearchIcon />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search delegate ENS, address, or focus..."
            aria-label="Search delegates"
          />
        </div>

        <select
          className="gs-select"
          aria-label="Filter by focus area"
          value={focus}
          onChange={(e) => setFocus(e.target.value as ProposalCategory | "all")}
        >
          {FOCUS_OPTIONS.map((f) => (
            <option key={f} value={f}>
              {f === "all" ? "All Focus Areas" : f}
            </option>
          ))}
        </select>

        <select
          className="gs-select"
          aria-label="Minimum participation"
          value={String(minParticipation)}
          onChange={(e) => setMinParticipation(Number(e.target.value))}
        >
          <option value="0">Any Participation</option>
          <option value="85">85%+ Participation</option>
          <option value="90">90%+ Participation</option>
          <option value="95">95%+ Participation</option>
        </select>

        <select
          className="gs-select"
          aria-label="Sort delegates"
          value={sortBy}
          onChange={(e) =>
            setSortBy(e.target.value as "votingPower" | "participation" | "votesCast")
          }
        >
          <option value="votingPower">Sort: Voting Power</option>
          <option value="participation">Sort: Participation</option>
          <option value="votesCast">Sort: Votes Cast</option>
        </select>
      </div>

      {delegates.length === 0 ? (
        <div className="gs-empty-state">
          <h3>No delegates match your filters</h3>
          <p>Lower the minimum participation threshold or clear your search query.</p>
          <button
            type="button"
            className="gs-btn gs-btn--outline"
            onClick={() => {
              setSearch("");
              setFocus("all");
              setMinParticipation(0);
              setSelectedId(null);
            }}
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className={selectedDelegate ? "gs-split-layout" : "gs-split-layout gs-split-layout--single"}>
          <div className="gs-panel gs-panel--flush">
            {!selectedDelegate ? (
              <div className="gs-delegate-hint">
                Select any delegate row to inspect voting power, participation rate, voting history,
                and rationales.
              </div>
            ) : null}
            <div className="gs-table-wrap">
              <table className="gs-table gs-table--interactive" aria-label="Delegate leaderboard">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Delegate</th>
                    <th className="is-right">Voting Power</th>
                    <th className="is-right">Share</th>
                    <th className="is-right">Participation</th>
                    <th className="is-right">Delegators</th>
                  </tr>
                </thead>
                <tbody>
                  {delegates.map((delegate) => {
                    const isSelected = selectedDelegate?.id === delegate.id;
                    return (
                      <tr
                        key={delegate.id}
                        tabIndex={0}
                        aria-selected={isSelected}
                        data-delegate-id={delegate.id}
                        className={isSelected ? "is-selected" : ""}
                        onClick={() => setSelectedId(delegate.id)}
                        onKeyDown={(e) => handleRowKeyDown(e, delegate.id)}
                      >
                        <td className="gs-mono gs-muted">{delegate.rank}</td>
                        <td>
                          <div className="gs-asset-cell">
                            <strong>{delegate.handle}</strong>
                            <span>{delegate.roleTag}</span>
                          </div>
                        </td>
                        <td className="is-right gs-mono">
                          {formatCompactVotes(delegate.votingPower)}
                        </td>
                        <td className="is-right gs-mono">
                          {delegate.votingPowerPct.toFixed(2)}%
                        </td>
                        <td className="is-right">
                          <div className="gs-part-cell">
                            <span className="gs-mono">{delegate.participationRatePct}%</span>
                            <div className="gs-mini-progress">
                              <div style={{ width: `${delegate.participationRatePct}%` }} />
                            </div>
                          </div>
                        </td>
                        <td className="is-right gs-mono">{delegate.delegators}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {selectedDelegate ? (
            <>
              <div
                className="gs-drawer-backdrop"
                aria-hidden="true"
                onClick={() => setSelectedId(null)}
              />
              <DelegateDetailPanel
                delegate={selectedDelegate}
                onClose={() => setSelectedId(null)}
                onAnalyzeDelegate={(d) => onAskAi(buildDelegateProfilePrompt(d))}
                onCompareDelegate={(d) => onAskAi(buildDelegateComparisonPrompt(delegates, d))}
              />
            </>
          ) : null}
        </div>
      )}
    </GovernancePageShell>
  );
}
