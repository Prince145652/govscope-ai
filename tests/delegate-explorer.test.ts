import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DelegateDetailPanel } from "@/components/governance/delegate-detail-panel";
import { DEMO_DELEGATES } from "@/data/dao-data";
import {
  buildDelegateComparisonPrompt,
  buildDelegateProfilePrompt,
  formatCompactVotes,
  queryDelegates,
  resolveSelectedDelegate,
} from "@/lib/governance-service";

test("resolveSelectedDelegate returns null initially and for invalid or filtered-out IDs", () => {
  const delegates = queryDelegates();
  assert.equal(resolveSelectedDelegate(delegates, null), null);
  assert.equal(resolveSelectedDelegate(delegates, "non-existent"), null);

  const filtered = queryDelegates({ query: "northstar" });
  assert.equal(resolveSelectedDelegate(filtered, "del-1"), null);
});

test("selecting and switching delegates resolves full details, voting history, and rationales", () => {
  const delegates = queryDelegates();
  const kestrel = resolveSelectedDelegate(delegates, "del-1");

  assert.ok(kestrel, "expected del-1 (kestrel.eth) to exist");
  assert.equal(kestrel.handle, "kestrel.eth");
  assert.equal(kestrel.roleTag, "Institutional Risk & Treasury");
  assert.equal(formatCompactVotes(kestrel.votingPower), "1.24M");
  assert.equal(kestrel.votingPowerPct, 2.92);
  assert.equal(kestrel.participationRatePct, 96);
  assert.equal(kestrel.recentHistory.length, 3);

  const gip105 = kestrel.recentHistory.find((item) => item.proposalCode === "GIP-105");
  assert.ok(gip105);
  assert.equal(gip105.proposalId, "gip-105");
  assert.equal(gip105.choice, "for");
  assert.match(gip105.rationale, /balance-sheet hygiene/i);

  const gip101 = kestrel.recentHistory.find((item) => item.proposalCode === "GIP-101");
  assert.ok(gip101);
  assert.equal(gip101.choice, "against");
  assert.ok(gip101.rationale.length > 0);

  const northstar = resolveSelectedDelegate(delegates, "del-2");
  assert.ok(northstar);
  assert.equal(northstar.handle, "northstar-dao.eth");
  assert.notEqual(northstar.id, kestrel.id);
});

test("DelegateDetailPanel renders name, role, voting power, participation, history, choices, and rationales", () => {
  const kestrel = DEMO_DELEGATES[0];
  const html = renderToStaticMarkup(
    React.createElement(DelegateDetailPanel, {
      delegate: kestrel,
      onClose: () => {},
      onAnalyzeDelegate: () => {},
      onCompareDelegate: () => {},
    }),
  );

  assert.match(html, /data-testid="delegate-detail-panel"/);
  assert.match(html, /kestrel\.eth/);
  assert.match(html, /Institutional Risk &amp; Treasury/);
  assert.match(html, /1\.24M AETH \(2\.92%\)/);
  assert.match(html, /96% \(24\/25\)/);
  assert.match(html, /71% \/ 25% \/ 4%/);
  assert.match(html, /GIP-105/);
  assert.match(html, /gip-105/);
  assert.match(html, /GIP-101/);
  assert.match(html, />For</);
  assert.match(html, />Against</);
  assert.match(html, /Strong balance-sheet hygiene/);
  assert.match(html, /Analyze with AI/);
  assert.match(html, /Compare vs Top Delegates/);
  assert.match(html, /aria-label="Close delegate details"/);
});

test("DelegateDetailPanel renders empty-history and missing-rationale fallbacks cleanly", () => {
  const emptyDelegate = {
    ...DEMO_DELEGATES[0],
    recentHistory: [],
  };
  const emptyHtml = renderToStaticMarkup(
    React.createElement(DelegateDetailPanel, {
      delegate: emptyDelegate,
      onClose: () => {},
      onAnalyzeDelegate: () => {},
      onCompareDelegate: () => {},
    }),
  );
  assert.match(emptyHtml, /No recorded votes in DEMO DATA for this delegate/);

  const noRationaleDelegate = {
    ...DEMO_DELEGATES[0],
    recentHistory: [{ ...DEMO_DELEGATES[0].recentHistory[0], rationale: "" }],
  };
  const noRationaleHtml = renderToStaticMarkup(
    React.createElement(DelegateDetailPanel, {
      delegate: noRationaleDelegate,
      onClose: () => {},
      onAnalyzeDelegate: () => {},
      onCompareDelegate: () => {},
    }),
  );
  assert.match(noRationaleHtml, /No voting rationale provided\./);
});

test("queryDelegates filters by search, focus area, and minimum participation", () => {
  const securityDelegates = queryDelegates({
    focus: "Security",
    minParticipationPct: 90,
  });
  assert.ok(securityDelegates.length >= 3);
  assert.ok(securityDelegates.every((d) => d.focusAreas.includes("Security")));
  assert.ok(securityDelegates.every((d) => d.participationRatePct >= 90));

  const searchResult = queryDelegates({ query: "kestrel" });
  assert.equal(searchResult.length, 1);
  assert.equal(searchResult[0]?.id, "del-1");
});

test("AI comparison and profile prompts include grounded DEMO DATA delegate details", () => {
  const kestrel = DEMO_DELEGATES[0];
  const profilePrompt = buildDelegateProfilePrompt(kestrel);
  assert.match(profilePrompt, /kestrel\.eth/);
  assert.match(profilePrompt, /96%/);
  assert.match(profilePrompt, /1\.24M AETH/);
  assert.match(profilePrompt, /2\.92%/);

  const comparisonPrompt = buildDelegateComparisonPrompt(DEMO_DELEGATES, kestrel);
  assert.match(comparisonPrompt, /Compare kestrel\.eth/);
  assert.match(comparisonPrompt, /northstar-dao\.eth/);
});
