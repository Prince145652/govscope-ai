export const GOVSCOPE_LOGO = "/govscope-mark.svg";

export const STARTERS = [
  {
    displayText: "Inspect live Aave DAO (aavedao.eth) Snapshot proposals & votes",
    prompt:
      "Fetch live Snapshot proposals for aavedao.eth, inspect the latest proposal's choices, scores, quorum metadata, and sampled top recorded Snapshot voters (not DAO delegates; include optional vote reason only when non-empty), and label the response LIVE SNAPSHOT.",
  },
  {
    displayText: "Explore live Arbitrum DAO (arbitrumfoundation.eth) governance",
    prompt:
      "List the latest live Snapshot proposals for arbitrumfoundation.eth, examine the top proposal's voting system and sampled recorded Snapshot voters (not DAO delegates; include optional vote reason only when non-empty) as LIVE SNAPSHOT without inferring unverified execution outcomes.",
  },
  {
    displayText: "Break down AetherDAO treasury value, burn rate & liquid runway (Demo)",
    prompt:
      "Show me AetherDAO's DEMO DATA treasury overview, asset allocation, monthly burn vs inflows, and liquid runway.",
  },
  {
    displayText: "Simulate lowering quorum from 4.0% to 3.25% in AetherDAO (Demo)",
    prompt:
      "Simulate reducing quorum from 4.0% to 3.25% in AetherDAO DEMO DATA as proposed in GIP-106 and show which proposals change outcome.",
  },
];
