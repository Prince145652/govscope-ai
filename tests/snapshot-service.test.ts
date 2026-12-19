import assert from "node:assert/strict";
import test from "node:test";
import { POST as postAnalyzeRoute } from "@/app/api/analyze/route";
import { GET as getSnapshotRoute } from "@/app/api/snapshot/route";
import {
  buildSnapshotAnalysisDossier,
  computeSnapshotOutcome,
  fetchSnapshotProposalDetail,
  fetchSnapshotProposals,
  formatSnapshotVoteChoice,
  formatSnapshotVotingPower,
  getSafeGovernanceOpenUrl,
  isAllowedSnapshotSpaceId,
  normalizeSnapshotProposal,
  normalizeSnapshotProposalId,
  normalizeSnapshotSpaceId,
  parseWeightedVoteAllocations,
  resetSnapshotCacheForTest,
  SnapshotServiceError,
} from "@/lib/snapshot-service";

test("normalizeSnapshotSpaceId validates real ENS space IDs and rejects malformed inputs", () => {
  assert.equal(normalizeSnapshotSpaceId(" AaveDAO.eth "), "aavedao.eth");
  assert.equal(normalizeSnapshotSpaceId("arbitrumfoundation.eth"), "arbitrumfoundation.eth");
  assert.equal(normalizeSnapshotSpaceId("vote.ens.eth"), "vote.ens.eth");
  assert.equal(normalizeSnapshotSpaceId("gov.aave-v3.eth"), "gov.aave-v3.eth");
  assert.equal(normalizeSnapshotSpaceId("a.eth"), "a.eth");

  assert.equal(normalizeSnapshotSpaceId(""), null);
  assert.equal(normalizeSnapshotSpaceId("   "), null);
  assert.equal(normalizeSnapshotSpaceId("singlelabel"), null);
  assert.equal(normalizeSnapshotSpaceId("-leading.eth"), null);
  assert.equal(normalizeSnapshotSpaceId("trailing-.eth"), null);
  assert.equal(normalizeSnapshotSpaceId("bad..dots.eth"), null);
  assert.equal(normalizeSnapshotSpaceId(".leadingdot.eth"), null);
  assert.equal(normalizeSnapshotSpaceId("trailingdot.eth."), null);
  assert.equal(normalizeSnapshotSpaceId("bad_underscore.eth"), null);
  assert.equal(normalizeSnapshotSpaceId("bad space.eth"), null);
  assert.equal(normalizeSnapshotSpaceId('aave.eth" }'), null);
  assert.equal(normalizeSnapshotSpaceId(`${"a".repeat(97)}.eth`), null);

  const hexId = "0x" + "a".repeat(64);
  assert.equal(normalizeSnapshotProposalId(hexId), hexId);
  assert.equal(normalizeSnapshotProposalId(`snapshot:${hexId}`), hexId);
  assert.equal(normalizeSnapshotProposalId("bad id with spaces"), null);

  assert.equal(isAllowedSnapshotSpaceId("aavedao.eth"), true);
  assert.equal(isAllowedSnapshotSpaceId(" AaveDAO.eth "), true);
  assert.equal(isAllowedSnapshotSpaceId("arbitrumfoundation.eth"), true);
  assert.equal(isAllowedSnapshotSpaceId("vote.ens.eth"), false);
  assert.equal(isAllowedSnapshotSpaceId("uniswapgovernance.eth"), false);
  assert.equal(isAllowedSnapshotSpaceId(""), false);
});

test("formatSnapshotVoteChoice preserves integer, array, and weighted choices with explicit relative labels", () => {
  const choices = ["Option Alpha", "Option Beta", "Option Gamma"];
  assert.equal(formatSnapshotVoteChoice(1, choices), "Option Alpha");
  assert.equal(formatSnapshotVoteChoice("2", choices), "Option Beta");
  assert.equal(formatSnapshotVoteChoice([1, 3], choices), "Option Alpha, Option Gamma");
  assert.equal(
    formatSnapshotVoteChoice({ "2": 3, "1": 1 }, choices),
    "Option Beta (wt 3, 75% rel. alloc.), Option Alpha (wt 1, 25% rel. alloc.)",
  );
  assert.equal(formatSnapshotVoteChoice(4, ["For", "Against"]), "Choice #4");
});

