import {
  DEMO_DAO_METADATA,
  DEMO_DELEGATES,
  DEMO_MONTHLY_TREASURY_FLOWS,
  DEMO_PROPOSALS,
  DEMO_TREASURY_ASSETS,
} from "@/data/dao-data";
import type {
  Delegate,
  Proposal,
  ProposalCategory,
  ProposalStatus,
  TreasuryOverview,
} from "@/lib/dao-types";

export function formatCompactUsd(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? "-" : "";
  if (abs >= 1_000_000_000) return `${sign}$${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(1)}K`;
  return `${sign}$${abs.toFixed(0)}`;
}

export function formatCompactVotes(votes: number): string {
  const abs = Math.abs(votes);
  if (abs >= 1_000_000) return `${(votes / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${(votes / 1_000).toFixed(0)}K`;
  return String(votes);
}

export function getTreasuryOverview(): TreasuryOverview {
  const totalValueUsd = DEMO_TREASURY_ASSETS.reduce((sum, a) => sum + a.valueUsd, 0);
  const liquidReservesUsd = DEMO_TREASURY_ASSETS.filter((a) => a.liquid).reduce(
    (sum, a) => sum + a.valueUsd,
    0,
  );
  const stablecoinReservesUsd = DEMO_TREASURY_ASSETS.filter(
    (a) => a.category === "Stablecoins",
  ).reduce((sum, a) => sum + a.valueUsd, 0);
  const nativeTokenReservesUsd = DEMO_TREASURY_ASSETS.filter(
    (a) => a.category === "Native Token",
  ).reduce((sum, a) => sum + a.valueUsd, 0);

  const monthCount = DEMO_MONTHLY_TREASURY_FLOWS.length || 1;
  const totalOutflow = DEMO_MONTHLY_TREASURY_FLOWS.reduce((s, m) => s + m.outflowUsd, 0);
  const totalInflow = DEMO_MONTHLY_TREASURY_FLOWS.reduce((s, m) => s + m.inflowUsd, 0);
  const monthlyBurnAvgUsd = Math.round(totalOutflow / monthCount);
  const monthlyInflowAvgUsd = Math.round(totalInflow / monthCount);
  const netMonthlyBurnUsd = Math.max(monthlyBurnAvgUsd - monthlyInflowAvgUsd, 1);

  const liquidRunwayMonths = Number((liquidReservesUsd / monthlyBurnAvgUsd).toFixed(1));
  const totalRunwayMonths = Number((totalValueUsd / monthlyBurnAvgUsd).toFixed(1));
  const nonNativeShare = totalValueUsd > 0 ? (totalValueUsd - nativeTokenReservesUsd) / totalValueUsd : 0;
  const diversificationScore = Math.min(100, Math.round(nonNativeShare * 100));

  return {
    daoName: DEMO_DAO_METADATA.daoName,
    tokenSymbol: DEMO_DAO_METADATA.tokenSymbol,
    isDemoData: true,
    asOf: DEMO_DAO_METADATA.asOf,
    totalValueUsd,
    liquidReservesUsd,
    stablecoinReservesUsd,
    nativeTokenReservesUsd,
    monthlyBurnAvgUsd,
    monthlyInflowAvgUsd,
    netMonthlyBurnUsd,
    liquidRunwayMonths,
    totalRunwayMonths,
    diversificationScore,
    assets: DEMO_TREASURY_ASSETS,
    monthlyFlows: DEMO_MONTHLY_TREASURY_FLOWS,
  };
}

export interface ProposalVoteMetrics {
  totalVotes: number;
  forPct: number;
  againstPct: number;
  abstainPct: number;
  quorumPct: number;
  quorumReached: boolean;
  quorumGap: number;
}

export function getProposalVoteMetrics(proposal: Proposal): ProposalVoteMetrics {
  const totalVotes = proposal.votesFor + proposal.votesAgainst + proposal.votesAbstain;
  const forPct = totalVotes > 0 ? Number(((proposal.votesFor / totalVotes) * 100).toFixed(1)) : 0;
  const againstPct =
    totalVotes > 0 ? Number(((proposal.votesAgainst / totalVotes) * 100).toFixed(1)) : 0;
  const abstainPct =
    totalVotes > 0 ? Number(((proposal.votesAbstain / totalVotes) * 100).toFixed(1)) : 0;
  const quorumPct =
    proposal.quorumRequired > 0
      ? Number(Math.min(150, (totalVotes / proposal.quorumRequired) * 100).toFixed(1))
      : 100;
  const quorumReached = totalVotes >= proposal.quorumRequired;
  const quorumGap = Math.max(0, proposal.quorumRequired - totalVotes);

  return {
    totalVotes,
    forPct,
    againstPct,
    abstainPct,
    quorumPct,
    quorumReached,
    quorumGap,
  };
}

