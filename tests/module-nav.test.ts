import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  GOVERNANCE_MODULES,
  GovernanceNavProvider,
  ModuleQuickNav,
} from "@/components/governance/module-nav";

test("ModuleQuickNav renders all five modules and marks the active route", () => {
  assert.equal(GOVERNANCE_MODULES.length, 5);

  const html = renderToStaticMarkup(
    React.createElement(
      GovernanceNavProvider,
      { activePath: "proposals", onNavigate: () => {} },
      React.createElement(ModuleQuickNav),
    ),
  );

  assert.match(html, /AI Governance Copilot/);
  assert.match(html, /Treasury/);
  assert.match(html, /Proposals/);
  assert.match(html, /AI Analyzer/);
  assert.match(html, /Delegates/);
  assert.match(html, /class="gs-nav-chip is-active" aria-current="page"[^>]*>Proposals</);
});

test("ModuleQuickNav marks AI Governance Copilot active when activePath is undefined", () => {
  const html = renderToStaticMarkup(
    React.createElement(
      GovernanceNavProvider,
      { activePath: undefined, onNavigate: () => {} },
      React.createElement(ModuleQuickNav),
    ),
  );

  assert.match(
    html,
    /class="gs-nav-chip is-active" aria-current="page"[^>]*>AI Governance Copilot</,
  );
});

test("ModuleQuickNav renders nothing when outside GovernanceNavProvider", () => {
  const html = renderToStaticMarkup(React.createElement(ModuleQuickNav));
  assert.equal(html, "");
});
