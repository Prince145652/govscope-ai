import assert from "node:assert/strict";
import test from "node:test";
import {
  buildProposalAnalysisDossier,
  getTreasuryOverview,
  queryProposals,
  simulateQuorumChange,
} from "@/lib/governance-service";
import {
  buildAnalyzerInstructions,
  classifyCopilotThreadSource,
  getCopilotThreadProvenanceBadgeMeta,
  GOVSCOPE_INSTRUCTIONS,
} from "@/lib/prompts";
import { resetSnapshotCacheForTest } from "@/lib/snapshot-service";
import { CURATED_SNAPSHOT_SPACES } from "@/lib/snapshot-types";
import { STARTERS } from "@/lib/starters";
import { governanceTools } from "@/lib/tools/governance";

test("getTreasuryOverview returns DEMO DATA balance sheet and positive runway metrics", () => {
  const overview = getTreasuryOverview();
  assert.equal(overview.isDemoData, true);
  assert.equal(overview.daoName, "AetherDAO");
  assert.ok(overview.totalValueUsd > overview.liquidReservesUsd);
  assert.ok(overview.liquidRunwayMonths > 0);
  assert.equal(overview.assets.length, 6);
  assert.equal(overview.monthlyFlows.length, 12);
});

test("queryProposals filters across status, category, and search query", () => {
  const active = queryProposals({ status: "active" });
  assert.ok(active.length >= 3);
  assert.ok(active.every((p) => p.status === "active"));

  const rejected = queryProposals({ status: "rejected" });
  assert.equal(rejected.length, 1);
  assert.equal(rejected[0]?.code, "GIP-101");

  const search = queryProposals({ query: "quorum" });
  assert.ok(search.some((p) => p.code === "GIP-106"));
});

test("buildProposalAnalysisDossier computes risk level and treasury share percentages", () => {
  const dossier = buildProposalAnalysisDossier("GIP-105");
  assert.ok(dossier);
  assert.equal(dossier.isDemoData, true);
  assert.equal(dossier.proposal.code, "GIP-105");
  assert.equal(dossier.overallRisk, "Moderate");
  assert.ok(dossier.treasuryContext.pctOfLiquidReserves > 0);

  assert.equal(buildProposalAnalysisDossier("does-not-exist"), null);
});

test("simulateQuorumChange updates proposal quorum outcomes at 3.25%", () => {
  const sim = simulateQuorumChange(3.25);
  assert.equal(sim.isDemoData, true);
  assert.equal(sim.simulatedThresholdVotes, 3_250_000);
  const gip106 = sim.proposals.find((p) => p.code === "GIP-106");
  assert.ok(gip106);
  assert.equal(gip106.passesCurrentQuorum, false);
  assert.equal(gip106.passesNewQuorum, true);
  assert.equal(gip106.changed, true);
});

test("OpenUI governance prompts enforce DEMO DATA disclosure and structured analyzer sections", () => {
  assert.match(GOVSCOPE_INSTRUCTIONS, /DEMO DATA/);
  assert.match(GOVSCOPE_INSTRUCTIONS, /LIVE SNAPSHOT/);
  assert.match(GOVSCOPE_INSTRUCTIONS, /aavedao\.eth/);
  assert.match(GOVSCOPE_INSTRUCTIONS, /arbitrumfoundation\.eth/);
  assert.match(GOVSCOPE_INSTRUCTIONS, /outcome\.established/);
  assert.match(GOVSCOPE_INSTRUCTIONS, /outcome\.label/);
  assert.match(GOVSCOPE_INSTRUCTIONS, /outcome\.quorumVerified/);
  assert.match(GOVSCOPE_INSTRUCTIONS, /outcome\.quorumMet/);
  assert.match(GOVSCOPE_INSTRUCTIONS, /outcome\.leadingChoice/);
  assert.match(GOVSCOPE_INSTRUCTIONS, /outcome\.isTie/);
  assert.doesNotMatch(GOVSCOPE_INSTRUCTIONS, /outcome\.statusLabel|outcome\.note/);
  const analyzerPrompt = buildAnalyzerInstructions("risk");
  assert.match(analyzerPrompt, /AI Proposal Analyzer/);
  assert.match(analyzerPrompt, /Risk Assessment/);
});

