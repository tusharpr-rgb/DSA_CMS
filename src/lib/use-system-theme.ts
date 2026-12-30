"use client";

import { useEffect, useState } from "react";

export type SystemTheme = "light" | "dark";

const STORAGE_KEY = "msi-theme";

function readPreferredTheme(): SystemTheme {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === "light" || saved === "dark") return saved;
  } catch { /* ignore storage errors */ }
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/** Follow the user's saved theme override when set, otherwise track the OS appearance setting live. */
export function useSystemTheme(): SystemTheme {
  const [theme, setTheme] = useState<SystemTheme>("light");

  useEffect(() => {
    const preference = window.matchMedia("(prefers-color-scheme: dark)");
    const syncTheme = () => {
      const nextTheme = readPreferredTheme();
      document.documentElement.dataset.theme = nextTheme;
      setTheme(nextTheme);
    };
    const handleCustom = (event: Event) => {
      const next = (event as CustomEvent<SystemTheme>).detail;
      if (next === "light" || next === "dark") {
        document.documentElement.dataset.theme = next;
        setTheme(next);
      } else {
        syncTheme();
      }
    };
    syncTheme();
    preference.addEventListener("change", syncTheme);
    window.addEventListener("msi:theme-change", handleCustom);
    window.addEventListener("storage", syncTheme);
    return () => {
      preference.removeEventListener("change", syncTheme);
      window.removeEventListener("msi:theme-change", handleCustom);
      window.removeEventListener("storage", syncTheme);
    };
  }, []);

  return theme;
}
