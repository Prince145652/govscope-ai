import {
  buildProposalAnalysisDossier,
  getTreasuryOverview,
  queryDelegates,
  queryProposals,
  simulateQuorumChange,
} from "@/lib/governance-service";
import {
  buildSnapshotAnalysisDossier,
  fetchSnapshotProposals,
  isAllowedSnapshotSpaceId,
  SnapshotServiceError,
} from "@/lib/snapshot-service";
import { ALLOWED_SNAPSHOT_SPACES, CURATED_SNAPSHOT_SPACES } from "@/lib/snapshot-types";
import { tool } from "ai";
import { z } from "zod";

export const governanceTools = {
  get_treasury_overview: tool({
    description:
      "Get the DAO's DEMO DATA treasury overview, including total value, asset allocation, monthly inflows/outflows, burn rate, and runway.",
    inputSchema: z.object({
      includeMonthlyHistory: z
        .boolean()
        .optional()
        .describe("Whether to include the 12-month cashflow and spend-category series."),
    }),
    execute: async ({ includeMonthlyHistory = true }) => {
      const overview = getTreasuryOverview();
      return JSON.stringify(
        includeMonthlyHistory ? overview : { ...overview, monthlyFlows: undefined },
      );
    },
  }),

  list_proposals: tool({
    description:
      "List and filter DAO governance proposals (DEMO DATA) by status, category, or search text.",
    inputSchema: z.object({
      status: z
        .enum(["all", "active", "passed", "rejected", "pending"])
        .optional()
        .describe("Filter by proposal status."),
      category: z
        .enum(["all", "Treasury", "Protocol", "Governance", "Security", "Ecosystem"])
        .optional()
        .describe("Filter by proposal category."),
      query: z.string().optional().describe("Search term across proposal code, title, or summary."),
    }),
    execute: async ({ status, category, query }) => {
      const proposals = queryProposals({ status, category, query });
      return JSON.stringify({
        isDemoData: true,
        count: proposals.length,
        proposals: proposals.map((p) => ({
          id: p.id,
          code: p.code,
          title: p.title,
          category: p.category,
          status: p.status,
          author: p.author,
          votingEndsAt: p.votingEndsAt,
          quorumRequired: p.quorumRequired,
          votesFor: p.votesFor,
          votesAgainst: p.votesAgainst,
          votesAbstain: p.votesAbstain,
          requestedAmountUsd: p.requestedAmountUsd,
          summary: p.summary,
        })),
      });
    },
  }),

  get_proposal_details: tool({
    description:
      "Get full details, specification, risk factors, pros/cons, financial impact, and top delegate votes for a specific proposal by code (e.g. GIP-104) or id.",
    inputSchema: z.object({
      proposalIdOrCode: z
        .string()
        .trim()
        .min(1)
        .describe("Proposal code like GIP-105 or id like gip-105."),
    }),
    execute: async ({ proposalIdOrCode }) => {
      const dossier = buildProposalAnalysisDossier(proposalIdOrCode);
      if (!dossier) {
        return JSON.stringify({ error: `Proposal "${proposalIdOrCode}" not found.` });
      }
      return JSON.stringify(dossier);
    },
  }),

  analyze_proposal: tool({
    description:
      "Compile a complete governance risk, treasury impact, and voting analysis dossier for a proposal so you can generate an interactive AI Proposal Analysis interface.",
    inputSchema: z.object({
      proposalIdOrCode: z
        .string()
        .trim()
        .min(1)
        .describe("Proposal code like GIP-104 or id like gip-104."),
    }),
    execute: async ({ proposalIdOrCode }) => {
      const dossier = buildProposalAnalysisDossier(proposalIdOrCode);
      if (!dossier) {
        return JSON.stringify({ error: `Proposal "${proposalIdOrCode}" not found.` });
      }
      return JSON.stringify(dossier);
    },
  }),

  list_delegates: tool({
    description:
      "List DAO delegates (DEMO DATA) with voting power, participation rates, focus areas, and recent voting history.",
    inputSchema: z.object({
      query: z.string().optional().describe("Search handle, role, or focus area."),
      focus: z
        .enum(["all", "Treasury", "Protocol", "Governance", "Security", "Ecosystem"])
        .optional()
        .describe("Filter delegates by governance focus area."),
      minParticipationPct: z
        .number()
        .min(0)
        .max(100)
        .optional()
        .describe("Minimum participation rate percentage."),
      sortBy: z
        .enum(["votingPower", "participation", "votesCast"])
        .optional()
        .describe("Sort field."),
    }),
    execute: async ({ query, focus, minParticipationPct, sortBy }) => {
      const delegates = queryDelegates({ query, focus, minParticipationPct, sortBy });
      return JSON.stringify({
        isDemoData: true,
        count: delegates.length,
        delegates,
      });
    },
  }),

  simulate_quorum: tool({
    description:
      "Simulate changing the DAO's quorum percentage (DEMO DATA) across recent proposals to see which proposals pass or miss quorum.",
    inputSchema: z.object({
      quorumPct: z
        .number()
        .min(1)
        .max(15)
        .describe("Simulated quorum percentage of circulating supply, e.g. 3.25."),
    }),
    execute: async ({ quorumPct }) => {
      return JSON.stringify(simulateQuorumChange(quorumPct));
    },
  }),

  list_snapshot_proposals: tool({
    description:
      'List LIVE governance proposals from Snapshot GraphQL (read-only) strictly for supported spaces: "aavedao.eth" and "arbitrumfoundation.eth".',
    inputSchema: z.object({
      space: z
        .enum(ALLOWED_SNAPSHOT_SPACES)
        .optional()
        .describe('Snapshot space ID ("aavedao.eth" or "arbitrumfoundation.eth"). Defaults to "aavedao.eth".'),
      state: z
        .enum(["all", "active", "pending", "closed"])
        .optional()
        .describe('Filter by Snapshot proposal state ("all", "active", "pending", or "closed").'),
      limit: z
        .number()
        .int()
        .min(1)
        .max(20)
        .optional()
        .describe("Maximum number of proposals to return (1-20, default 10)."),
      skip: z
        .number()
        .int()
        .min(0)
        .max(200)
        .optional()
        .describe("Pagination offset (default 0)."),
    }),
    execute: async ({ space = "aavedao.eth", state = "all", limit = 10, skip = 0 }, options) => {
      const normalizedSpace = typeof space === "string" ? space.trim().toLowerCase() : "";
      if (!isAllowedSnapshotSpaceId(normalizedSpace)) {
        return JSON.stringify({
          isDemoData: false,
          source: "snapshot_graphql",
          error: `Unsupported Snapshot space "${space}". Only "aavedao.eth" and "arbitrumfoundation.eth" are allowed.`,
          status: 400,
        });
      }

      try {
        const page = await fetchSnapshotProposals({
          space: normalizedSpace,
          state,
          first: limit,
          skip,
          signal: options?.abortSignal,
        });
        return JSON.stringify({
          isDemoData: page.isDemoData,
          source: page.source,
          curatedSpaces: CURATED_SNAPSHOT_SPACES,
          space: page.space,
          hasMore: page.hasMore,
          skip: page.skip,
          first: page.first,
          count: page.proposals.length,
          proposals: page.proposals.map((proposal) => ({
            id: proposal.id,
            cacheId: proposal.cacheId,
            spaceId: proposal.spaceId,
            spaceName: proposal.spaceName,
            symbol: proposal.symbol,
            title: proposal.title,
            votingType: proposal.votingType,
            state: proposal.state,
            author: proposal.author,
            createdAtIso: proposal.createdAtIso,
            startAtIso: proposal.startAtIso,
            endAtIso: proposal.endAtIso,
            choices: proposal.choices,
            choiceScores: proposal.choiceScores,
            scoresTotal: proposal.scoresTotal,
            scoresState: proposal.scoresState,
            votesCount: proposal.votesCount,
            quorum: proposal.quorum,
            quorumType: proposal.quorumType,
            outcome: proposal.outcome,
            snapshotUrl: proposal.snapshotUrl,
            discussionUrl: proposal.discussionUrl,
          })),
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        const status = error instanceof SnapshotServiceError ? error.status : 500;
        return JSON.stringify({
          isDemoData: false,
          source: "snapshot_graphql",
          error: message,
          status,
        });
      }
    },
  }),

  get_snapshot_proposal_details: tool({
    description:
      "Get LIVE Snapshot proposal details, description excerpt, choice scores, quorum metadata, un-fabricated outcome summary, and sampled top recorded Snapshot voters (not DAO delegates; includes optional vote reason only when non-empty) with weighted/array/single choice semantics by proposal ID (0x... or snapshot:0x...).",
    inputSchema: z.object({
      proposalId: z
        .string()
        .trim()
        .min(1)
        .describe('Snapshot proposal ID (e.g. "0x..." or "snapshot:0x...").'),
    }),
    execute: async ({ proposalId }, options) => {
      try {
        const dossier = await buildSnapshotAnalysisDossier(proposalId, options?.abortSignal);
        if (!dossier) {
          return JSON.stringify({
            isDemoData: false,
            source: "snapshot_graphql",
            error: `Snapshot proposal "${proposalId}" was not found.`,
            status: 404,
          });
        }
        if (!isAllowedSnapshotSpaceId(dossier.proposal.spaceId)) {
          return JSON.stringify({
            isDemoData: false,
            source: "snapshot_graphql",
            error: `Unsupported Snapshot space "${dossier.proposal.spaceId}". Only "aavedao.eth" and "arbitrumfoundation.eth" are allowed.`,
            status: 400,
          });
        }
        return JSON.stringify({
          isDemoData: dossier.isDemoData,
          source: dossier.source,
          proposal: {
            ...dossier.proposal,
            body: dossier.bodyExcerpt,
          },
          bodyTruncated: dossier.bodyTruncated,
          topVotes: dossier.topVotes.map((vote) => ({
            ...vote,
            reason: vote.reason.trim() || undefined,
          })),
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        const status = error instanceof SnapshotServiceError ? error.status : 500;
        return JSON.stringify({
          isDemoData: false,
          source: "snapshot_graphql",
          error: message,
          status,
        });
      }
    },
  }),
};
