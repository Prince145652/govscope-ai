"use client";

import { DelegateExplorer } from "@/components/governance/delegate-explorer";
import { ProposalAnalyzer } from "@/components/governance/proposal-analyzer";
import { ProposalExplorer } from "@/components/governance/proposal-explorer";
import { TreasuryDashboard } from "@/components/governance/treasury-dashboard";
import { GovScopeWordmark } from "@/components/govscope-wordmark";
import {
  BrainScanIcon,
  DelegatesIcon,
  ProposalsIcon,
  SparklesIcon,
  VaultIcon,
} from "@/components/icons";
import { useGovScopeThemeMode } from "@/hooks/use-govscope-theme";
import { usePersistedModel } from "@/hooks/use-persisted-model";
import type { Proposal } from "@/lib/dao-types";
import { MODEL_OPTIONS } from "@/lib/models";
import { GOVSCOPE_LOGO, STARTERS } from "@/lib/starters";
import {
  buildAgentThemeProps,
  GOVSCOPE_DARK_THEME,
  GOVSCOPE_LIGHT_THEME,
} from "@/lib/theme";
import { library, ThemeProvider } from "@openuidev/intelligent-ui-library";
import Image from "next/image";
import {
  AgentInterface,
  fetchLLM,
  ModelSwitcher,
  useOpenuiCloudStorage,
  useThread,
  useThreadList,
  vercelAIAdapter,
  vercelAIMessageFormat,
} from "@openuidev/react-ui";
import { useCallback, useMemo, useState, type ReactNode } from "react";

type RouteChildProps = {
  children: (askAi: (prompt: string) => void) => ReactNode;
  onNavigateToChat: () => void;
};

/**
 * Lives inside <AgentInterface> so it can invoke ChatProvider's thread store
 * to launch fresh AI-generated OpenUI sessions from any governance screen.
 */
function GovernanceChatBridge({ children, onNavigateToChat }: RouteChildProps) {
  const processMessage = useThread((s) => s.processMessage);
  const switchToNewThread = useThreadList((s) => s.switchToNewThread);

  const askAi = useCallback(
    (prompt: string) => {
      switchToNewThread();
      onNavigateToChat();
      void processMessage({ role: "user", content: prompt });
    },
    [onNavigateToChat, processMessage, switchToNewThread],
  );

  return <>{children(askAi)}</>;
}

