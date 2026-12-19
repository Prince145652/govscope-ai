# GovScope AI

**"Ask your DAO. Get the interface you need."**

- **Project Name:** GovScope AI
- **One-Line Description:** An AI-powered DAO governance intelligence platform that streams live, interactive OpenUI interfaces grounded in read-only Live Snapshot proposals and simulated AetherDAO governance data.
- **Hackathon & Track:** Burn The Chat · OpenUI Buildathon — **Application Track**
- **GitHub Repository:** https://github.com/Prince145652/govscope-ai
- **Technology Stack:** Next.js 16 (App Router), React 19, TypeScript, Vercel AI SDK, OpenUI (`@openuidev/react-ui`, `@openuidev/react-lang`, `@openuidev/lang-core`, `@openuidev/intelligent-ui-library`, `@openuidev/server`, `@openuidev/cli`), OpenUI Gateway, Snapshot Hub GraphQL (read-only), Zod, and standalone Gno (`onyx-1`)

Instead of answering governance questions with plain text walls, GovScope AI streams live, interactive OpenUI interfaces—KPI cards, allocation charts, risk matrices, voting breakdowns, and interactive simulation controls—grounded in read-only **Live Snapshot** proposals (`aavedao.eth`, `arbitrumfoundation.eth`) and simulated **AetherDAO (`DEMO DATA`)** treasury and delegate tools.

> **Data & Deployment Notice:** The Next.js application enforces strict provenance separation across two data layers:
> - **`LIVE SNAPSHOT` (Read-Only):** Real governance proposals and recorded ballot metadata for **Aave DAO (`aavedao.eth`)** and **Arbitrum DAO (`arbitrumfoundation.eth`)** fetched read-only from Snapshot Hub GraphQL (`/api/snapshot` and Copilot Snapshot tools). Snapshot provides voting/proposal metadata only (no fabricated live treasury balances or global delegate rosters; sampled recorded voters are never labeled as delegates, and `closed` status never automatically implies `Passed` or `Rejected`).
> - **`DEMO DATA` (Off-Chain Simulation):** Treasury balance sheet, monthly flows, quorum modeling, and delegate profiles/rationales for **AetherDAO (`AETH`)** defined in `src/data/dao-data.ts` and accessed via `src/lib/governance-service.ts`.
> - **Standalone Gno.land Onyx Testnet Realm (`gno/r/nym-sealedvote001/govscope/v0/`):** Deployed separately on **Gno.land Onyx Testnet (`onyx-1`)** at `gno.land/r/nym-sealedvote001/govscope/v0`. Frontend wallet connectivity, live voting UI, and live frontend-to-Onyx RPC integration are not implemented.

---

## Demo Video & Submission Links

- **Demo Video:** _[Placeholder — branded 60–90s walkthrough video recorded; add public video URL before submission]_
- **Live Application URL (Optional):** _[Placeholder — not publicly deployed; runs locally via `npm run dev` or `npm run start` at `http://localhost:3000`]_
- **Source Repository:** https://github.com/Prince145652/govscope-ai

---

## Screenshots

### 1. AI Governance Copilot
![AI Governance Copilot](screenshots/01-ai-governance-copilot.png)

### 2. Proposal Explorer
![Proposal Explorer](screenshots/02-proposal-explorer.png)

### 3. AI Proposal Analyzer
![AI Proposal Analyzer](screenshots/03-ai-proposal-analyzer.png)

### 4. Treasury Dashboard (`DEMO DATA`)
![Treasury Dashboard](screenshots/04-treasury-dashboard.png)

### 5. Delegate Explorer (`DEMO DATA`)
![Delegate Explorer](screenshots/05-delegate-explorer.png)

---

## Architecture

GovScope AI consists of two distinct, currently independent components:

