import {
  buildProposalAnalysisDossier,
  getTreasuryOverview,
  queryDelegates,
  queryProposals,
  simulateQuorumChange,
} from "@/lib/governance-service";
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
};
