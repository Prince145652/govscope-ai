import type { Theme as IntelligentTheme } from "@openuidev/intelligent-ui-library";
import type { Theme, ThemeProps } from "@openuidev/react-ui";

const OBSIDIAN_PALETTE = [
  "#3B82F6", // Electric Blue
  "#6366F1", // Indigo
  "#06B6D4", // Cyan
  "#10B981", // Emerald
  "#F59E0B", // Amber
  "#A855F7", // Violet
];

export const GOVSCOPE_AGENT_DARK_THEME: Theme = {
  background: "oklch(0.135 0.015 262 / 1)",
  foreground: "oklch(0.175 0.018 262 / 1)",
  popoverBackground: "oklch(0.195 0.02 262 / 1)",
  sunkLight: "oklch(0.98 0.01 255 / 0.025)",
  sunk: "oklch(0.98 0.01 255 / 0.045)",
  sunkDeep: "oklch(0.62 0.19 258 / 0.14)",
  elevatedLight: "oklch(0.98 0.01 255 / 0.05)",
  elevated: "oklch(0.98 0.01 255 / 0.09)",
  elevatedStrong: "oklch(0.98 0.01 255 / 0.16)",
  borderDefault: "oklch(0.75 0.03 255 / 0.12)",
  borderInteractive: "oklch(0.75 0.04 255 / 0.22)",
  borderInteractiveEmphasis: "oklch(0.64 0.2 258 / 0.55)",
  borderAccent: "oklch(0.62 0.2 258 / 0.25)",
  borderAccentEmphasis: "oklch(0.62 0.2 258 / 0.55)",
  interactiveAccentDefault: "oklch(0.61 0.21 260 / 1)",
  interactiveAccentHover: "oklch(0.66 0.2 258 / 1)",
  interactiveAccentPressed: "oklch(0.56 0.21 262 / 1)",
  interactiveAccentDisabled: "oklch(0.61 0.21 260 / 0.35)",
  textBrand: "oklch(0.69 0.18 255 / 1)",
  chatUserResponseBg: "oklch(0.58 0.19 262 / 0.22)",
  defaultChartPalette: OBSIDIAN_PALETTE,
  barChartPalette: OBSIDIAN_PALETTE,
  lineChartPalette: OBSIDIAN_PALETTE,
  areaChartPalette: OBSIDIAN_PALETTE,
  pieChartPalette: OBSIDIAN_PALETTE,
  horizontalBarChartPalette: OBSIDIAN_PALETTE,
};

export const GOVSCOPE_AGENT_LIGHT_THEME: Theme = {
  interactiveAccentDefault: "oklch(0.54 0.22 262 / 1)",
  interactiveAccentHover: "oklch(0.59 0.21 262 / 1)",
  textBrand: "oklch(0.52 0.21 262 / 1)",
  defaultChartPalette: OBSIDIAN_PALETTE,
  barChartPalette: OBSIDIAN_PALETTE,
  lineChartPalette: OBSIDIAN_PALETTE,
  areaChartPalette: OBSIDIAN_PALETTE,
  pieChartPalette: OBSIDIAN_PALETTE,
  horizontalBarChartPalette: OBSIDIAN_PALETTE,
};

export const GOVSCOPE_DARK_THEME: IntelligentTheme = {
  ...GOVSCOPE_AGENT_DARK_THEME,
  intelligentCanvas: "#07090F",
  intelligentSurface: "#111827",
  intelligentSurfaceStrong: "#172033",
  intelligentBorder: "rgba(148, 163, 184, 0.16)",
  intelligentBorderStrong: "rgba(99, 102, 241, 0.38)",
  intelligentInk: "#3B82F6",
  intelligentInkHover: "#60A5FA",
  intelligentChart1: "#3B82F6",
  intelligentChart2: "#6366F1",
  intelligentChart3: "#06B6D4",
  intelligentChart4: "#10B981",
  intelligentChart5: "#F59E0B",
  intelligentChart6: "#A855F7",
};

export const GOVSCOPE_LIGHT_THEME: IntelligentTheme = {
  ...GOVSCOPE_AGENT_LIGHT_THEME,
  intelligentInk: "#2563EB",
  intelligentInkHover: "#1D4ED8",
  intelligentChart1: "#2563EB",
  intelligentChart2: "#4F46E5",
  intelligentChart3: "#0891B2",
  intelligentChart4: "#059669",
  intelligentChart5: "#D97706",
  intelligentChart6: "#9333EA",
};

export function buildAgentThemeProps(mode: "light" | "dark"): ThemeProps {
  return {
    mode,
    darkTheme: GOVSCOPE_AGENT_DARK_THEME,
    lightTheme: GOVSCOPE_AGENT_LIGHT_THEME,
  };
}
