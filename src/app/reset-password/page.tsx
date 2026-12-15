"use client";
import { FormEvent, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { Suspense } from "react";
import { OtpCodeInput } from "@/components/common/otp-code-input";
import { PageTransitionLoader } from "@/components/common/page-transition-loader";
import { useSystemTheme } from "@/lib/use-system-theme";

export default function ResetPasswordPage() { return <Suspense fallback={<main className="grid min-h-screen place-items-center bg-msi-canvas text-sm text-slate-500">Loading password reset…</main>}><ResetPasswordForm/></Suspense>; }
function ResetPasswordForm() {
  const theme = useSystemTheme();
  const params = useSearchParams(); const router = useRouter(); const token = params.get("token") || "";
  const [error, setError] = useState(""); const [done, setDone] = useState(false); const [busy, setBusy] = useState(false); const [code, setCode] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); const data = new FormData(event.currentTarget); const password = String(data.get("password") || "");
    if (password !== data.get("confirm")) { setError("Passwords do not match."); setBusy(false); return; }
    try { const response = await fetch("/api/auth/reset-password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, password, code }) }); const result = await response.json(); if (!response.ok) throw new Error(result.error); setDone(true); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Password reset failed."); } finally { setBusy(false); }
  }
  return <main data-theme={theme} className="grid min-h-screen place-items-center bg-white px-4"><PageTransitionLoader key="password-reset"/><section className="surface w-full max-w-md p-7"><img src={theme === "dark" ? "/brand/variation-2b.png" : "/brand/variation-2a.png"} alt="Mahavir Shree International" className="mx-auto mb-6 h-auto w-full max-w-xs"/><h1 className="text-xl font-semibold">Reset your password</h1>{done ? <div><p className="mt-3 text-sm text-emerald-700">Password updated. You can now sign in.</p><button className="btn-primary mt-5 w-full" onClick={() => router.push("/login")}>Return to sign in</button></div> : <form onSubmit={submit} className="mt-4 space-y-3"><p className="text-xs text-slate-500">Verify with your Authenticator, then choose a password with at least 12 characters.</p><OtpCodeInput value={code} onChange={setCode} label="Password reset Authenticator code"/><input className="field" name="password" type="password" minLength={12} maxLength={200} autoComplete="new-password" placeholder="New password" required/><input className="field" name="confirm" type="password" minLength={12} maxLength={200} autoComplete="new-password" placeholder="Confirm password" required/>{error && <p role="alert" className="text-xs text-rose-700">{error}</p>}<button disabled={busy || !token || code.length !== 6} className="btn-primary w-full">{busy ? "Updating…" : "Verify and update password"}</button></form>}</section></main>;
}