test("STARTERS balance live Snapshot spaces and AetherDAO DEMO DATA prompts", () => {
  assert.equal(STARTERS.length, 4);
  const prompts = STARTERS.map((s) => s.prompt).join("\n");
  assert.match(prompts, /aavedao\.eth/);
  assert.match(prompts, /arbitrumfoundation\.eth/);
  assert.match(prompts, /DEMO DATA/);
});

test("governanceTools preserves all six AetherDAO DEMO DATA tools alongside Snapshot tools", async () => {
  const toolNames = Object.keys(governanceTools);
  for (const required of [
    "get_treasury_overview",
    "list_proposals",
    "get_proposal_details",
    "analyze_proposal",
    "list_delegates",
    "simulate_quorum",
    "list_snapshot_proposals",
    "get_snapshot_proposal_details",
  ]) {
    assert.ok(toolNames.includes(required), `Missing tool: ${required}`);
  }

  const execCtx = { toolCallId: "test-call", messages: [], context: {} };
  const treasury = JSON.parse(
    String(await governanceTools.get_treasury_overview.execute?.({ includeMonthlyHistory: false }, execCtx)),
  );
  assert.equal(treasury.isDemoData, true);
  assert.equal(treasury.monthlyFlows, undefined);

  const proposals = JSON.parse(
    String(await governanceTools.list_proposals.execute?.({ status: "active" }, execCtx)),
  );
  assert.equal(proposals.isDemoData, true);
  assert.ok(proposals.count > 0);

  const details = JSON.parse(
    String(await governanceTools.get_proposal_details.execute?.({ proposalIdOrCode: "GIP-105" }, execCtx)),
  );
  assert.equal(details.isDemoData, true);
  assert.equal(details.proposal.code, "GIP-105");

  const analysis = JSON.parse(
    String(await governanceTools.analyze_proposal.execute?.({ proposalIdOrCode: "GIP-105" }, execCtx)),
  );
  assert.equal(analysis.isDemoData, true);
  assert.equal(analysis.proposal.code, "GIP-105");

  const delegates = JSON.parse(
    String(await governanceTools.list_delegates.execute?.({ sortBy: "votingPower" }, execCtx)),
  );
  assert.equal(delegates.isDemoData, true);
  assert.ok(delegates.count > 0);

  const quorum = JSON.parse(
    String(await governanceTools.simulate_quorum.execute?.({ quorumPct: 3.25 }, execCtx)),
  );
  assert.equal(quorum.isDemoData, true);
});

