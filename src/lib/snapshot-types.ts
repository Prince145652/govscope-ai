export type SnapshotFilterState = "pending" | "active" | "closed";
export type SnapshotProposalState = SnapshotFilterState | "unknown";

export const ALLOWED_SNAPSHOT_SPACES = ["aavedao.eth", "arbitrumfoundation.eth"] as const;
export type AllowedSnapshotSpaceId = (typeof ALLOWED_SNAPSHOT_SPACES)[number];

export interface CuratedSnapshotSpace {
  id: AllowedSnapshotSpaceId;
  name: string;
  symbol: string;
  description: string;
}

export const CURATED_SNAPSHOT_SPACES: ReadonlyArray<CuratedSnapshotSpace> = [
  {
    id: "aavedao.eth",
    name: "Aave DAO",
    symbol: "AAVE",
    description: "Live Aave protocol governance proposals & recorded Snapshot ballots via Snapshot Hub",
  },
  {
    id: "arbitrumfoundation.eth",
    name: "Arbitrum DAO",
    symbol: "ARB",
    description: "Live Arbitrum governance proposals & recorded Snapshot ballots via Snapshot Hub",
  },
];

export interface SnapshotSpaceRaw {
  id: string;
  name?: string | null;
  about?: string | null;
  network?: string | null;
  symbol?: string | null;
  followersCount?: number | null;
  proposalsCount?: number | null;
}

export interface SnapshotProposalRaw {
  id: string;
  title: string;
  body?: string | null;
  choices?: string[] | null;
  scores?: number[] | null;
  scores_total?: number | null;
  scores_state?: string | null;
  votes?: number | null;
  quorum?: number | null;
  quorumType?: string | null;
  type?: string | null;
  state?: string | null;
  start?: number | null;
  end?: number | null;
  created?: number | null;
  author?: string | null;
  link?: string | null;
  discussion?: string | null;
  snapshot?: number | null;
  symbol?: string | null;
  space?: {
    id: string;
    name?: string | null;
    symbol?: string | null;
  } | null;
}

export interface SnapshotVoteRaw {
  id: string;
  voter: string;
  choice: unknown;
  vp?: number | null;
  reason?: string | null;
  created?: number | null;
  app?: string | null;
}

export interface SnapshotChoiceScore {
  index: number;
  label: string;
  score: number;
  pct: number;
}

export interface SnapshotOutcomeSummary {
  label: string;
  established: boolean;
  quorumConfigured: boolean;
  quorumVerified: boolean;
  quorumMet: boolean | null;
  quorumPct: number | null;
  leadingChoice: string | null;
  isTie: boolean;
}

export interface WeightedChoiceAllocation {
  choiceIndex: number;
  label: string;
  rawWeight: number;
  relativePct: number;
}

export interface LiveSnapshotProposal {
  isDemoData: false;
  source: "snapshot_graphql";
  id: string;
  cacheId: string; // `snapshot:${id}`
  spaceId: string;
  spaceName: string;
  symbol: string;
  title: string;
  body: string;
  votingType: string;
  state: SnapshotProposalState;
  author: string;
  createdAtIso: string;
  startAtIso: string;
  endAtIso: string;
  choices: string[];
  choiceScores: SnapshotChoiceScore[];
  scoresTotal: number;
  scoresState: string;
  votesCount: number;
  quorum: number;
  quorumType: string;
  outcome: SnapshotOutcomeSummary;
  snapshotUrl: string;
  discussionUrl: string | null;
}

export interface LiveSnapshotVote {
  id: string;
  voter: string;
  choiceRaw: unknown;
  choiceLabel: string;
  weightedAllocations?: WeightedChoiceAllocation[];
  vp: number;
  vpFormatted: string;
  reason: string;
  createdAtIso: string;
}

export interface SnapshotProposalsPage {
  isDemoData: false;
  source: "snapshot_graphql";
  space: {
    id: string;
    name: string;
    symbol: string;
    followersCount: number | null;
    proposalsCount: number | null;
  };
  proposals: LiveSnapshotProposal[];
  hasMore: boolean;
  skip: number;
  first: number;
}

export interface SnapshotProposalDetail {
  isDemoData: false;
  source: "snapshot_graphql";
  proposal: LiveSnapshotProposal;
  topVotes: LiveSnapshotVote[];
}

export interface SnapshotAnalysisDossier {
  isDemoData: false;
  source: "snapshot_graphql";
  proposal: LiveSnapshotProposal;
  topVotes: LiveSnapshotVote[];
  bodyExcerpt: string;
  bodyTruncated: boolean;
}