test("parseWeightedVoteAllocations accepts finite numbers/numeric strings and rejects booleans, null, and empty strings", () => {
  const choices = ["Alpha", "Beta", "Gamma", "Delta", "Epsilon", "Zeta"];
  const parsed = parseWeightedVoteAllocations(
    {
      "1": true,
      "2": null,
      "3": "",
      "4": "   ",
      "5": "25",
      "6": 75,
    },
    choices,
  );
  assert.deepEqual(parsed, [
    { choiceIndex: 6, label: "Zeta", rawWeight: 75, relativePct: 75 },
    { choiceIndex: 5, label: "Epsilon", rawWeight: 25, relativePct: 25 },
  ]);

  assert.deepEqual(
    parseWeightedVoteAllocations(
      { "1": false, "2": null, "3": "", "4": "NaN", "5": Number.POSITIVE_INFINITY, "6": {} },
      choices,
    ),
    [],
  );
});

test("normalizeSnapshotProposal preserves unknown states and handles out-of-range timestamps safely", () => {
  const missingState = normalizeSnapshotProposal({
    id: "0x" + "2".repeat(64),
    title: "Malformed State Proposal",
    choices: ["Yes", "No"],
    scores: [10, 5],
    scores_total: 15,
    state: null,
    created: 1e20,
    start: -50,
    end: Number.NaN,
    space: { id: "aavedao.eth", name: "Aave DAO", symbol: "AAVE" },
  });
  assert.equal(missingState.state, "unknown");
  assert.equal(missingState.createdAtIso, "Unknown");
  assert.equal(missingState.startAtIso, "Unknown");
  assert.equal(missingState.endAtIso, "Unknown");
  assert.equal(missingState.outcome.established, false);
  assert.equal(missingState.outcome.label, "Status Unverified (Unknown State)");

  const unrecognizedState = normalizeSnapshotProposal({
    id: "0x" + "3".repeat(64),
    title: "Unexpected State",
    choices: ["Yes", "No"],
    state: "archived",
    space: { id: "aavedao.eth", name: "Aave DAO", symbol: "AAVE" },
  });
  assert.equal(unrecognizedState.state, "unknown");
  assert.equal(unrecognizedState.outcome.established, false);
});

test("computeSnapshotOutcome verifies quorumType semantics and never marks closed proposals as passed/rejected", () => {
  const closedDefaultMet = computeSnapshotOutcome(
    "closed",
    [
      { index: 1, label: "For", score: 12_000_000, pct: 90 },
      { index: 2, label: "Against", score: 1_333_333, pct: 10 },
    ],
    13_333_333,
    10_000_000,
    "default",
  );
  assert.equal(closedDefaultMet.quorumConfigured, true);
  assert.equal(closedDefaultMet.quorumVerified, true);
  assert.equal(closedDefaultMet.quorumMet, true);
  assert.equal(closedDefaultMet.established, false);
  assert.doesNotMatch(closedDefaultMet.label, /Passed|Rejected/i);
  assert.match(closedDefaultMet.label, /Default Quorum Met · Outcome Unverified/);

  const closedRejectionQuorum = computeSnapshotOutcome(
    "closed",
    [
      { index: 1, label: "For", score: 600, pct: 60 },
      { index: 2, label: "Against", score: 400, pct: 40 },
    ],
    1000,
    800,
    "rejection",
  );
  assert.equal(closedRejectionQuorum.quorumConfigured, true);
  assert.equal(closedRejectionQuorum.quorumVerified, false);
  assert.equal(closedRejectionQuorum.quorumMet, null);
  assert.equal(closedRejectionQuorum.quorumPct, null);
  assert.equal(closedRejectionQuorum.established, false);
  assert.match(closedRejectionQuorum.label, /Quorum Type "rejection" Unverified/);

  const closedQuorumMissed = computeSnapshotOutcome(
    "closed",
    [{ index: 1, label: "Yes", score: 100, pct: 100 }],
    100,
    500,
    "default",
  );
  assert.equal(closedQuorumMissed.quorumVerified, true);
  assert.equal(closedQuorumMissed.quorumMet, false);
  assert.equal(closedQuorumMissed.established, false);
  assert.match(closedQuorumMissed.label, /Default Quorum Not Met/);

  const closedNoQuorum = computeSnapshotOutcome(
    "closed",
    [{ index: 1, label: "Fund Grant", score: 0, pct: 0 }],
    0,
    0,
    "default",
  );
  assert.equal(closedNoQuorum.quorumConfigured, false);
  assert.equal(closedNoQuorum.quorumVerified, false);
  assert.equal(closedNoQuorum.established, false);
  assert.equal(closedNoQuorum.label, "Closed · No Recorded Tally");
});