1. **AI Governance Frontend & Copilot (`src/`)**
   - Next.js App Router web application (`src/app/page.tsx`, `src/components/cloud-chat.tsx`) hosting OpenUI `AgentInterface` with `ThemeProvider`, `useOpenuiCloudStorage`, `vercelAIAdapter()`, `ModelSwitcher`, `ModuleQuickNav` (`src/components/governance/module-nav.tsx`), and verified thread provenance badges (`LIVE SNAPSHOT`, `DEMO DATA`, `MIXED SOURCE`).
   - **API Route Handlers:**
     - `POST /api/chat` (`src/app/api/chat/route.ts`): Vercel AI SDK `streamText()` (`stopWhen: stepCountIs(8)`, `maxDuration = 60`), OpenUI Gateway prompt generation, governance + Snapshot + `openui.search.tools()` tool calling, and OpenUI Cloud turn persistence (`storeTurn`).
     - `POST /api/analyze` (`src/app/api/analyze/route.ts`): Dedicated NDJSON streaming route (`maxDuration = 60`) for **AI Proposal Analyzer**, validating canonical `snapshot:<64-hex>` Snapshot targets and `AetherDAO` proposal IDs before invoking OpenUI Gateway.
     - `POST /api/frontend-token` (`src/app/api/frontend-token/route.ts`): Mints scoped OpenUI Cloud browser storage tokens (`Cache-Control: private, no-store`).
     - `GET /api/snapshot` (`src/app/api/snapshot/route.ts`): Validated read-only Snapshot Hub GraphQL proxy (`src/lib/snapshot-service.ts`, `src/lib/snapshot-types.ts`) restricted to `aavedao.eth` and `arbitrumfoundation.eth`.
   - **Reliability & Caching Helpers:**
     - `src/lib/openui-errors.ts`: Classifies OpenUI Gateway refusals (`limit_exceeded`, `promotion_blocked`, `insufficient_balance`, `org_blocked`, `org_inactive`, `enrollment_incomplete`, `missing_api_key`, `invalid_api_key`, `byok_*`, `5xx`, legacy `ERR_*` codes), preserves exact messages, gates retryable vs. non-retryable errors, and surfaces verified `console.thesys.dev` `?from=agent` remediation links.
     - `src/lib/analyzer-cache.ts`: Versioned `localStorage` cache isolating `snapshot:<64-hex>:<focus>` entries from `AetherDAO` keys with optional `0x`/hex-case canonicalization.
   - **Governance Modules & Data Isolation:** Powers the AI Governance Copilot, Treasury Dashboard (`DEMO DATA`), Proposal Explorer (`LIVE SNAPSHOT` & `DEMO DATA`), AI Proposal Analyzer (`LIVE SNAPSHOT` & `DEMO DATA`), and Delegate Explorer (`DEMO DATA`).
2. **On-Chain Gno.land Governance Realm (`gno/r/nym-sealedvote001/govscope/v0/`)**
   - Standalone Gno smart contract realm (`types.gno`, `govscope.gno`, `getters.gno`, `render.gno`, `gnomod.toml`) with workspace config (`gno/gnowork.toml`), unit tests (`govscope_test.gno`), and filetest (`filetests/z_0_filetest.gno`).
   - Implements a `one_address_one_vote` model, bounded strings and pagination, direct EOA caller checks, deterministic quorum and proposal finalization, delegate verification/provenance separation (`demo_seed` / `realm_native` / `external_ref`), Markdown `Render` routes, and read-only JSON getters.

---

## Onyx Testnet Deployment (Recorded Standalone Realm)

The GovScope Gno realm was previously deployed and recorded read-only on Onyx Testnet (carried over from initial repository deployment notes; not re-queried from this workspace):

