"use client";

import { THEME_MODE_ATTRIBUTE, type ThemeMode } from "@openuidev/react-ui";
import { useCallback, useEffect, useState } from "react";

const STORAGE_KEY = "govscope:theme-mode";

export function useGovScopeThemeMode() {
  const [mode, setMode] = useState<ThemeMode>("dark");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === "light" || saved === "dark") {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setMode(saved);
      }
    } catch {
      // Ignore storage failures.
    }
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute(THEME_MODE_ATTRIBUTE, mode);
    root.style.colorScheme = mode;
  }, [mode]);

  const setPreference = useCallback((next: ThemeMode) => {
    setMode(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage failures.
    }
  }, []);

  return { mode, setPreference };
}