export default function CloudChat() {
  const { setPreference, mode } = useGovScopeThemeMode();
  const [selectedModel, setSelectedModel] = usePersistedModel();
  const [activePath, setActivePath] = useState<string | undefined>(undefined);
  const [analyzerProposalId, setAnalyzerProposalId] = useState<string>("gip-105");
  const [analyzerAutoRunKey, setAnalyzerAutoRunKey] = useState<number>(0);

  const llm = useMemo(
    () =>
      fetchLLM({
        url: "/api/chat",
        streamAdapter: vercelAIAdapter(),
        messageFormat: vercelAIMessageFormat,
        body: { model: selectedModel },
      }),
    [selectedModel],
  );

  const storage = useOpenuiCloudStorage({
    token: "/api/frontend-token",
    apiBaseUrl: "https://api.thesys.dev",
    features: { artifact: false },
  });

  const agentTheme = useMemo(() => buildAgentThemeProps(mode), [mode]);

  const handleAnalyzeProposal = useCallback((proposalId: string) => {
    setAnalyzerProposalId(proposalId);
    setAnalyzerAutoRunKey((k) => k + 1);
    setActivePath("analyzer");
  }, []);

  const welcomeLogo = (
    <div className="gs-welcome-emblem">
      <Image src={GOVSCOPE_LOGO} alt="GovScope AI" width={58} height={58} loading="eager" />
      <span className="gs-demo-pill">AetherDAO · DEMO DATA</span>
    </div>
  );

  return (
    <ThemeProvider
      mode={mode}
      darkTheme={GOVSCOPE_DARK_THEME}
      lightTheme={GOVSCOPE_LIGHT_THEME}
    >
      <AgentInterface
        storage={storage}
        llm={llm}
        componentLibrary={library}
        logoUrl={GOVSCOPE_LOGO}
        agentName="GovScope AI"
        theme={agentTheme}
        starters={STARTERS}
        path={activePath}
        onNavigate={setActivePath}
      >
        <AgentInterface.Sidebar>
          <div className="openui-agent-sidebar-actions">
            <AgentInterface.SidebarHeader agentName={<GovScopeWordmark />} />
            <div className="openui-agent-sidebar-primary-actions">
              <AgentInterface.NewChatButton />
              <AgentInterface.HistoryButton />
              <AgentInterface.SidebarItem
                icon={<SparklesIcon />}
                selected={activePath === undefined}
                onClick={() => setActivePath(undefined)}
              >
                AI Governance Copilot
              </AgentInterface.SidebarItem>
              <AgentInterface.SidebarItem icon={<VaultIcon />} path="treasury">
                Treasury Dashboard
              </AgentInterface.SidebarItem>
              <AgentInterface.SidebarItem icon={<ProposalsIcon />} path="proposals">
                Proposal Explorer
              </AgentInterface.SidebarItem>
              <AgentInterface.SidebarItem icon={<BrainScanIcon />} path="analyzer">
                AI Proposal Analyzer
              </AgentInterface.SidebarItem>
              <AgentInterface.SidebarItem icon={<DelegatesIcon />} path="delegates">
                Delegate Explorer
              </AgentInterface.SidebarItem>
            </div>
          </div>
          <AgentInterface.SidebarSeparator />
          <AgentInterface.SidebarContent>
            <AgentInterface.ThreadList />
          </AgentInterface.SidebarContent>
          <AgentInterface.SidebarFooter>
            <div className="gs-sidebar-footer-row">
              <AgentInterface.ThemeModeToggle mode={mode} onModeChange={setPreference} />
              <span className="gs-sidebar-demo-note">DEMO DATA · OFF-CHAIN</span>
            </div>
          </AgentInterface.SidebarFooter>
        </AgentInterface.Sidebar>

        <AgentInterface.MobileHeader
          agentName="GovScope AI"
          logo={
            <ModelSwitcher
              models={MODEL_OPTIONS}
              value={selectedModel}
              onValueChange={setSelectedModel}
            />
          }
        />

        <AgentInterface.ThreadHeader
          showChatTitle={false}
          start={
            <div className="gs-thread-header-start">
              <ModelSwitcher
                models={MODEL_OPTIONS}
                value={selectedModel}
                onValueChange={setSelectedModel}
              />
              <span className="gs-demo-pill gs-hide-sm">DEMO DATA</span>
            </div>
          }
          end={
            <div className="gs-header-quick-nav">
              <button
                type="button"
                className="gs-nav-chip"
                onClick={() => setActivePath("treasury")}
              >
                Treasury
              </button>
              <button
                type="button"
                className="gs-nav-chip"
                onClick={() => setActivePath("proposals")}
              >
                Proposals
              </button>
              <button
                type="button"
                className="gs-nav-chip"
                onClick={() => setActivePath("analyzer")}
              >
                AI Analyzer
              </button>
              <button
                type="button"
                className="gs-nav-chip"
                onClick={() => setActivePath("delegates")}
              >
                Delegates
              </button>
            </div>
          }
        />

        <AgentInterface.Welcome
          image={welcomeLogo}
          title="Ask your DAO. Get the interface you need."
          description="Query AetherDAO's treasury runway, proposal risks, quorum simulations, and delegate voting power — rendered live as interactive OpenUI interfaces."
          starterVariant="card"
          glowAnimation
        />

        <AgentInterface.Route path="treasury">
          <GovernanceChatBridge onNavigateToChat={() => setActivePath(undefined)}>
            {(askAi) => <TreasuryDashboard onAskAi={askAi} />}
          </GovernanceChatBridge>
        </AgentInterface.Route>

        <AgentInterface.Route path="proposals">
          <GovernanceChatBridge onNavigateToChat={() => setActivePath(undefined)}>
            {(askAi) => (
              <ProposalExplorer
                onAnalyzeProposal={handleAnalyzeProposal}
                onDiscussProposal={(proposal: Proposal) =>
                  askAi(
                    `Analyze ${proposal.code} ("${proposal.title}"): compare its pros, cons, financial impact, risk factors, and top delegate votes.`,
                  )
                }
              />
            )}
          </GovernanceChatBridge>
        </AgentInterface.Route>

        <AgentInterface.Route path="analyzer">
          <GovernanceChatBridge onNavigateToChat={() => setActivePath(undefined)}>
            {(askAi) => (
              <ProposalAnalyzer
                selectedProposalId={analyzerProposalId}
                onSelectProposalId={setAnalyzerProposalId}
                autoRunKey={analyzerAutoRunKey}
                selectedModel={selectedModel}
                onSelectModel={setSelectedModel}
                mode={mode}
                onAskInChat={askAi}
              />
            )}
          </GovernanceChatBridge>
        </AgentInterface.Route>

        <AgentInterface.Route path="delegates">
          <GovernanceChatBridge onNavigateToChat={() => setActivePath(undefined)}>
            {(askAi) => <DelegateExplorer onAskAi={askAi} />}
          </GovernanceChatBridge>
        </AgentInterface.Route>
      </AgentInterface>
    </ThemeProvider>
  );
}
