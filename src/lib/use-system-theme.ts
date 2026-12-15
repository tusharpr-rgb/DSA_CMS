"use client";

import { useEffect, useState } from "react";

export type SystemTheme = "light" | "dark";

/** Follow the computer's appearance setting, including changes made while the app is open. */
export function useSystemTheme(): SystemTheme {
  const [theme, setTheme] = useState<SystemTheme>("light");

  useEffect(() => {
    const preference = window.matchMedia("(prefers-color-scheme: dark)");
    const syncTheme = () => {
      const nextTheme = preference.matches ? "dark" : "light";
      document.documentElement.dataset.theme = nextTheme;
      setTheme(nextTheme);
    };
    syncTheme();
    preference.addEventListener("change", syncTheme);
    return () => preference.removeEventListener("change", syncTheme);
  }, []);

  return theme;
}
