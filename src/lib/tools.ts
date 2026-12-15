import { openui } from "@/lib/openui";
import { governanceTools } from "@/lib/tools/governance";

export const appTools = {
  ...governanceTools,
  ...openui.search.tools(),
} as const;

export const appToolNames = new Set(Object.keys(appTools));