export function queryProposals(options?: {
  status?: ProposalStatus | "all";
  category?: ProposalCategory | "all";
  query?: string;
}): Proposal[] {
  const status = options?.status ?? "all";
  const category = options?.category ?? "all";
  const q = options?.query?.trim().toLowerCase() ?? "";

  return DEMO_PROPOSALS.filter((p) => {
    if (status !== "all" && p.status !== status) return false;
    if (category !== "all" && p.category !== category) return false;
    if (q) {
      const hay = `${p.code} ${p.title} ${p.summary} ${p.author} ${p.category}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function getProposalByIdOrCode(idOrCode: string): Proposal | undefined {
  const normalized = idOrCode.trim().toLowerCase();
  return DEMO_PROPOSALS.find(
    (p) => p.id.toLowerCase() === normalized || p.code.toLowerCase() === normalized,
  );
}

export function buildProposalAnalysisDossier(idOrCode: string) {
  const proposal = getProposalByIdOrCode(idOrCode);
  if (!proposal) return null;

  const treasury = getTreasuryOverview();
  const metrics = getProposalVoteMetrics(proposal);
  const highRiskCount = proposal.riskFactors.filter((r) => r.severity === "high").length;
  const mediumRiskCount = proposal.riskFactors.filter((r) => r.severity === "medium").length;
  const overallRisk =
    highRiskCount > 0 ? "High" : mediumRiskCount > 0 ? "Moderate" : "Low";

  const treasurySharePct =
    treasury.totalValueUsd > 0
      ? Number(((proposal.requestedAmountUsd / treasury.totalValueUsd) * 100).toFixed(2))
      : 0;
  const liquidSharePct =
    treasury.liquidReservesUsd > 0
      ? Number(((proposal.requestedAmountUsd / treasury.liquidReservesUsd) * 100).toFixed(2))
      : 0;

  return {
    isDemoData: true,
    daoName: DEMO_DAO_METADATA.daoName,
    proposal,
    voteMetrics: metrics,
    overallRisk,
    treasuryContext: {
      totalValueUsd: treasury.totalValueUsd,
      liquidReservesUsd: treasury.liquidReservesUsd,
      requestedAmountUsd: proposal.requestedAmountUsd,
      pctOfTotalTreasury: treasurySharePct,
      pctOfLiquidReserves: liquidSharePct,
      liquidRunwayMonths: treasury.liquidRunwayMonths,
    },
  };
}

export function queryDelegates(options?: {
  query?: string;
  focus?: ProposalCategory | "all";
  minParticipationPct?: number;
  sortBy?: "votingPower" | "participation" | "votesCast";
}): Delegate[] {
  const q = options?.query?.trim().toLowerCase() ?? "";
  const focus = options?.focus ?? "all";
  const minPart = options?.minParticipationPct ?? 0;
  const sortBy = options?.sortBy ?? "votingPower";

  return [...DEMO_DELEGATES]
    .filter((d) => {
      if (focus !== "all" && !d.focusAreas.includes(focus)) return false;
      if (d.participationRatePct < minPart) return false;
      if (q) {
        const hay = `${d.handle} ${d.address} ${d.roleTag} ${d.statement} ${d.focusAreas.join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (sortBy === "participation") return b.participationRatePct - a.participationRatePct;
      if (sortBy === "votesCast") return b.votesCast - a.votesCast;
      return b.votingPower - a.votingPower;
    });
}

export function resolveSelectedDelegate(
  delegates: Delegate[],
  selectedId: string | null,
): Delegate | null {
  if (!selectedId) return null;
  return delegates.find((d) => d.id === selectedId) ?? null;
}

export function buildDelegateProfilePrompt(delegate: Delegate): string {
  return `Profile delegate ${delegate.handle} (${delegate.roleTag}): analyze their ${delegate.participationRatePct}% participation rate, ${formatCompactVotes(delegate.votingPower)} AETH (${delegate.votingPowerPct.toFixed(2)}%) voting power, For/Against/Abstain stance (${delegate.forRatePct}%/${delegate.againstRatePct}%/${delegate.abstainRatePct}%), and recent proposal voting rationales.`;
}

export function buildDelegateComparisonPrompt(
  delegates: Delegate[],
  selectedDelegate?: Delegate | null,
): string {
  const topHandles = delegates
    .slice(0, 6)
    .map((d) => d.handle)
    .join(", ");
  if (selectedDelegate) {
    return `Compare ${selectedDelegate.handle} against top AetherDAO delegates (${topHandles}) by voting power, participation rate, and alignment on GIP-104, GIP-105, and GIP-106. Generate an interactive comparison table and chart.`;
  }
  return `Compare the top AetherDAO delegates (${topHandles}) by voting power, participation rate, and alignment on GIP-104, GIP-105, and GIP-106. Generate an interactive comparison table and chart.`;
}

export function simulateQuorumChange(newQuorumPct: number) {
  const clampedPct = Math.max(1, Math.min(15, newQuorumPct));
  const newThresholdVotes = Math.round(
    (DEMO_DAO_METADATA.totalCirculatingSupply * clampedPct) / 100,
  );
  const currentThresholdVotes = DEMO_DAO_METADATA.quorumThresholdVotes;

  const proposals = DEMO_PROPOSALS.filter((p) => p.status !== "pending").map((p) => {
    const m = getProposalVoteMetrics(p);
    const passesCurrentQuorum = m.totalVotes >= currentThresholdVotes;
    const passesNewQuorum = m.totalVotes >= newThresholdVotes;
    return {
      code: p.code,
      title: p.title,
      status: p.status,
      totalVotes: m.totalVotes,
      votesFor: p.votesFor,
      votesAgainst: p.votesAgainst,
      passesCurrentQuorum,
      passesNewQuorum,
      changed: passesCurrentQuorum !== passesNewQuorum,
    };
  });

  return {
    isDemoData: true,
    currentQuorumPct: DEMO_DAO_METADATA.quorumThresholdPct,
    currentThresholdVotes,
    simulatedQuorumPct: clampedPct,
    simulatedThresholdVotes: newThresholdVotes,
    deltaVotes: newThresholdVotes - currentThresholdVotes,
    proposals,
  };
}
