"use client";

import { GovernancePageShell, StatCard } from "@/components/governance/shared";
import { ArrowRightIcon, SparklesIcon } from "@/components/icons";
import { formatCompactUsd, getTreasuryOverview } from "@/lib/governance-service";
import { AreaChartCondensed, BarChartCondensed, PieChart } from "@openuidev/react-ui";
import { useMemo, useState } from "react";

interface TreasuryDashboardProps {
  onAskAi: (prompt: string) => void;
}

export function TreasuryDashboard({ onAskAi }: TreasuryDashboardProps) {
  const overview = useMemo(() => getTreasuryOverview(), []);
  const [flowChartMode, setFlowChartMode] = useState<"cashflow" | "categories">("cashflow");
  const [burnMultiplierPct, setBurnMultiplierPct] = useState<number>(100);

  const cashflowChartData = useMemo(
    () =>
      overview.monthlyFlows.map((m) => ({
        month: m.month,
        Inflow: Math.round(m.inflowUsd / 1_000),
        Outflow: Math.round(m.outflowUsd / 1_000),
      })),
    [overview.monthlyFlows],
  );

  const categorySpendData = useMemo(
    () =>
      overview.monthlyFlows.map((m) => ({
        month: m.month,
        "Core Grants": Math.round(m.coreGrantsUsd / 1_000),
        Security: Math.round(m.securityAuditsUsd / 1_000),
        Ecosystem: Math.round(m.ecosystemUsd / 1_000),
        Ops: Math.round(m.operationsUsd / 1_000),
      })),
    [overview.monthlyFlows],
  );

  const allocationPieData = useMemo(
    () =>
      overview.assets.map((a) => ({
        asset: `${a.symbol} (${a.category})`,
        valueUsd: Math.round(a.valueUsd / 1_000_000),
      })),
    [overview.assets],
  );

  const adjustedMonthlyBurn = Math.round(
    (overview.monthlyBurnAvgUsd * burnMultiplierPct) / 100,
  );
  const adjustedLiquidRunway = (
    overview.liquidReservesUsd / Math.max(adjustedMonthlyBurn, 1)
  ).toFixed(1);
  const adjustedNetBurn = Math.max(adjustedMonthlyBurn - overview.monthlyInflowAvgUsd, 1);
  const netRunwayMonths = (overview.liquidReservesUsd / adjustedNetBurn).toFixed(1);

  return (
    <GovernancePageShell
      title="Treasury Dashboard"
      mobileTitle="Treasury"
      subtitle={`${overview.daoName} (${overview.tokenSymbol}) balance sheet, asset allocation, monthly burn, and runway modeling.`}
      actions={
        <button
          type="button"
          className="gs-btn gs-btn--primary"
          onClick={() =>
            onAskAi(
              `Stress-test AetherDAO's treasury runway (${overview.liquidRunwayMonths} months gross liquid) against active proposals GIP-104 and GIP-105 and generate an interactive scenario UI.`,
            )
          }
        >
          <SparklesIcon />
          <span>Stress-Test with AI</span>
        </button>
      }
    >
      <div className="gs-stats-grid">
        <StatCard
          label="Total Treasury Value"
          value={formatCompactUsd(overview.totalValueUsd)}
          hint={`As of ${overview.asOf}`}
          accent="blue"
        />
        <StatCard
          label="Liquid Non-Native Reserves"
          value={formatCompactUsd(overview.liquidReservesUsd)}
          hint={`${formatCompactUsd(overview.stablecoinReservesUsd)} in USDC & DAI`}
          accent="indigo"
        />
        <StatCard
          label="Avg Monthly Spend"
          value={formatCompactUsd(overview.monthlyBurnAvgUsd)}
          hint={`Avg inflow ${formatCompactUsd(overview.monthlyInflowAvgUsd)}/mo`}
          accent="amber"
        />
        <StatCard
          label="Liquid Gross Runway"
          value={`${overview.liquidRunwayMonths} mo`}
          hint={`Diversification score ${overview.diversificationScore}/100`}
          accent="emerald"
        />
      </div>

      <div className="gs-two-col">
        <section className="gs-panel">
          <div className="gs-panel__header">
            <div>
              <h2 className="gs-panel__title">Monthly Treasury Flows ($K USD)</h2>
              <p className="gs-panel__subtitle">
                12-month operating inflows, total outflows, and program spend
              </p>
            </div>
            <div className="gs-segmented" role="tablist" aria-label="Treasury flow view">
              <button
                type="button"
                role="tab"
                aria-selected={flowChartMode === "cashflow"}
                className={`gs-segmented__btn ${flowChartMode === "cashflow" ? "is-active" : ""}`}
                onClick={() => setFlowChartMode("cashflow")}
              >
                Inflow vs Outflow
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={flowChartMode === "categories"}
                className={`gs-segmented__btn ${flowChartMode === "categories" ? "is-active" : ""}`}
                onClick={() => setFlowChartMode("categories")}
              >
                By Category
              </button>
            </div>
          </div>
          <div className="gs-chart-box">
            {flowChartMode === "cashflow" ? (
              <AreaChartCondensed
                data={cashflowChartData}
                categoryKey="month"
                height={270}
                crosshair
                highlight
                yAxisLabel="$K USD"
              />
            ) : (
              <BarChartCondensed
                data={categorySpendData}
                categoryKey="month"
                variant="stacked"
                height={270}
                yAxisLabel="$K USD"
              />
            )}
          </div>
        </section>

        <section className="gs-panel">
          <div className="gs-panel__header">
            <div>
              <h2 className="gs-panel__title">Asset Allocation ($M USD)</h2>
              <p className="gs-panel__subtitle">
                Reserve mix across stablecoins, ETH/LSTs, and native AETH
              </p>
            </div>
          </div>
          <div className="gs-chart-box">
            <PieChart
              data={allocationPieData}
              categoryKey="asset"
              dataKey="valueUsd"
              variant="donut"
              format="percentage"
              height={265}
            />
          </div>
        </section>
      </div>

      <section className="gs-panel">
        <div className="gs-panel__header">
          <div>
            <h2 className="gs-panel__title">Financial Health & Interactive Runway Simulator</h2>
            <p className="gs-panel__subtitle">
              Adjust monthly spending intensity to preview liquid reserve runway before querying AI
            </p>
          </div>
          <button
            type="button"
            className="gs-btn gs-btn--ghost"
            onClick={() =>
              onAskAi(
                `If monthly DAO spending changes to ${burnMultiplierPct}% of baseline (${formatCompactUsd(adjustedMonthlyBurn)}/mo), analyze our treasury sustainability and recommend reserve adjustments.`,
              )
            }
          >
            <span>Send Scenario to AI</span>
            <ArrowRightIcon />
          </button>
        </div>

        <div className="gs-runway-sim">
          <div className="gs-runway-sim__control">
            <div className="gs-runway-sim__label-row">
              <label htmlFor="burn-slider">Monthly Spend Rate</label>
              <span className="gs-mono">{burnMultiplierPct}% ({formatCompactUsd(adjustedMonthlyBurn)}/mo)</span>
            </div>
            <input
              id="burn-slider"
              type="range"
              min={60}
              max={180}
              step={5}
              value={burnMultiplierPct}
              onChange={(e) => setBurnMultiplierPct(Number(e.target.value))}
              className="gs-range"
            />
            <div className="gs-range-ticks">
              <span>60% (Austerity)</span>
              <span>100% (Baseline)</span>
              <span>180% (Expansion)</span>
            </div>
          </div>

          <div className="gs-runway-sim__metrics">
            <div className="gs-mini-metric">
              <span>Gross Liquid Runway</span>
              <strong>{adjustedLiquidRunway} months</strong>
            </div>
            <div className="gs-mini-metric">
              <span>Net Runway (after fees)</span>
              <strong>{netRunwayMonths} months</strong>
            </div>
            <div className="gs-mini-metric">
              <span>Stablecoin Coverage</span>
              <strong>{(overview.stablecoinReservesUsd / Math.max(adjustedMonthlyBurn, 1)).toFixed(1)} months</strong>
            </div>
          </div>
        </div>
      </section>

      <section className="gs-panel">
        <div className="gs-panel__header">
          <div>
            <h2 className="gs-panel__title">Treasury Asset Breakdown</h2>
            <p className="gs-panel__subtitle">Custody vaults and liquidity profile (DEMO DATA)</p>
          </div>
        </div>
        <div className="gs-table-wrap">
          <table className="gs-table">
            <thead>
              <tr>
                <th>Asset</th>
                <th>Category</th>
                <th className="is-right">Balance</th>
                <th className="is-right">Value (USD)</th>
                <th className="is-right">24h</th>
                <th>Liquidity</th>
                <th>Custody</th>
              </tr>
            </thead>
            <tbody>
              {overview.assets.map((asset) => (
                <tr key={asset.symbol}>
                  <td>
                    <div className="gs-asset-cell">
                      <strong>{asset.symbol}</strong>
                      <span>{asset.name}</span>
                    </div>
                  </td>
                  <td>{asset.category}</td>
                  <td className="is-right gs-mono">
                    {asset.balance.toLocaleString("en-US")}
                  </td>
                  <td className="is-right gs-mono">
                    {formatCompactUsd(asset.valueUsd)}
                  </td>
                  <td
                    className={`is-right gs-mono ${
                      asset.change24hPct >= 0 ? "gs-text-pos" : "gs-text-neg"
                    }`}
                  >
                    {asset.change24hPct >= 0 ? "+" : ""}
                    {asset.change24hPct.toFixed(2)}%
                  </td>
                  <td>
                    <span className={`gs-pill ${asset.liquid ? "is-liquid" : "is-locked"}`}>
                      {asset.liquid ? "Liquid" : "Governance Vault"}
                    </span>
                  </td>
                  <td className="gs-muted">{asset.custody}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </GovernancePageShell>
  );
}