- **Realm Package Path:** `gno.land/r/nym-sealedvote001/govscope/v0`
- **Chain ID:** `onyx-1`
- **GnoWeb URL (`onyx-1`, `sandbox_demo`):** https://onyx.testnets.gno.land/r/nym-sealedvote001/govscope/v0
- **GnoWeb Delegates URL (`onyx-1`):** https://onyx.testnets.gno.land/r/nym-sealedvote001/govscope/v0:delegates
- **Primary RPC Endpoint:** `https://rpc.onyx.testnets.gno.land:443`
- **Additional Verified RPC Endpoint:** `https://gnoland-testnet-rpc.itrocket.net:443`
- **Creator / Owner:** `g1gl3gv60jp0gh3t2jsr3r982h8hl3f48cww2xkw`
- **Deployment Block Height:** `1882170`
- **Transaction Hash:** `DEE2D6D5AEDA843F49B6E9C8946C3708311ACB8B0683D16EFD477DF82E6E2E23`
- **Gas Wanted / Gas Used:** `150000000` / `121538358`
- **Recorded Live State (`sandbox_demo`):** `initialized: true`, `votingPowerMode: "one_address_one_vote"`, `dataMode: "sandbox_demo"`, `allowOpenProposals: false`, `proposalCount: 0`, `delegateCount: 0`, `verifiedDelegateCount: 0` (current proposal and delegate counts are zero; none are active on-chain).
- **Read-Only Query Endpoints:** ABCI `vm/qeval` (`GetDAOInfoJSON()`, `ListProposalsJSON`, `ListDelegatesJSON`, `GetProposalJSON`) and `vm/qrender` (`""`, `"delegates"`).

---

## Key Features

- **AI Governance Copilot (OpenUI Chat)**
  - Ask natural-language questions about live Snapshot governance (`aavedao.eth`, `arbitrumfoundation.eth`) or `AetherDAO` treasury runway, proposal risks, delegate alignment, and quorum simulations.
  - Backed by Vercel AI SDK `streamText()` + OpenUI Gateway (`generateSystemPrompt()` with `spec.json`, `promptOptions`, and `GOVSCOPE_INSTRUCTIONS`) and `@openuidev/intelligent-ui-library`.
  - Executes two read-only Snapshot tools (`list_snapshot_proposals`, `get_snapshot_proposal_details`) and six `AetherDAO` `DEMO DATA` tools (`get_treasury_overview`, `list_proposals`, `get_proposal_details`, `analyze_proposal`, `list_delegates`, `simulate_quorum`), alongside OpenUI Gateway `web_search` and `image_search`.
  - Streams genuine interactive OpenUI Lang (`Col`, `Grid`, `Card`, `Chart`, `Table`, `Badge`, `List`, `Button`, `$variables`, and `@functions`) with OpenUI Cloud thread persistence and header provenance badges (`LIVE SNAPSHOT`, `DEMO DATA`, `MIXED SOURCE`).
- **Treasury Dashboard (`DEMO DATA`)**
  - Total treasury value, liquid non-native reserves, monthly burn vs. inflows, and gross/net runway metrics.
  - Interactive 12-month cashflow (`Inflow vs Outflow` area chart and `By Category` stacked bar chart), asset allocation donut chart, holdings table, and an interactive burn-rate runway simulator with one-click AI stress-testing (**Stress-Test with AI**).
- **Proposal Explorer**
  - Switch between **AetherDAO (`DEMO DATA`)**, **Aave DAO (`LIVE SNAPSHOT`)**, and **Arbitrum DAO (`LIVE SNAPSHOT`)**.
  - Inspect live Snapshot state filters (`All`, `Active`, `Pending`, `Closed`), pagination, retryable upstream error banners, weighted/multi-choice distributions, quorum metadata, and `Sampled Recorded Voters (Not Delegates)`, plus `AetherDAO` category/status filters and delegate rationales.
  - Launch the **AI Proposal Analyzer** (**OpenUI Analyzer**) or **AI Governance Copilot** (**Ask Copilot**) directly from any proposal.
- **AI Proposal Analyzer**
  - Streams live OpenUI Lang analysis for any proposal across four lenses (`Full Governance Brief`, `Risk & Security Audit`, `Treasury Impact`, `Voting & Quorum`) into `@openuidev/react-lang`'s `<Renderer />` for both Live Snapshot targets (`snapshot:<64-hex>`) and `AetherDAO` proposals.
  - Covers proposal summary, risk assessment, pros & cons, financial impact, voting analysis, and plain-English explanation while enforcing `bodyExcerpt` / `bodyTruncated` disclosure for Snapshot proposals, `localStorage` caching, and validated `open_url` actions (`getSafeGovernanceOpenUrl`).
  - Surfaces exact Gateway/API error messages with Console remediation links where documented, gates retry controls on retryable errors, and provides explicit Snapshot and demo offline fallback templates.
