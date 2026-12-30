"use client";

import { Moon, Sun } from "lucide-react";
import { useSystemTheme } from "@/lib/use-system-theme";

export function ThemeToggle({ className = "" }: { className?: string }) {
  const { theme, toggle } = {
    theme: useSystemTheme(),
    toggle: () => {
      const current = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
      const next = current === "dark" ? "light" : "dark";
      document.documentElement.dataset.theme = next;
      try { window.localStorage.setItem("msi-theme", next); } catch { /* ignore */ }
      window.dispatchEvent(new CustomEvent("msi:theme-change", { detail: next }));
    },
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
      title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
      aria-pressed={theme === "dark"}
      className={`theme-toggle grid h-9 w-9 place-items-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-msi-red/40 active:scale-95 ${className}`}
    >
      {theme === "dark" ? <Sun size={15} className="text-amber-400 transition-transform duration-200 hover:rotate-12" /> : <Moon size={15} className="transition-transform duration-200 hover:-rotate-12" />}
    </button>
  );
}