test("formatSnapshotVotingPower formats decimals, K, and M cleanly", () => {
  assert.equal(formatSnapshotVotingPower(407551.619, "AAVE"), "407.55K AAVE");
  assert.equal(formatSnapshotVotingPower(2_450_000, "ARB"), "2.45M ARB");
  assert.equal(formatSnapshotVotingPower(0, "ARB"), "0 ARB");
});

test("fetchSnapshotProposals omits state filter for state='all', returns mixed states, and caches", async (t) => {
  resetSnapshotCacheForTest();
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
    resetSnapshotCacheForTest();
  });

  let callCount = 0;
  const capturedWheres: Array<Record<string, unknown>> = [];
  globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    callCount++;
    const body = JSON.parse(String(init?.body ?? "{}")) as {
      variables?: { where?: Record<string, unknown> };
    };
    if (body.variables?.where) {
      capturedWheres.push(body.variables.where);
    }
    return new Response(
      JSON.stringify({
        data: {
          space: {
            id: "aavedao.eth",
            name: "Aave DAO",
            symbol: "AAVE",
            followersCount: 157000,
            proposalsCount: 1004,
          },
          proposals: [
            {
              id: "0x" + "a".repeat(64),
              title: "Pending Proposal",
              choices: ["For", "Against", "Abstain"],
              scores: [],
              scores_total: 0,
              votes: 0,
              quorum: 0,
              quorumType: "default",
              type: "basic",
              state: "pending",
              space: { id: "aavedao.eth", name: "Aave DAO", symbol: "AAVE" },
            },
            {
              id: "0x" + "b".repeat(64),
              title: "Active Proposal",
              choices: ["Alpha", "Beta"],
              scores: [50, 20],
              scores_total: 70,
              votes: 10,
              quorum: 0,
              quorumType: "default",
              type: "single-choice",
              state: "active",
              space: { id: "aavedao.eth", name: "Aave DAO", symbol: "AAVE" },
            },
            {
              id: "0x" + "c".repeat(64),
              title: "Closed Proposal",
              choices: ["Yes", "No"],
              scores: [90, 10],
              scores_total: 100,
              votes: 15,
              quorum: 0,
              type: "single-choice",
              state: "closed",
              space: { id: "aavedao.eth", name: "Aave DAO", symbol: "AAVE" },
            },
            {
              id: "0x" + "d".repeat(64),
              title: "Extra Item For hasMore",
              choices: ["Yes", "No"],
              scores: [],
              scores_total: 0,
              votes: 0,
              quorum: 0,
              type: "single-choice",
              state: "closed",
              space: { id: "aavedao.eth", name: "Aave DAO", symbol: "AAVE" },
            },
          ],
        },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }) as typeof fetch;

  const page1 = await fetchSnapshotProposals({
    space: "aavedao.eth",
    state: "all",
    first: 3,
    skip: 0,
  });
  const capturedWhere = capturedWheres[0];
  assert.ok(capturedWhere);
  assert.equal(capturedWhere.space, "aavedao.eth");
  assert.equal("state" in capturedWhere, false);
  assert.deepEqual(
    page1.proposals.map((p) => p.state),
    ["pending", "active", "closed"],
  );
  assert.equal(page1.hasMore, true);
  assert.equal(page1.isDemoData, false);
  assert.equal(callCount, 1);

  const page1Cached = await fetchSnapshotProposals({
    space: "aavedao.eth",
    state: "all",
    first: 3,
    skip: 0,
  });
  assert.equal(page1Cached.proposals.length, 3);
  assert.equal(callCount, 1);
});

