/**
 * Core domain types for GovScope AI DAO governance analytics.
 *
 * Designed as an adapter-friendly model so the current DEMO DATA repository
 * can later be swapped for live Snapshot, Tally, Safe, or Dune feeds without
 * changing UI components or OpenUI tools.
 */

export type ProposalStatus = "active" | "passed" | "rejected" | "pending";

export type ProposalCategory =
  | "Treasury"
  | "Protocol"
  | "Governance"
  | "Security"
  | "Ecosystem";

export type VoteChoice = "for" | "against" | "abstain";

export type RiskSeverity = "low" | "medium" | "high";

export interface TreasuryAsset {
  symbol: string;
  name: string;
  category: "Stablecoins" | "ETH & LSTs" | "Native Token" | "Ecosystem";
  balance: number;
  priceUsd: number;
  valueUsd: number;
  change24hPct: number;
  liquid: boolean;
  custody: string;
}

export interface MonthlyTreasuryFlow {
  month: string;
  inflowUsd: number;
  outflowUsd: number;
  coreGrantsUsd: number;
  securityAuditsUsd: number;
  ecosystemUsd: number;
  operationsUsd: number;
}

export interface TreasuryOverview {
  daoName: string;
  tokenSymbol: string;
  isDemoData: true;
  asOf: string;
  totalValueUsd: number;
  liquidReservesUsd: number;
  stablecoinReservesUsd: number;
  nativeTokenReservesUsd: number;
  monthlyBurnAvgUsd: number;
  monthlyInflowAvgUsd: number;
  netMonthlyBurnUsd: number;
  liquidRunwayMonths: number;
  totalRunwayMonths: number;
  diversificationScore: number;
  assets: TreasuryAsset[];
  monthlyFlows: MonthlyTreasuryFlow[];
}

export interface ProposalRiskFactor {
  area: string;
  severity: RiskSeverity;
  detail: string;
}

export interface ProposalDelegateVote {
  delegateId: string;
  delegateHandle: string;
  choice: VoteChoice;
  votingPower: number;
  rationale: string;
}

export interface Proposal {
  id: string;
  code: string;
  title: string;
  category: ProposalCategory;
  status: ProposalStatus;
  author: string;
  createdAt: string;
  votingStartsAt: string;
  votingEndsAt: string;
  quorumRequired: number;
  votesFor: number;
  votesAgainst: number;
  votesAbstain: number;
  requestedAmountUsd: number;
  summary: string;
  specification: string;
  financialImpact: string;
  pros: string[];
  cons: string[];
  riskFactors: ProposalRiskFactor[];
  topVotes: ProposalDelegateVote[];
}

export interface DelegateVoteHistoryEntry {
  proposalId: string;
  proposalCode: string;
  proposalTitle: string;
  proposalStatus: ProposalStatus;
  choice: VoteChoice;
  votedAt: string;
  votingPowerUsed: number;
  rationale: string;
}

export interface Delegate {
  id: string;
  rank: number;
  handle: string;
  address: string;
  roleTag: string;
  votingPower: number;
  votingPowerPct: number;
  delegators: number;
  participationRatePct: number;
  votesCast: number;
  totalProposalsEligible: number;
  forRatePct: number;
  againstRatePct: number;
  abstainRatePct: number;
  statement: string;
  focusAreas: ProposalCategory[];
  recentHistory: DelegateVoteHistoryEntry[];
}