- **Delegate Explorer (`DEMO DATA`)**
  - Searchable, sortable delegate leaderboard tracking voting power (`AETH` & `%`), delegator counts, participation rates, stance ratios, and proposal voting history with rationales.

---

## Tech Stack

- **Framework:** Next.js `^16.3.0` (`16.5.1` installed, App Router), React `19.2.3`, TypeScript `^5`
- **Generative UI:** `@openuidev/react-ui`, `@openuidev/react-lang`, `@openuidev/lang-core`, `@openuidev/intelligent-ui-library`, `@openuidev/server`, `@openuidev/cli`
- **AI Runtime:** Vercel AI SDK (`ai@^7.0.111`, `@ai-sdk/openai@^4.0.72`) routed through OpenUI Gateway (`https://api.thesys.dev/v1`)
- **Live Governance Feed:** Read-only Snapshot Hub GraphQL (`aavedao.eth`, `arbitrumfoundation.eth`)
- **Validation:** `zod@^4.4.3`
- **On-Chain Realm:** Gno (`gno = "0.9"` in `gnomod.toml`; `v1.8.1` recorded deployment) on Onyx Testnet (`onyx-1`) at `gno.land/r/nym-sealedvote001/govscope/v0`

---

## Getting Started

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Create a `.env` file in the project root (or mint `THESYS_API_KEY` with the OpenUI CLI):

```bash
npm run generate:apiKey
```

Required and optional environment variables:

- `THESYS_API_KEY` *(required)* — Server-side OpenUI Gateway / Cloud API key (`sk-th-...`). Keep this on the server only; never expose it to browser code.
- `DEMO_USER_ID` *(optional, defaults to `"demo-user"`)* — User ID used for OpenUI Cloud thread ownership and frontend storage token minting (`/api/frontend-token`).
- `APP_ID` *(optional)* — Application identifier passed to `OpenUIClient` to isolate threads under a shared `THESYS_API_KEY`.

### 3. Generate Spec & Run Development Server

```bash
npm run dev
```