test("rejected upstream requests clean up in-flight cache without unhandled rejections", async (t) => {
  resetSnapshotCacheForTest();
  const originalFetch = globalThis.fetch;
  let unhandledCount = 0;
  const onUnhandled = () => {
    unhandledCount++;
  };
  process.on("unhandledRejection", onUnhandled);
  t.after(() => {
    process.off("unhandledRejection", onUnhandled);
    globalThis.fetch = originalFetch;
    resetSnapshotCacheForTest();
  });

  globalThis.fetch = (async () => new Response("Rate limited", { status: 429 })) as typeof fetch;
  await assert.rejects(
    () => fetchSnapshotProposals({ space: "aavedao.eth", first: 2, skip: 2 }),
    (err: unknown) => err instanceof SnapshotServiceError && err.status === 429,
  );

  // Give event loop a turn to verify no unhandledRejection fires and retry is allowed
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(unhandledCount, 0);

  let retried = false;
  globalThis.fetch = (async () => {
    retried = true;
    return new Response(
      JSON.stringify({
        data: {
          space: { id: "aavedao.eth", name: "Aave DAO", symbol: "AAVE" },
          proposals: [],
        },
      }),
      { status: 200 },
    );
  }) as typeof fetch;

  const retryPage = await fetchSnapshotProposals({ space: "aavedao.eth", first: 2, skip: 2 });
  assert.equal(retried, true);
  assert.equal(retryPage.proposals.length, 0);
});

test("concurrent in-flight request cancellation by one caller does not abort shared upstream fetch for other callers", async (t) => {
  resetSnapshotCacheForTest();
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
    resetSnapshotCacheForTest();
  });

  let upstreamSignalAborted = false;
  let fetchCalls = 0;
  globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    fetchCalls++;
    await new Promise((resolve) => setTimeout(resolve, 40));
    if (init?.signal?.aborted) {
      upstreamSignalAborted = true;
      throw new DOMException("Aborted", "AbortError");
    }
    return new Response(
      JSON.stringify({
        data: {
          space: { id: "arbitrumfoundation.eth", name: "Arbitrum DAO", symbol: "ARB" },
          proposals: [],
        },
      }),
      { status: 200 },
    );
  }) as typeof fetch;

  const callerAController = new AbortController();
  const callerBController = new AbortController();

  const promiseA = fetchSnapshotProposals({
    space: "arbitrumfoundation.eth",
    signal: callerAController.signal,
  });
  const promiseB = fetchSnapshotProposals({
    space: "arbitrumfoundation.eth",
    signal: callerBController.signal,
  });

  callerAController.abort();

  await assert.rejects(
    () => promiseA,
    (err: unknown) => err instanceof SnapshotServiceError && err.status === 499,
  );
  const resB = await promiseB;
  assert.equal(fetchCalls, 1);
  assert.equal(upstreamSignalAborted, false);
  assert.equal(resB.space.id, "arbitrumfoundation.eth");
});

test("fetchSnapshotProposalDetail preserves original raw weights alongside relative allocation", async (t) => {
  resetSnapshotCacheForTest();
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
    resetSnapshotCacheForTest();
  });

  const propId = "0x" + "e".repeat(64);
  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({
        data: {
          proposal: {
            id: propId,
            title: "Arbitrum Allocation Choice",
            choices: ["Track A", "Track B", "Abstain"],
            scores: [300, 100, 0],
            scores_total: 400,
            votes: 2,
            quorum: 1000,
            quorumType: "default",
            type: "weighted",
            state: "active",
            space: { id: "arbitrumfoundation.eth", name: "Arbitrum DAO", symbol: "ARB" },
          },
          votes: [
            {
              id: "v1",
              voter: "0x1234",
              choice: { "1": 75, "2": 25 },
              vp: 400,
              reason: "Split allocation lowers execution risk.",
              created: 1700000000,
            },
          ],
        },
      }),
      { status: 200 },
    )) as typeof fetch;

  const detail = await fetchSnapshotProposalDetail({ proposalId: propId });
  assert.ok(detail);
  assert.equal(detail.proposal.spaceId, "arbitrumfoundation.eth");
  assert.equal(
    detail.topVotes[0]?.choiceLabel,
    "Track A (wt 75, 75% rel. alloc.), Track B (wt 25, 25% rel. alloc.)",
  );
  assert.deepEqual(detail.topVotes[0]?.weightedAllocations, [
    { choiceIndex: 1, label: "Track A", rawWeight: 75, relativePct: 75 },
    { choiceIndex: 2, label: "Track B", rawWeight: 25, relativePct: 25 },
  ]);
  assert.equal(detail.topVotes[0]?.vpFormatted, "400.0 ARB");
});