test("list_snapshot_proposals restricts spaces to aavedao.eth and arbitrumfoundation.eth and preserves Snapshot semantics", async () => {
  const schemaCheck = governanceTools.list_snapshot_proposals.inputSchema;
  assert.equal("safeParse" in schemaCheck, true);
  if ("safeParse" in schemaCheck && typeof schemaCheck.safeParse === "function") {
    assert.equal(schemaCheck.safeParse({ space: "aavedao.eth" }).success, true);
    assert.equal(schemaCheck.safeParse({ space: "arbitrumfoundation.eth" }).success, true);
    assert.equal(schemaCheck.safeParse({ space: "uniswapgovernance.eth" }).success, false);
    assert.equal(schemaCheck.safeParse({ space: "evil.eth" }).success, false);
  }

  const execCtx = { toolCallId: "snap-list", messages: [], context: {} };
  const rejected = JSON.parse(
    String(
      await governanceTools.list_snapshot_proposals.execute?.(
        { space: "uniswapgovernance.eth" as "aavedao.eth" },
        execCtx,
      ),
    ),
  );
  assert.equal(rejected.status, 400);
  assert.match(rejected.error, /Only "aavedao\.eth" and "arbitrumfoundation\.eth" are allowed/);

  resetSnapshotCacheForTest();
  const originalFetch = globalThis.fetch;
  const capturedVariables: Array<Record<string, unknown>> = [];

  globalThis.fetch = (async (_url, init) => {
    const parsed = JSON.parse(String(init?.body ?? "{}")) as { variables?: Record<string, unknown> };
    if (parsed.variables) capturedVariables.push(parsed.variables);
    return new Response(
      JSON.stringify({
        data: {
          space: {
            id: "aavedao.eth",
            name: "Aave DAO",
            symbol: "AAVE",
            followersCount: 120000,
            proposalsCount: 450,
          },
          proposals: [
            {
              id: "0xabc123def456",
              title: "ARFC Treasury Yield Rebalance",
              body: "Detailed governance proposal body.",
              type: "single-choice",
              state: "closed",
              author: "0x1111111111111111111111111111111111111111",
              created: 1733000000,
              start: 1733003600,
              end: 1733262800,
              choices: ["YAE", "NAY", "Abstain"],
              scores: [520000, 12000, 5000],
              scores_total: 537000,
              scores_state: "final",
              votes: 210,
              quorum: 320000,
              quorumType: "default",
              link: "https://snapshot.box/#/s:aavedao.eth/proposal/0xabc123def456",
              discussion: "https://governance.aave.com/t/arfc/1",
              space: { id: "aavedao.eth", name: "Aave DAO", symbol: "AAVE" },
            },
          ],
        },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }) as typeof fetch;

  try {
    const res = JSON.parse(String(await governanceTools.list_snapshot_proposals.execute?.({}, execCtx)));
    assert.equal(capturedVariables.length, 1);
    assert.equal(capturedVariables[0].space, "aavedao.eth");
    assert.equal(res.isDemoData, false);
    assert.equal(res.source, "snapshot_graphql");
    assert.equal(res.count, 1);
    assert.equal(res.proposals[0].state, "closed");
    assert.equal(res.proposals[0].outcome.established, false);
    assert.equal("body" in res.proposals[0], false);
  } finally {
    globalThis.fetch = originalFetch;
    resetSnapshotCacheForTest();
  }
});

test("get_snapshot_proposal_details preserves integer, array, and weighted vote choices and non-inferred outcomes", async () => {
  resetSnapshotCacheForTest();
  const originalFetch = globalThis.fetch;
  const longBody = "A".repeat(4500);

  globalThis.fetch = (async () => {
    return new Response(
      JSON.stringify({
        data: {
          proposal: {
            id: "0x9999888877776666",
            title: "Arbitrum Security Council Multi-Choice Allocation",
            body: longBody,
            type: "weighted",
            state: "closed",
            author: "0x2222222222222222222222222222222222222222",
            created: 1733100000,
            start: 1733103600,
            end: 1733362800,
            choices: ["Option Alpha", "Option Beta", "Option Gamma"],
            scores: [1500000, 900000, 600000],
            scores_total: 3000000,
            scores_state: "final",
            votes: 842,
            quorum: 0,
            quorumType: "default",
            link: "https://snapshot.box/#/s:arbitrumfoundation.eth/proposal/0x9999888877776666",
            discussion: null,
            space: { id: "arbitrumfoundation.eth", name: "Arbitrum DAO", symbol: "ARB" },
          },
          votes: [
            {
              id: "v1",
              voter: "0xaaaa",
              choice: { "1": 3, "3": 1 },
              vp: 250000,
              reason: "Splitting allocation between Alpha and Gamma.",
              created: 1733150000,
            },
            {
              id: "v2",
              voter: "0xbbbb",
              choice: [2, 3],
              vp: 120000,
              reason: "Supporting Beta and Gamma.",
              created: 1733151000,
            },
            {
              id: "v3",
              voter: "0xcccc",
              choice: 1,
              vp: 95000,
              reason: "Single-choice support for Option Alpha.",
              created: 1733152000,
            },
          ],
        },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }) as typeof fetch;

  try {
    const execCtx = { toolCallId: "snap-detail", messages: [], context: {} };
    const result = JSON.parse(
      String(
        await governanceTools.get_snapshot_proposal_details.execute?.(
          { proposalId: "snapshot:0x9999888877776666" },
          execCtx,
        ),
      ),
    );
    assert.equal(result.isDemoData, false);
    assert.equal(result.source, "snapshot_graphql");
    assert.equal(result.bodyTruncated, true);
    assert.ok(result.proposal.body.length < longBody.length);
    assert.equal(result.proposal.outcome.established, false);
    assert.equal(result.topVotes[0].weightedAllocations.length, 2);
    assert.equal(result.topVotes[0].weightedAllocations[0].relativePct, 75);
    assert.equal(result.topVotes[1].choiceLabel, "Option Beta, Option Gamma");
    assert.equal(result.topVotes[2].choiceLabel, "Option Alpha");
  } finally {
    globalThis.fetch = originalFetch;
    resetSnapshotCacheForTest();
  }
});

test("get_snapshot_proposal_details rejects proposals outside aavedao.eth and arbitrumfoundation.eth", async () => {
  resetSnapshotCacheForTest();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({
        data: {
          proposal: {
            id: "0x" + "f".repeat(64),
            title: "Disallowed Space Proposal",
            type: "single-choice",
            state: "closed",
            choices: ["For", "Against"],
            scores: [100, 10],
            scores_total: 110,
            votes: 2,
            quorum: 0,
            space: { id: "uniswapgovernance.eth", name: "Uniswap", symbol: "UNI" },
          },
          votes: [],
        },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    )) as typeof fetch;

  try {
    const execCtx = { toolCallId: "snap-disallowed", messages: [], context: {} };
    const result = JSON.parse(
      String(
        await governanceTools.get_snapshot_proposal_details.execute?.(
          { proposalId: "0x" + "f".repeat(64) },
          execCtx,
        ),
      ),
    );
    assert.equal(result.status, 400);
    assert.match(result.error, /Only "aavedao\.eth" and "arbitrumfoundation\.eth" are allowed/);
  } finally {
    globalThis.fetch = originalFetch;
    resetSnapshotCacheForTest();
  }
});

test("buildAnalyzerInstructions separates LIVE SNAPSHOT mode from AetherDAO DEMO DATA", () => {
  const demoTreasury = buildAnalyzerInstructions("treasury");
  assert.match(demoTreasury, /\$142\.81M total/);
  assert.match(demoTreasury, /"DEMO DATA" tag/);
  assert.doesNotMatch(demoTreasury, /AI Proposal Analyzer \(LIVE SNAPSHOT\)/);

  const liveComprehensive = buildAnalyzerInstructions("comprehensive", { isLiveSnapshot: true });
  assert.match(liveComprehensive, /AI Proposal Analyzer \(LIVE SNAPSHOT\)/);
  assert.match(liveComprehensive, /never tag this as "DEMO DATA"/i);
  assert.match(liveComprehensive, /bodyExcerpt/);
  assert.match(liveComprehensive, /bodyTruncated/);
  assert.match(liveComprehensive, /never infer Passed\/Rejected/i);

  const liveRisk = buildAnalyzerInstructions("risk", { isLiveSnapshot: true });
  assert.match(liveRisk, /UNVERIFIED \/ MISSING EVIDENCE/i);
  assert.match(liveRisk, /never interpret missing or truncated evidence as low or zero risk/i);

  const liveTreasury = buildAnalyzerInstructions("treasury", { isLiveSnapshot: true });
  assert.match(liveTreasury, /does NOT provide DAO treasury balances/i);
  assert.doesNotMatch(liveTreasury, /142\.81M|98\.59M/);

  const liveVoting = buildAnalyzerInstructions("voting", { isLiveSnapshot: true });
  assert.match(liveVoting, /NEVER DAO delegates/i);
  assert.match(liveVoting, /weightedAllocations/);
});

test("Snapshot metadata, starters, tool descriptions, and Copilot instructions enforce voter-vs-delegate distinction and optional vote reasons", () => {
  for (const space of CURATED_SNAPSHOT_SPACES) {
    assert.doesNotMatch(space.description, /\bdelegate votes\b/i);
    assert.doesNotMatch(space.description, /\bdelegates\b/i);
  }

  assert.match(STARTERS[0]!.prompt, /not DAO delegates/i);
  assert.match(STARTERS[1]!.prompt, /not DAO delegates/i);
  assert.doesNotMatch(STARTERS[0]!.prompt, /top voter rationales/i);
  assert.doesNotMatch(STARTERS[1]!.prompt, /\bvoter rationales\b/i);
  assert.match(STARTERS[0]!.prompt, /optional vote reason only when non-empty/i);

  const rawSnapDesc = governanceTools.get_snapshot_proposal_details.description;
  assert.equal(typeof rawSnapDesc, "string");
  const snapDetailDesc = typeof rawSnapDesc === "string" ? rawSnapDesc : "";
  assert.match(snapDetailDesc, /not DAO delegates/i);
  assert.match(snapDetailDesc, /optional vote reason only when non-empty/i);
  assert.doesNotMatch(snapDetailDesc, /\band rationales\b/i);

  assert.match(
    GOVSCOPE_INSTRUCTIONS,
    /never label sampled\/recorded Snapshot voters as DAO delegates/i,
  );
  assert.match(GOVSCOPE_INSTRUCTIONS, /omit vote rationales unless a non-empty reason/i);
});

test("get_snapshot_proposal_details uses trimmed bodyTruncated and omits empty vote reasons", async () => {
  resetSnapshotCacheForTest();
  const originalFetch = globalThis.fetch;
  const paddedWithinLimit = `  \n${"B".repeat(3999)}\n  `; // 4005 raw chars, 3999 trimmed

  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({
        data: {
          proposal: {
            id: `0x${"c".repeat(64)}`,
            title: "Whitespace Padded Body Proposal",
            body: paddedWithinLimit,
            type: "single-choice",
            state: "active",
            author: "0x3333333333333333333333333333333333333333",
            created: 1733100000,
            start: 1733103600,
            end: 1733362800,
            choices: ["For", "Against"],
            scores: [100, 10],
            scores_total: 110,
            votes: 2,
            quorum: 50,
            quorumType: "default",
            space: { id: "aavedao.eth", name: "Aave DAO", symbol: "AAVE" },
          },
          votes: [
            { id: "v-empty", voter: "0xaaaa", choice: 1, vp: 80, reason: "   ", created: 1733150000 },
            {
              id: "v-nonempty",
              voter: "0xbbbb",
              choice: 1,
              vp: 20,
              reason: "  Supports risk buffer.  ",
              created: 1733151000,
            },
          ],
        },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    )) as typeof fetch;

  try {
    const execCtx = { toolCallId: "snap-trim-reason", messages: [], context: {} };
    const result = JSON.parse(
      String(
        await governanceTools.get_snapshot_proposal_details.execute?.(
          { proposalId: `snapshot:0x${"c".repeat(64)}` },
          execCtx,
        ),
      ),
    );
    assert.equal(result.bodyTruncated, false);
    assert.equal(result.proposal.body.length, 3999);
    assert.equal("reason" in result.topVotes[0], false);
    assert.equal(result.topVotes[1].reason, "Supports risk buffer.");
  } finally {
    globalThis.fetch = originalFetch;
    resetSnapshotCacheForTest();
  }
});

test("classifyCopilotThreadSource requires paired successful governance tool results", () => {
  // 1. Empty thread -> "empty", zero provenance badges
  assert.equal(classifyCopilotThreadSource([]), "empty");
  assert.equal(getCopilotThreadProvenanceBadgeMeta("empty"), null);

  // 2. Successful paired Snapshot tool result -> "live"
  assert.equal(
    classifyCopilotThreadSource([
      {
        id: "u1",
        role: "user",
        content: "Inspect Aave Snapshot votes (not delegates, not DEMO DATA)",
      },
      {
        id: "a1",
        role: "assistant",
        toolCalls: [
          {
            id: "snap-call-1",
            type: "function",
            function: { name: "list_snapshot_proposals", arguments: '{"space":"aavedao.eth"}' },
          },
        ],
      },
      {
        id: "t1",
        role: "tool",
        toolCallId: "snap-call-1",
        content: JSON.stringify({ isDemoData: false, source: "snapshot_graphql", proposals: [] }),
      },
    ]),
    "live",
  );
  assert.deepEqual(getCopilotThreadProvenanceBadgeMeta("live")?.labels, ["LIVE SNAPSHOT"]);

  // 3. Failed or pending Snapshot tool calls -> "unknown"
  assert.equal(
    classifyCopilotThreadSource([
      {
        id: "a1",
        role: "assistant",
        toolCalls: [
          {
            id: "snap-err-1",
            type: "function",
            function: { name: "list_snapshot_proposals", arguments: "{}" },
          },
        ],
      },
      {
        id: "t1",
        role: "tool",
        toolCallId: "snap-err-1",
        error: "HTTP 429 rate limit",
        content: JSON.stringify({ isDemoData: false, source: "snapshot_graphql", proposals: [] }),
      },
    ]),
    "unknown",
  );
  assert.equal(
    classifyCopilotThreadSource([
      {
        id: "a1",
        role: "assistant",
        toolCalls: [
          {
            id: "snap-app-err",
            type: "function",
            function: { name: "get_snapshot_proposal_details", arguments: "{}" },
          },
        ],
      },
      {
        id: "t1",
        role: "tool",
        toolCallId: "snap-app-err",
        content: JSON.stringify({
          isDemoData: false,
          source: "snapshot_graphql",
          error: "Unsupported Snapshot space",
          status: 400,
        }),
      },
    ]),
    "unknown",
  );
  assert.equal(
    classifyCopilotThreadSource([
      {
        id: "a1",
        role: "assistant",
        toolCalls: [
          {
            id: "snap-pending",
            type: "function",
            function: { name: "list_snapshot_proposals", arguments: "{}" },
          },
        ],
      },
    ]),
    "unknown",
  );

  // 4. Successful paired AetherDAO demo tool result -> "demo"
  assert.equal(
    classifyCopilotThreadSource([
      {
        id: "a1",
        role: "assistant",
        toolCalls: [
          {
            id: "demo-call-1",
            type: "function",
            function: { name: "get_treasury_overview", arguments: "{}" },
          },
        ],
      },
      {
        id: "t1",
        role: "tool",
        toolCallId: "demo-call-1",
        content: JSON.stringify({ isDemoData: true, assets: [{ symbol: "USDC" }] }),
      },
    ]),
    "demo",
  );
  assert.deepEqual(getCopilotThreadProvenanceBadgeMeta("demo")?.labels, ["DEMO DATA"]);

  // 5. Both successful paired live & demo tool results -> "mixed"
  assert.equal(
    classifyCopilotThreadSource([
      {
        id: "a1",
        role: "assistant",
        toolCalls: [
          {
            id: "snap-1",
            type: "function",
            function: { name: "list_snapshot_proposals", arguments: "{}" },
          },
          {
            id: "demo-1",
            type: "function",
            function: { name: "simulate_quorum", arguments: '{"quorumPct":3.25}' },
          },
        ],
      },
      {
        id: "t1",
        role: "tool",
        toolCallId: "snap-1",
        content: JSON.stringify({ isDemoData: false, source: "snapshot_graphql", proposals: [] }),
      },
      {
        id: "t2",
        role: "tool",
        toolCallId: "demo-1",
        content: JSON.stringify({ isDemoData: true, proposals: [] }),
      },
    ]),
    "mixed",
  );
  assert.deepEqual(getCopilotThreadProvenanceBadgeMeta("mixed")?.labels, [
    "LIVE SNAPSHOT",
    "DEMO DATA",
  ]);

  // 6. User text mentioning LIVE SNAPSHOT / AETH / DEMO DATA / delegates without tool results -> "unknown"
  assert.equal(
    classifyCopilotThreadSource([
      {
        id: "u1",
        role: "user",
        content:
          "Compare LIVE SNAPSHOT aavedao.eth voters (not delegates) against AETH DEMO DATA GIP-105.",
      },
    ]),
    "unknown",
  );
  assert.equal(getCopilotThreadProvenanceBadgeMeta("unknown"), null);

  // 7-11. Missing toolCallId, unmatched toolCallId, and web_search spoofing -> "unknown"
  assert.equal(
    classifyCopilotThreadSource([
      {
        id: "a1",
        role: "assistant",
        toolCalls: [
          {
            id: "snap-1",
            type: "function",
            function: { name: "list_snapshot_proposals", arguments: "{}" },
          },
          {
            id: "demo-1",
            type: "function",
            function: { name: "get_treasury_overview", arguments: "{}" },
          },
          {
            id: "ws-demo",
            type: "function",
            function: { name: "web_search", arguments: '{"query":"demo"}' },
          },
          {
            id: "ws-snap",
            type: "function",
            function: { name: "web_search", arguments: '{"query":"snapshot"}' },
          },
        ],
      },
      {
        id: "t-missing-live",
        role: "tool",
        toolCallId: "",
        content: JSON.stringify({ isDemoData: false, source: "snapshot_graphql", proposals: [] }),
      },
      {
        id: "t-missing-demo",
        role: "tool",
        content: JSON.stringify({ isDemoData: true, assets: [{ symbol: "USDC" }] }),
      },
      {
        id: "t-unmatched",
        role: "tool",
        toolCallId: "different-call-id",
        content: JSON.stringify({ isDemoData: false, source: "snapshot_graphql", proposals: [] }),
      },
      {
        id: "t-ws-demo",
        role: "tool",
        toolCallId: "ws-demo",
        content: JSON.stringify({ isDemoData: true, assets: [{ symbol: "USDC" }] }),
      },
      {
        id: "t-ws-snap",
        role: "tool",
        toolCallId: "ws-snap",
        content: JSON.stringify({
          isDemoData: false,
          source: "snapshot_graphql",
          proposals: [{ id: "0x1234" }],
        }),
      },
    ]),
    "unknown",
  );

  // 12-15. Malformed JSON, ok:false payloads, non-2xx numeric statuses, and object errors -> "unknown"
  assert.equal(
    classifyCopilotThreadSource([
      {
        id: "a1",
        role: "assistant",
        toolCalls: [
          { id: "c-mal", type: "function", function: { name: "list_snapshot_proposals", arguments: "{}" } },
          { id: "c-ok-snap", type: "function", function: { name: "list_snapshot_proposals", arguments: "{}" } },
          { id: "c-ok-demo", type: "function", function: { name: "list_proposals", arguments: "{}" } },
          { id: "c-302", type: "function", function: { name: "list_snapshot_proposals", arguments: "{}" } },
          { id: "c-obj-raw", type: "function", function: { name: "list_snapshot_proposals", arguments: "{}" } },
          { id: "c-obj-parsed", type: "function", function: { name: "get_snapshot_proposal_details", arguments: "{}" } },
        ],
      },
      { id: "t-mal", role: "tool", toolCallId: "c-mal", content: "{not-valid-json" },
      {
        id: "t-ok-snap",
        role: "tool",
        toolCallId: "c-ok-snap",
        content: JSON.stringify({
          ok: false,
          isDemoData: false,
          source: "snapshot_graphql",
          proposals: [],
        }),
      },
      {
        id: "t-ok-demo",
        role: "tool",
        toolCallId: "c-ok-demo",
        content: JSON.stringify({ ok: false, isDemoData: true, proposals: [] }),
      },
      {
        id: "t-302",
        role: "tool",
        toolCallId: "c-302",
        content: JSON.stringify({
          isDemoData: false,
          source: "snapshot_graphql",
          status: 302,
          proposals: [],
        }),
      },
      {
        id: "t-obj-raw",
        role: "tool",
        toolCallId: "c-obj-raw",
        error: { code: "UPSTREAM_ERROR", message: "Snapshot Hub failure" },
        content: JSON.stringify({ isDemoData: false, source: "snapshot_graphql", proposals: [] }),
      },
      {
        id: "t-obj-parsed",
        role: "tool",
        toolCallId: "c-obj-parsed",
        content: JSON.stringify({
          isDemoData: false,
          source: "snapshot_graphql",
          error: { code: 502, detail: "Bad Gateway" },
          proposal: { id: "0x1234" },
        }),
      },
    ]),
    "unknown",
  );
});
