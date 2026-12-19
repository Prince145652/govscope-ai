"use client";

import { ModuleQuickNav } from "@/components/governance/module-nav";
import { AgentInterface } from "@openuidev/react-ui";
import type { ReactNode } from "react";

export { StatCard, StatusBadge, VoteBreakdownBar } from "@/components/governance/badges";

interface GovernancePageShellProps {
  title: string;
  mobileTitle: string;
  subtitle: string;
  sourceMode?: "demo" | "live";
  actions?: ReactNode;
  children: ReactNode;
}

export function GovernancePageShell({
  title,
  mobileTitle,
  subtitle,
  sourceMode = "demo",
  actions,
  children,
}: GovernancePageShellProps) {
  return (
    <div className="gs-page">
      <AgentInterface.MobileHeader agentName={mobileTitle} newChatButton={false} />
      <div className="gs-page__scroll">
        <div className="gs-page__container">
          <div className="gs-page__nav-strip">
            <ModuleQuickNav />
          </div>
          <header className="gs-page__header">
            <div className="gs-page__title-group">
              <div className="gs-page__title-row">
                <h1 className="gs-page__title">{title}</h1>
                {sourceMode === "live" ? (
                  <span className="gs-badge gs-badge--low" title="Read-only live Snapshot GraphQL data">
                    LIVE SNAPSHOT
                  </span>
                ) : (
                  <span className="gs-demo-pill" title="Off-chain simulated governance dataset">
                    DEMO DATA
                  </span>
                )}
              </div>
              <p className="gs-page__subtitle">{subtitle}</p>
            </div>
            {actions ? <div className="gs-page__actions">{actions}</div> : null}
          </header>
          {children}
        </div>
      </div>
    </div>
  );
}