test("GET /api/snapshot enforces aavedao.eth and arbitrumfoundation.eth allowlist", async (t) => {
  resetSnapshotCacheForTest();
  const originalFetch = globalThis.fetch;
  let upstreamCalled = false;
  t.after(() => {
    globalThis.fetch = originalFetch;
    resetSnapshotCacheForTest();
  });

  globalThis.fetch = (async () => {
    upstreamCalled = true;
    return new Response(
      JSON.stringify({
        data: {
          proposal: {
            id: "0x" + "f".repeat(64),
            title: "Disallowed Space Proposal",
            choices: ["Yes", "No"],
            scores: [10, 5],
            scores_total: 15,
            votes: 1,
            quorum: 0,
            type: "single-choice",
            state: "closed",
            space: { id: "uniswapgovernance.eth", name: "Uniswap", symbol: "UNI" },
          },
          votes: [],
        },
      }),
      { status: 200 },
    );
  }) as typeof fetch;

  const badSpaceRes = await getSnapshotRoute(
    new Request("http://localhost/api/snapshot?action=proposals&space=uniswapgovernance.eth"),
  );
  assert.equal(badSpaceRes.status, 400);
  assert.equal(upstreamCalled, false);

  const badPropRes = await getSnapshotRoute(
    new Request(`http://localhost/api/snapshot?action=proposal&id=0x${"f".repeat(64)}`),
  );
  assert.equal(badPropRes.status, 400);
  assert.equal(upstreamCalled, true);
});

