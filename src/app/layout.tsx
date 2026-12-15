import type { Metadata } from "next";
import Script from "next/script";
import "./globals.css";

export const metadata: Metadata = {
  title: "Mahavir Shree International | Operations Workspace",
  description: "Department work, role-based access and cross-team requests for Mahavir Shree International.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" suppressHydrationWarning><body><Script id="msi-system-theme" strategy="beforeInteractive">{`(() => { const dark = window.matchMedia("(prefers-color-scheme: dark)").matches; document.documentElement.dataset.theme = dark ? "dark" : "light"; })();`}</Script>{children}</body></html>;
}
