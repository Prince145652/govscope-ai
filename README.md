# GovScope AI

**"Ask your DAO. Get the interface you need."**

GovScope AI is an AI-powered DAO governance intelligence platform built for the **Burn The Chat · OpenUI Buildathon** with Next.js, React, the Vercel AI SDK, and OpenUI. Instead of answering complex governance questions with walls of plain text, GovScope AI streams live, interactive OpenUI interfaces—KPI cards, allocation charts, risk matrices, voting breakdowns, and interactive simulation controls—directly from structured DAO data and tools.

> **Data & Deployment Notice:** The Next.js frontend currently runs on an off-chain simulated dataset for **AetherDAO (`AETH`)** clearly labeled **`DEMO DATA`**. Separately, the **GovScope Gno realm** is deployed and verified live on **Gno.land Onyx Testnet (`onyx-1`)** at `gno.land/r/nym-sealedvote001/govscope/v0`. Frontend wallet connectivity, live voting UI, and live frontend-to-Onyx RPC integration are not yet implemented.

---

## Architecture

GovScope AI consists of two distinct, currently independent components:

1. **AI Governance Frontend & Copilot (`src/`)**
   - Next.js App Router web application (`/`), API route handlers (`/api/chat`, `/api/analyze`, `/api/frontend-token`), and OpenUI generative UI renderer (`@openuidev/react-ui`, `@openuidev/react-lang`, `@openuidev/lang-core`).
   - Uses off-chain simulated **AetherDAO (`AETH`) `DEMO DATA`** defined in `src/data/dao-data.ts` and accessed via `src/lib/governance-service.ts` to power the AI Governance Copilot, Treasury Dashboard, Proposal Explorer, AI Proposal Analyzer, and Delegate Explorer.
2. **On-Chain Gno.land Governance Realm (`gno/r/nym-sealedvote001/govscope/v0/`)**
   - Standalone Gno smart contract realm (`types.gno`, `govscope.gno`, `getters.gno`, `render.gno`, `gnomod.toml`) with workspace config (`gno/gnowork.toml`), unit tests (`govscope_test.gno`), and filetest (`filetests/z_0_filetest.gno`).
   - Implements a `one_address_one_vote` model, bounded strings and pagination, direct EOA caller checks, deterministic quorum and proposal finalization, delegate verification/provenance separation (`demo_seed` / `realm_native` / `external_ref`), Markdown `Render` routes, and read-only JSON getters.

---

## Onyx Testnet Deployment (Verified)

The GovScope Gno realm has been deployed, activated, and verified read-only on Onyx Testnet:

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
- **Verified Live State (`sandbox_demo`):** `initialized: true`, `votingPowerMode: "one_address_one_vote"`, `dataMode: "sandbox_demo"`, `allowOpenProposals: false`, `proposalCount: 0`, `delegateCount: 0`, `verifiedDelegateCount: 0` (current proposal and delegate counts are zero; none are active on-chain).
- **Read-Only Query Endpoints:** ABCI `vm/qeval` (`GetDAOInfoJSON()`, `ListProposalsJSON`, `ListDelegatesJSON`, `GetProposalJSON`) and `vm/qrender` (`""`, `"delegates"`).

---

## Key Features

- **AI Governance Copilot (OpenUI Chat)**
  - Ask natural-language questions about treasury runway, proposal risks, delegate alignment, or quorum changes.
  - Backed by Vercel AI SDK `streamText()` + OpenUI Gateway (`generateSystemPrompt({ cloud: true, library, promptOptions, instructions })`) and `@openuidev/intelligent-ui-library`.
  - Executes structured DAO governance tools (`get_treasury_overview`, `list_proposals`, `get_proposal_details`, `analyze_proposal`, `list_delegates`, `simulate_quorum`) alongside OpenUI Gateway `web_search` and `image_search`.
  - Streams genuine interactive OpenUI Lang (`Col`, `Grid`, `Card`, `Chart`, `Table`, `Badge`, `List`, `Button`, `$variables`, and `@functions`) with OpenUI Cloud thread persistence.
- **Treasury Dashboard**
  - Total treasury value, liquid non-native reserves, monthly burn vs. inflows, and gross/net runway metrics.
  - Interactive 12-month cashflow (`Inflow vs Outflow` area chart and `By Category` stacked bar chart), asset allocation donut chart, holdings table, and an interactive burn-rate runway simulator with one-click AI stress-testing.
- **Proposal Explorer**
  - Search and filter proposals across `Active`, `Passed`, `Rejected`, and `Pending` states and categories (`Treasury`, `Security`, `Governance`, `Protocol`, `Ecosystem`).
  - Inspect For / Against / Abstain voting bars, quorum progress, financial impact, risk signals, and notable delegate rationales.
  - Launch the **AI Proposal Analyzer** or **AI Governance Copilot** directly from any proposal.