test("Snapshot pagination bounds, missing/invalid proposal handling, and dossier excerpt truncation", async (t) => {
  resetSnapshotCacheForTest();
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
    resetSnapshotCacheForTest();
  });

  // Out-of-bounds pagination skip/first must fail validation at /api/snapshot
  const badSkipRes = await getSnapshotRoute(
    new Request("http://localhost/api/snapshot?action=proposals&space=arbitrumfoundation.eth&skip=201"),
  );
  assert.equal(badSkipRes.status, 400);

  const badFirstRes = await getSnapshotRoute(
    new Request("http://localhost/api/snapshot?action=proposals&space=arbitrumfoundation.eth&first=30"),
  );
  assert.equal(badFirstRes.status, 400);

  const capturedQueries: Array<Record<string, unknown>> = [];
  globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? "{}")) as { variables?: Record<string, unknown> };
    if (body.variables) capturedQueries.push(body.variables);

    if (body.variables && "id" in body.variables) {
      if (body.variables.id === `0x${"0".repeat(64)}`) {
        return new Response(JSON.stringify({ data: { proposal: null, votes: [] } }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          data: {
            proposal: {
              id: body.variables.id,
              title: "Aave Risk Parameter Update",
              body: "B".repeat(4200),
              choices: ["YAE", "NAY", "Abstain"],
              scores: [400000, 50000, 10000],
              scores_total: 460000,
              votes: 42,
              quorum: 320000,
              quorumType: "default",
              type: "single-choice",
              state: "closed",
              space: { id: "aavedao.eth", name: "Aave DAO", symbol: "AAVE" },
            },
            votes: [
              { id: "v1", voter: "0x1111", choice: 1, vp: 250000, created: 1733200000 },
            ],
          },
        }),
        { status: 200 },
      );
    }

    return new Response(
      JSON.stringify({
        data: {
          space: { id: "arbitrumfoundation.eth", name: "Arbitrum DAO", symbol: "ARB" },
          proposals: [
            {
              id: `0x${"7".repeat(64)}`,
              title: "Arbitrum Treasury Allocation",
              choices: ["Approve", "Reject"],
              scores: [100, 20],
              scores_total: 120,
              votes: 3,
              quorum: 50,
              quorumType: "default",
              type: "single-choice",
              state: "closed",
              space: { id: "arbitrumfoundation.eth", name: "Arbitrum DAO", symbol: "ARB" },
            },
          ],
        },
      }),
      { status: 200 },
    );
  }) as typeof fetch;

  // Bounded service pagination clamps first<=25, skip<=200 and sends explicit non-'all' state filter
  const clampedPage = await fetchSnapshotProposals({
    space: "arbitrumfoundation.eth",
    state: "closed",
    first: 100,
    skip: 500,
  });
  assert.equal(clampedPage.first, 25);
  assert.equal(clampedPage.skip, 200);
  assert.equal(clampedPage.hasMore, false);
  assert.equal(capturedQueries[0]?.first, 26);
  assert.equal(capturedQueries[0]?.skip, 200);
  assert.deepEqual(capturedQueries[0]?.where, {
    space: "arbitrumfoundation.eth",
    state: "closed",
  });

  // Invalid proposal ID rejects with SnapshotServiceError(400), missing returns null/404
  await assert.rejects(
    () => fetchSnapshotProposalDetail({ proposalId: "invalid proposal id!" }),
    (err: unknown) => err instanceof SnapshotServiceError && err.status === 400,
  );

  const missingDetailRes = await getSnapshotRoute(
    new Request(`http://localhost/api/snapshot?action=proposal&id=0x${"0".repeat(64)}`),
  );
  assert.equal(missingDetailRes.status, 404);

  const invalidDetailRes = await getSnapshotRoute(
    new Request("http://localhost/api/snapshot?action=proposal&id=bad%20id!"),
  );
  assert.equal(invalidDetailRes.status, 400);

  // Analysis dossier accepts snapshot:<64-hex> target, creates 4000-char excerpt, never infers Passed/Rejected
  const dossier = await buildSnapshotAnalysisDossier(`snapshot:${"8".repeat(64)}`);
  assert.ok(dossier);
  assert.equal(dossier.isDemoData, false);
  assert.equal(dossier.proposal.state, "closed");
  assert.equal(dossier.proposal.outcome.established, false);
  assert.doesNotMatch(dossier.proposal.outcome.label, /Passed|Rejected/i);
  assert.equal(dossier.bodyExcerpt.length, 4001);
  assert.equal(dossier.topVotes[0]?.choiceLabel, "YAE");
});

test("POST /api/analyze rejects invalid, missing, or disallowed Snapshot proposals and unknown AetherDAO IDs without calling AI provider", async (t) => {
  resetSnapshotCacheForTest();
  const originalFetch = globalThis.fetch;
  const fetchUrls: string[] = [];

  t.after(() => {
    globalThis.fetch = originalFetch;
    resetSnapshotCacheForTest();
  });

  // 1. Invalid Snapshot target fails fast with 400 and zero network calls
  globalThis.fetch = (async (url: string | URL | Request) => {
    fetchUrls.push(String(url));
    return new Response("unexpected", { status: 500 });
  }) as typeof fetch;

  const invalidRes = await postAnalyzeRoute(
    new Request("http://localhost/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ proposalId: "snapshot:not-a-64-hex-id", focus: "comprehensive" }),
    }),
  );
  assert.equal(invalidRes.status, 400);
  assert.equal(fetchUrls.length, 0);

  // 2. Missing Snapshot proposal returns 404 without calling AI model endpoints
  const missingId = `0x${"1".repeat(64)}`;
  globalThis.fetch = (async (url: string | URL | Request) => {
    fetchUrls.push(String(url));
    return new Response(JSON.stringify({ data: { proposal: null, votes: [] } }), { status: 200 });
  }) as typeof fetch;

  const missingRes = await postAnalyzeRoute(
    new Request("http://localhost/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ proposalId: `snapshot:${missingId}`, focus: "risk" }),
    }),
  );
  assert.equal(missingRes.status, 404);
  assert.deepEqual(fetchUrls, ["https://hub.snapshot.org/graphql"]);

  // 3. Disallowed Snapshot space fails with 400 before AI provider or THESYS_API_KEY check runs
  fetchUrls.length = 0;
  const disallowedId = `0x${"2".repeat(64)}`;
  globalThis.fetch = (async (url: string | URL | Request) => {
    fetchUrls.push(String(url));
    return new Response(
      JSON.stringify({
        data: {
          proposal: {
            id: disallowedId,
            title: "Disallowed Space",
            choices: ["For", "Against"],
            scores: [10, 5],
            scores_total: 15,
            votes: 1,
            quorum: 0,
            type: "single-choice",
            state: "closed",
            space: { id: "ens.eth", name: "ENS", symbol: "ENS" },
          },
          votes: [],
        },
      }),
      { status: 200 },
    );
  }) as typeof fetch;

  const disallowedRes = await postAnalyzeRoute(
    new Request("http://localhost/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ proposalId: `snapshot:${disallowedId}`, focus: "voting" }),
    }),
  );
  assert.equal(disallowedRes.status, 400);
  assert.deepEqual(fetchUrls, ["https://hub.snapshot.org/graphql"]);

  // 4. Unknown AetherDAO demo proposal ID returns 404 with zero network calls
  fetchUrls.length = 0;
  const missingDemoRes = await postAnalyzeRoute(
    new Request("http://localhost/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ proposalId: "gip-999", focus: "comprehensive" }),
    }),
  );
  assert.equal(missingDemoRes.status, 404);
  assert.equal(fetchUrls.length, 0);
});