`predev` automatically runs `npm run generate` (`openui generate src/lib/library.ts --spec --out src/generated/spec.json`) before starting Next.js at [http://localhost:3000](http://localhost:3000).

---

## Development & Build Commands

- `npm run generate` — Regenerate `src/generated/spec.json` from `src/lib/library.ts`.
- `npm run dev` — Run `generate` and start the Next.js development server.
- `npm test` — Run unit and React component SSR tests (`tests/*.test.ts`).
- `npm run typecheck` — Run TypeScript type checking (`tsc --noEmit`).
- `npm run lint` — Run ESLint (`eslint-config-next`).
- `npm run build` — Create production Next.js build.
- `npm run start` — Start production Next.js server.

---

## Test & Build Results

### Frontend & Server (`govscope-ai`)
- `npm test` (`node --import ./tests/register-alias.mjs --test tests/*.test.ts`): **52 / 52 passed** (`0` failed, `0` skipped)
- `npm run typecheck` (`tsc --noEmit`): **PASS** (`0` errors)
- `npm run lint` (`eslint`): **PASS** (`0` errors, `7` `@next/next/no-img-element` warnings)
- `npm run build` (`next build`, Next.js `16.5.1` Turbopack): **PASS** (`7 / 7` routes generated: `/`, `/_not-found`, `/api/analyze`, `/api/chat`, `/api/frontend-token`, `/api/snapshot`, `/icon.svg`)

### Gno Realm (`gno/r/nym-sealedvote001/govscope/v0`, recorded from prior run in `gno/`)
- `gno fmt -diff ./...`: **PASS** (exit `0`)
- `gno lint ./...`: **PASS** (exit `0`)
- `gno test -v ./...`: **PASS** (**10 / 10** unit tests + **1 / 1** filetest `./r/nym-sealedvote001/govscope/v0/z_0_filetest.gno`)

---

## Demo Instructions

1. Start the app with `npm run dev` (or `npm run build && npm run start`) and open `http://localhost:3000`.
2. **AI Governance Copilot (`LIVE SNAPSHOT` & `DEMO DATA`):** Click one of the starter cards (e.g., *"Inspect live Aave DAO (aavedao.eth) Snapshot proposals & votes"* or *"Simulate lowering quorum from 4.0% to 3.25% in AetherDAO (Demo)"*) or ask your own DAO governance question in the composer. Use the header model switcher to pick a model (defaults to `google/gemini-4-hydrogen-free`) and observe the header provenance badge (`LIVE SNAPSHOT` or `DEMO DATA`).
3. **Proposal Explorer:** Navigate via the sidebar or header quick-nav chips, switch between **AetherDAO (DEMO DATA)**, **Aave DAO (LIVE SNAPSHOT)**, and **Arbitrum DAO (LIVE SNAPSHOT)**, test Snapshot state filters and pagination, inspect weighted/multi-choice distributions and `Sampled Recorded Voters (Not Delegates)`, and click **OpenUI Analyzer** or **Ask Copilot**.
4. **AI Proposal Analyzer:** Select any Snapshot or `AetherDAO` proposal and analysis lens, click **Generate OpenUI Analysis** to watch live OpenUI components stream into `<Renderer />`, and click **Continue in Governance Chat** to follow up in Copilot.
5. **Treasury Dashboard (`DEMO DATA`):** Navigate via the sidebar or header chips to inspect monthly inflows/outflows, asset allocation, and test the interactive burn-rate runway slider or click **Stress-Test with AI**.
6. **Delegate Explorer (`DEMO DATA`):** Filter and sort `AetherDAO` delegates by voting power, participation rate, or focus area, inspect individual voting histories, and launch AI comparisons.

---

## Current Limitations

- **Live Snapshot Boundary (`aavedao.eth`, `arbitrumfoundation.eth`):** Live Snapshot integration provides read-only voting and proposal metadata from Snapshot Hub GraphQL. Snapshot does not provide DAO treasury balances or global delegate rosters; recorded Snapshot voters are explicitly labeled as sampled recorded voters (never delegates), and `closed` proposals are never automatically treated as `Passed` or `Rejected`.
- **Simulated Frontend Dataset (`DEMO DATA`):** Treasury balances, proposals, quorum simulations, and delegate voting records for **AetherDAO (`AETH`)** (`src/data/dao-data.ts`, behind `src/lib/governance-service.ts`) are off-chain simulated demo data, separate from both Live Snapshot and the live Onyx Testnet realm.
- **No Frontend Wallet, Voting UI, or Live Onyx Wiring Yet:** Wallet integration, live ballot submission UI, and live frontend RPC integration against `gno.land/r/nym-sealedvote001/govscope/v0` are not yet implemented; the deployed Onyx realm operates independently on-chain.
- **Live Inference Requires `THESYS_API_KEY`:** Streaming AI Copilot responses (`/api/chat`) and live AI Proposal Analyzer generation (`/api/analyze`) require a valid `THESYS_API_KEY` with available Gateway model/search allowance. When unavailable or refused, the Proposal Analyzer preserves the exact Gateway error message, surfaces Console remediation links where documented, and lets you inspect explicit Snapshot or demo offline fallback templates.
- **Single Demo User Scope:** Thread persistence uses `DEMO_USER_ID` (`demo-user` fallback) without multi-user authentication.

---

## License

GovScope AI source code is released under the [MIT License](./LICENSE) (`Copyright (c) 2026 Prince145652`). Third-party brand logos and marks under `public/` remain subject to their respective owners' brand guidelines.