- **AI Proposal Analyzer**
  - Streams live OpenUI Lang analysis for any proposal across four lenses (`Full Governance Brief`, `Risk & Security Audit`, `Treasury Impact`, `Voting & Quorum`) into `@openuidev/react-lang`'s `<Renderer />`.
  - Covers proposal summary, risk assessment, pros & cons, financial impact, voting analysis, and plain-English explanation.
  - Surfaces exact Gateway/API error messages and includes an explicit offline demo fallback template if live inference is unavailable.
- **Delegate Explorer**
  - Searchable, sortable delegate leaderboard tracking voting power (`AETH` & `%`), delegator counts, participation rates, stance ratios, and proposal voting history with rationales.

---

## Tech Stack

- **Framework:** Next.js `^16.3.0` (`16.5.1` installed, App Router), React `19.2.3`, TypeScript `5`
- **Generative UI:** `@openuidev/react-ui`, `@openuidev/react-lang`, `@openuidev/lang-core`, `@openuidev/intelligent-ui-library`, `@openuidev/server`, `@openuidev/cli`
- **AI Runtime:** Vercel AI SDK (`ai@^7.0.111`, `@ai-sdk/openai@^4.0.72`) routed through OpenUI Gateway (`https://api.thesys.dev/v1`)
- **Validation:** `zod@^4.4.3`
- **On-Chain Realm:** Gno (`v1.8.1`) deployed on Onyx Testnet (`onyx-1`) at `gno.land/r/nym-sealedvote001/govscope/v0`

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

## Verified Test & Build Results

### Frontend (`govscope-ai`)
- `npm test` (`node --import ./tests/register-alias.mjs --test tests/*.test.ts`): **11 / 11 passed**
- `npm run typecheck` (`tsc --noEmit`): **PASS** (`0` errors)
- `npm run lint` (`eslint`): **PASS** (`0` errors, `7` `@next/next/no-img-element` warnings)
- `npm run build` (`next build`, Next.js `16.5.1` Turbopack): **PASS** (`6 / 6` routes generated)

### Gno Realm (`gno/r/nym-sealedvote001/govscope/v0`, run from `gno/`)
- `gno fmt -diff ./...`: **PASS** (exit `0`)
- `gno lint ./...`: **PASS** (exit `0`)
- `gno test -v ./...`: **PASS** (**10 / 10** unit tests + **1 / 1** filetest `./r/nym-sealedvote001/govscope/v0/z_0_filetest.gno`)

---

## Demo Instructions

1. Start the app with `npm run dev` and open `http://localhost:3000`.
2. **AI Governance Copilot:** Click one of the starter cards (e.g., *"Analyze active proposal GIP-105 treasury diversification & risks"*) or ask your own DAO governance question in the composer. Use the header model switcher to pick a model (defaults to `google/gemini-4-hydrogen-free`).
3. **Treasury Dashboard:** Navigate via the sidebar or header chips to inspect monthly inflows/outflows, asset allocation, and test the interactive burn-rate runway slider or click **Stress-Test with AI**.
4. **Proposal Explorer:** Search or filter proposals by status/category, inspect voting breakdowns and delegate rationales, and click **OpenUI Analyzer** or **Ask Copilot**.
5. **AI Proposal Analyzer:** Select any proposal and analysis lens, then click **Generate OpenUI Analysis** to watch live OpenUI components stream directly into the analyzer stage.
6. **Delegate Explorer:** Filter and sort delegates by voting power, participation rate, or focus area, inspect individual voting histories, and launch AI comparisons.

---

## Current Limitations

- **Simulated Frontend Dataset (`OFF-CHAIN DEMO DATA`):** Treasury balances, proposals, and delegate voting records shown in the Next.js frontend (`src/data/dao-data.ts`, behind `src/lib/governance-service.ts`) are off-chain simulated demo data for AetherDAO (`AETH`), separate from the live Onyx Testnet realm.
- **No Frontend Wallet, Voting UI, or Live Onyx Wiring Yet:** Wallet integration, live ballot submission UI, and live frontend RPC integration against `gno.land/r/nym-sealedvote001/govscope/v0` are not yet implemented. The frontend currently serves read-only analytics and generative UI over `DEMO DATA`, while the deployed Onyx realm operates independently on-chain.
- **Live Inference Requires `THESYS_API_KEY`:** Streaming AI Copilot responses (`/api/chat`) and live AI Proposal Analyzer generation (`/api/analyze`) require a valid `THESYS_API_KEY` with available Gateway model/search allowance. When unavailable, the Proposal Analyzer displays the exact Gateway error and lets you inspect an explicitly labeled offline fallback template.
- **Single Demo User Scope:** Thread persistence uses `DEMO_USER_ID` (`demo-user` fallback) without multi-user authentication.

---

## License

GovScope AI source code is released under the [MIT License](./LICENSE) (`Copyright (c) 2026 Prince145652`). Third-party brand logos and marks under `public/` remain subject to their respective owners' brand guidelines.
