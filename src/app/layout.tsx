import type { Metadata } from "next";
import Script from "next/script";
import { ToastProvider } from "@/components/common/toast-provider";
import "./globals.css";

export const metadata: Metadata = {
  title: "Mahavir Shree International | Operations Workspace",
  description: "Department work, role-based access and cross-team requests for Mahavir Shree International.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <Script id="msi-system-theme" strategy="beforeInteractive">{`(() => { try { const saved = window.localStorage.getItem("msi-theme"); const dark = saved === "dark" || (saved !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches); document.documentElement.dataset.theme = dark ? "dark" : "light"; } catch { document.documentElement.dataset.theme = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"; } })();`}</Script>
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