test("getSafeGovernanceOpenUrl restricts open_url destinations to safe HTTPS governance routes", () => {
  const proposalHex = `0x${"a".repeat(64)}`;
  const validSnapshotOrg = `https://snapshot.org/#/proposal/${proposalHex}`;
  const validSnapshotBox = `https://snapshot.box/#/s:arbitrumfoundation.eth/proposal/${proposalHex}`;
  const validAaveForum = "https://governance.aave.com/t/example-proposal/123";
  const validArbitrumForum = "https://forum.arbitrum.foundation/t/example-proposal/456";

  assert.equal(getSafeGovernanceOpenUrl(validSnapshotOrg), validSnapshotOrg);
  assert.equal(getSafeGovernanceOpenUrl(validSnapshotBox), validSnapshotBox);
  assert.equal(getSafeGovernanceOpenUrl(validAaveForum), validAaveForum);
  assert.equal(getSafeGovernanceOpenUrl(validArbitrumForum), validArbitrumForum);

  // Explicit non-default port check
  assert.equal(getSafeGovernanceOpenUrl(`https://snapshot.org:8443/#/proposal/${proposalHex}`), null);

  // Reject HTTP, embedded credentials, javascript:, untrusted domains, and malformed Snapshot paths
  assert.equal(getSafeGovernanceOpenUrl(`http://snapshot.org/#/proposal/${proposalHex}`), null);
  assert.equal(
    getSafeGovernanceOpenUrl(`https://user:pass@snapshot.org/#/proposal/${proposalHex}`),
    null,
  );
  assert.equal(getSafeGovernanceOpenUrl("javascript:alert(1)"), null);
  assert.equal(getSafeGovernanceOpenUrl("https://evil.example/drain"), null);
  assert.equal(
    getSafeGovernanceOpenUrl(`https://snapshot.org.evil.example/#/proposal/${proposalHex}`),
    null,
  );
  assert.equal(getSafeGovernanceOpenUrl("https://snapshot.org/unexpected/path"), null);
  assert.equal(getSafeGovernanceOpenUrl("https://snapshot.org/#no-slash"), null);
  assert.equal(getSafeGovernanceOpenUrl("not a url"), null);
});

