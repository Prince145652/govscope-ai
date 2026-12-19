"use client";

import { createContext, useContext, type ReactNode } from "react";

export type GovernanceModuleRoute = "treasury" | "proposals" | "analyzer" | "delegates";

export interface GovernanceModuleItem {
  id: "copilot" | GovernanceModuleRoute;
  path: GovernanceModuleRoute | undefined;
  label: string;
  fullLabel: string;
}

export const GOVERNANCE_MODULES: ReadonlyArray<GovernanceModuleItem> = [
  {
    id: "copilot",
    path: undefined,
    label: "AI Governance Copilot",
    fullLabel: "AI Governance Copilot",
  },
  {
    id: "treasury",
    path: "treasury",
    label: "Treasury",
    fullLabel: "Treasury Dashboard",
  },
  {
    id: "proposals",
    path: "proposals",
    label: "Proposals",
    fullLabel: "Proposal Explorer",
  },
  {
    id: "analyzer",
    path: "analyzer",
    label: "AI Analyzer",
    fullLabel: "AI Proposal Analyzer",
  },
  {
    id: "delegates",
    path: "delegates",
    label: "Delegates",
    fullLabel: "Delegate Explorer",
  },
];

interface GovernanceNavContextValue {
  activePath: string | undefined;
  onNavigate: (path: string | undefined) => void;
}

const GovernanceNavContext = createContext<GovernanceNavContextValue | null>(null);

export function GovernanceNavProvider({
  activePath,
  onNavigate,
  children,
}: GovernanceNavContextValue & { children?: ReactNode }) {
  return (
    <GovernanceNavContext.Provider value={{ activePath, onNavigate }}>
      {children}
    </GovernanceNavContext.Provider>
  );
}

export function ModuleQuickNav({
  activePath: activePathProp,
  onNavigate: onNavigateProp,
}: {
  activePath?: string | undefined;
  onNavigate?: (path: string | undefined) => void;
}) {
  const ctx = useContext(GovernanceNavContext);
  const activePath = onNavigateProp ? activePathProp : ctx?.activePath;
  const onNavigate = onNavigateProp ?? ctx?.onNavigate;

  if (!onNavigate) return null;

  return (
    <nav className="gs-header-quick-nav" aria-label="GovScope module navigation">
      {GOVERNANCE_MODULES.map((mod) => {
        const isActive = mod.path === undefined ? !activePath : activePath === mod.path;
        return (
          <button
            key={mod.id}
            type="button"
            className={`gs-nav-chip ${isActive ? "is-active" : ""}`}
            aria-current={isActive ? "page" : undefined}
            title={mod.fullLabel}
            onClick={() => onNavigate(mod.path)}
          >
            {mod.label}
          </button>
        );
      })}
    </nav>
  );
}
