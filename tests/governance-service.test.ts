import assert from "node:assert/strict";
import test from "node:test";
import {
  buildProposalAnalysisDossier,
  getTreasuryOverview,
  queryProposals,
  simulateQuorumChange,
} from "@/lib/governance-service";
import { buildAnalyzerInstructions, GOVSCOPE_INSTRUCTIONS } from "@/lib/prompts";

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
  const analyzerPrompt = buildAnalyzerInstructions("risk");
  assert.match(analyzerPrompt, /AI Proposal Analyzer/);
  assert.match(analyzerPrompt, /Risk Assessment/);
});