test("buildSnapshotAnalysisDossier calculates authoritative bodyTruncated from trimmed body length", async (t) => {
  resetSnapshotCacheForTest();
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
    resetSnapshotCacheForTest();
  });

  const idBelowLimit = `0x${"b".repeat(64)}`;
  const idExactLimit = `0x${"d".repeat(64)}`;
  const idAboveLimit = `0x${"c".repeat(64)}`;
  globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? "{}")) as { variables?: { id?: string } };
    const id = body.variables?.id ?? idBelowLimit;
    const rawBody =
      id === idAboveLimit
        ? `  ${"X".repeat(4001)}  `
        : id === idExactLimit
          ? `  ${"Y".repeat(4000)}  ` // 4004 raw chars, 4000 trimmed (exact boundary)
          : `  \n${"X".repeat(3999)}\n  `; // 4005 raw chars, 3999 trimmed

    return new Response(
      JSON.stringify({
        data: {
          proposal: {
            id,
            title: "Body Truncation Boundary Test",
            body: rawBody,
            choices: ["For", "Against"],
            scores: [100, 10],
            scores_total: 110,
            votes: 1,
            quorum: 50,
            quorumType: "default",
            type: "single-choice",
            state: "active",
            space: { id: "aavedao.eth", name: "Aave DAO", symbol: "AAVE" },
          },
          votes: [],
        },
      }),
      { status: 200 },
    );
  }) as typeof fetch;

  const untrimmedShortDossier = await buildSnapshotAnalysisDossier(`snapshot:${idBelowLimit}`);
  assert.ok(untrimmedShortDossier);
  assert.equal(untrimmedShortDossier.bodyTruncated, false);
  assert.equal(untrimmedShortDossier.bodyExcerpt.length, 3999);

  const exactLimitDossier = await buildSnapshotAnalysisDossier(`snapshot:${idExactLimit}`);
  assert.ok(exactLimitDossier);
  assert.equal(exactLimitDossier.bodyTruncated, false);
  assert.equal(exactLimitDossier.bodyExcerpt, "Y".repeat(4000));

  // Above 4000 trimmed chars: slice(0, 4000) + single-char ellipsis ("…") => 4001 chars total
  const truncatedDossier = await buildSnapshotAnalysisDossier(`snapshot:${idAboveLimit}`);
  assert.ok(truncatedDossier);
  assert.equal(truncatedDossier.bodyTruncated, true);
  assert.equal(truncatedDossier.bodyExcerpt, `${"X".repeat(4000)}…`);
  assert.equal(truncatedDossier.bodyExcerpt.length, 4001);
});

test("normalizeSnapshotProposalId and fetchSnapshotProposalDetail canonicalize 64-hex IDs and preserve legacy IDs", async (t) => {
  resetSnapshotCacheForTest();
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
    resetSnapshotCacheForTest();
  });

  const lowerHex = "a1b2c3d4".repeat(8);
  const upperHex = lowerHex.toUpperCase();
  const canonicalId = `0x${lowerHex}`;

  assert.equal(normalizeSnapshotProposalId(upperHex), canonicalId);
  assert.equal(normalizeSnapshotProposalId(`0x${upperHex}`), canonicalId);
  assert.equal(normalizeSnapshotProposalId(`snapshot:${upperHex}`), canonicalId);
  assert.equal(normalizeSnapshotProposalId("QmLegacyCid123456"), "QmLegacyCid123456");
  assert.equal(normalizeSnapshotProposalId("0x9999888877776666"), "0x9999888877776666");

  let fetchCount = 0;
  const capturedIds: string[] = [];
  globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    fetchCount++;
    const body = JSON.parse(String(init?.body ?? "{}")) as { variables?: { id?: string } };
    if (body.variables?.id) capturedIds.push(body.variables.id);
    return new Response(
      JSON.stringify({
        data: {
          proposal: {
            id: canonicalId,
            title: "Canonical Hex Proposal",
            choices: ["Yes", "No"],
            scores: [10, 0],
            scores_total: 10,
            votes: 1,
            type: "single-choice",
            state: "active",
            space: { id: "arbitrumfoundation.eth", name: "Arbitrum DAO", symbol: "ARB" },
          },
          votes: [],
        },
      }),
      { status: 200 },
    );
  }) as typeof fetch;

  const first = await fetchSnapshotProposalDetail({ proposalId: upperHex });
  const second = await fetchSnapshotProposalDetail({ proposalId: `snapshot:0x${lowerHex}` });
  assert.ok(first);
  assert.ok(second);
  assert.equal(fetchCount, 1);
  assert.deepEqual(capturedIds, [canonicalId]);
});
