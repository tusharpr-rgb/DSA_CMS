"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowRight, Eye, EyeOff, KeyRound, ShieldCheck, X } from "lucide-react";
import { PageTransitionLoader } from "@/components/common/page-transition-loader";
import { companyEmailHint, isCompanyEmailAllowed } from "@/lib/company-email";
import { useSystemTheme } from "@/lib/use-system-theme";

type AuthFlow = "google" | "forgot-email" | "reset-done" | null;

export default function LoginPage() {
  const router = useRouter();
  const theme = useSystemTheme();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [flow, setFlow] = useState<AuthFlow>(null);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      if (!isCompanyEmailAllowed(email)) throw new Error(companyEmailHint);
      const response = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password, rememberMe: true }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Sign in failed.");
      router.replace("/"); router.refresh();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Sign in failed. Please try again."); }
    finally { setBusy(false); }
  }

  async function startPasswordReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const response = await fetch("/api/auth/forgot-password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Password reset is unavailable.");
      setFlow("reset-done");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Password reset is unavailable."); }
    finally { setBusy(false); }
  }

  function closeFlow() { setFlow(null); setError(""); }

  return <main data-theme={theme} className="grid min-h-screen place-items-center bg-white px-4 py-8"><PageTransitionLoader key="login"/>
    <section className="w-full max-w-[460px] bg-white px-6 py-7 sm:px-10 sm:py-9">
      <div className="mx-auto w-full max-w-sm">
        <div role="img" aria-label="Mahavir Shree International" className="mb-7 flex items-center gap-3">
          <img src={theme === "dark" ? "/brand/variation-2b.png" : "/brand/mark.png"} alt="" className={`h-12 w-12 shrink-0 ${theme === "dark" ? "object-cover object-left" : "object-contain"}`}/>
          <span className="text-left text-[17px] font-bold leading-5 tracking-tight text-slate-900">Mahavir Shree International</span>
        </div>
        <div className="text-[10px] font-semibold uppercase tracking-[.18em] text-msi-red">Secure enterprise sign in</div>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">Welcome back</h1>
        <p className="mt-2 text-sm leading-6 text-slate-500">Sign in with your MSI company account.</p>

        <div className="mt-6">
          <button type="button" onClick={() => { setError(""); setFlow("google"); }} disabled={busy} className="flex h-11 w-full items-center justify-center gap-3 border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50">
            <svg className="h-4 w-4" viewBox="0 0 24 24"><path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.66-5.17 3.66-9.17z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.13 0-5.78-2.11-6.73-4.96H1.19v3.15C3.17 21.36 7.23 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.24c-.25-.72-.38-1.49-.38-2.24s.13-1.52.38-2.24V6.6H1.19C.43 8.13 0 9.87 0 12s.43 3.87 1.19 5.4l4.08-3.16z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.23 0 3.17 2.64 1.19 6.6l4.08 3.15c.95-2.85 3.6-4.96 6.73-4.96z"/></svg>
            <span>Sign in with Google</span>
          </button>
        </div>

        <div className="relative my-6"><div className="absolute inset-0 flex items-center"><div className="w-full border-t border-slate-200"/></div><div className="relative flex justify-center text-xs uppercase"><span className="bg-white px-2 text-[10px] text-slate-400">Or corporate credentials</span></div></div>

        <form className="space-y-4" onSubmit={signIn}>
          <div><label htmlFor="email" className="field-label">Company email</label><input id="email" className="field" type="email" name="email" autoComplete="username" value={email} onChange={(event) => { setEmail(event.target.value); setError(""); }} required/></div>
          <div><label htmlFor="password" className="field-label">Password</label><div className="relative"><input id="password" className="field pr-10" type={showPassword ? "text" : "password"} name="password" autoComplete="current-password" value={password} onChange={(event) => { setPassword(event.target.value); setError(""); }} required/><button type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword(!showPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400">{showPassword ? <EyeOff size={16}/> : <Eye size={16}/>}</button></div></div>
          <div className="flex justify-end text-[11px]"><button type="button" onClick={() => { setError(""); setFlow("forgot-email"); }} className="font-medium text-msi-red hover:underline">Forgot password?</button></div>
          <button disabled={busy} className="btn-primary h-11 w-full">{busy ? "Signing in…" : <>Sign in <ArrowRight size={15}/></>}</button>
        </form>

        <div className="mt-6 border-t border-slate-100 pt-5">
          <details className="text-xs">
            <summary className="cursor-pointer font-semibold text-msi-red hover:underline">🧪 Quick Demo Accounts</summary>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button type="button" onClick={() => { setEmail("admin@msi.com.np"); setPassword(""); }} className="border border-slate-200 bg-slate-50 p-2 text-left text-[11px] font-medium text-slate-800 hover:bg-slate-100"><div className="font-semibold text-msi-red">👑 Super Admin</div><div className="truncate text-[10px] text-slate-500">Demo administrator</div></button>
              <button type="button" onClick={() => { setEmail("demo.hr.head@msi.com.np"); setPassword(""); }} className="border border-slate-200 bg-slate-50 p-2 text-left text-[11px] font-medium text-slate-800 hover:bg-slate-100"><div className="font-semibold">👥 HR & Admin</div><div className="truncate text-[10px] text-slate-500">HRA Head</div></button>
              <button type="button" onClick={() => { setEmail("demo.fin.head@msi.com.np"); setPassword(""); }} className="border border-slate-200 bg-slate-50 p-2 text-left text-[11px] font-medium text-slate-800 hover:bg-slate-100"><div className="font-semibold">💰 Finance</div><div className="truncate text-[10px] text-slate-500">FIN Head</div></button>
              <button type="button" onClick={() => { setEmail("demo.eng.head@msi.com.np"); setPassword(""); }} className="border border-slate-200 bg-slate-50 p-2 text-left text-[11px] font-medium text-slate-800 hover:bg-slate-100"><div className="font-semibold">⚙️ Engineering</div><div className="truncate text-[10px] text-slate-500">ENG Head</div></button>
              <button type="button" onClick={() => { setEmail("demo.prj.head@msi.com.np"); setPassword(""); }} className="border border-slate-200 bg-slate-50 p-2 text-left text-[11px] font-medium text-slate-800 hover:bg-slate-100"><div className="font-semibold">🏗️ Projects</div><div className="truncate text-[10px] text-slate-500">PRJ Head</div></button>
              <button type="button" onClick={() => { setEmail("demo.scm.head@msi.com.np"); setPassword(""); }} className="border border-slate-200 bg-slate-50 p-2 text-left text-[11px] font-medium text-slate-800 hover:bg-slate-100"><div className="font-semibold">📦 Supply Chain</div><div className="truncate text-[10px] text-slate-500">SCM Head</div></button>
              <button type="button" onClick={() => { setEmail("demo.bdc.head@msi.com.np"); setPassword(""); }} className="border border-slate-200 bg-slate-50 p-2 text-left text-[11px] font-medium text-slate-800 hover:bg-slate-100"><div className="font-semibold">🚀 Business Dev</div><div className="truncate text-[10px] text-slate-500">BDC Head</div></button>
              <button type="button" onClick={() => { setEmail("demo.pmo.head@msi.com.np"); setPassword(""); }} className="border border-slate-200 bg-slate-50 p-2 text-left text-[11px] font-medium text-slate-800 hover:bg-slate-100"><div className="font-semibold">📊 PMO</div><div className="truncate text-[10px] text-slate-500">PMO Head</div></button>
              <button type="button" onClick={() => { setEmail("demo.leg.head@msi.com.np"); setPassword(""); }} className="border border-slate-200 bg-slate-50 p-2 text-left text-[11px] font-medium text-slate-800 hover:bg-slate-100"><div className="font-semibold">⚖️ Legal</div><div className="truncate text-[10px] text-slate-500">LEG Head</div></button>
              <button type="button" onClick={() => { setEmail("demo.svc.head@msi.com.np"); setPassword(""); }} className="border border-slate-200 bg-slate-50 p-2 text-left text-[11px] font-medium text-slate-800 hover:bg-slate-100"><div className="font-semibold">🛠️ Service</div><div className="truncate text-[10px] text-slate-500">SVC Head</div></button>
            </div>
            <p className="mt-2 text-[10px] text-slate-400">Demo accounts use the password configured in your local environment.</p>
          </details>
        </div>
      </div>
    </section>

    {flow && <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/35 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeFlow(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="auth-dialog-title" className="relative w-full max-w-[460px] border border-slate-200 bg-white p-6 shadow-2xl sm:p-8">
        <button type="button" aria-label="Close" onClick={closeFlow} className="absolute right-4 top-4 grid h-8 w-8 place-items-center text-slate-400 hover:bg-slate-50"><X size={16}/></button>
        {flow === "google" && <div className="space-y-4">
          <div className="flex items-center gap-3 border-b border-slate-100 pb-3">
            <svg className="h-6 w-6" viewBox="0 0 24 24"><path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.66-5.17 3.66-9.17z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.13 0-5.78-2.11-6.73-4.96H1.19v3.15C3.17 21.36 7.23 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.24c-.25-.72-.38-1.49-.38-2.24s.13-1.52.38-2.24V6.6H1.19C.43 8.13 0 9.87 0 12s.43 3.87 1.19 5.4l4.08-3.16z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.23 0 3.17 2.64 1.19 6.6l4.08 3.15c.95-2.85 3.6-4.96 6.73-4.96z"/></svg>
            <div><h2 id="auth-dialog-title" className="text-base font-semibold text-slate-900">Sign in with Google</h2><p className="text-[11px] text-slate-500">This sign-in option is not configured.</p></div>
          </div>
          <p className="text-sm text-slate-500">Google Workspace sign-in is not configured. Use your company account instead.</p>
        </div>}
        {flow === "forgot-email" && <form onSubmit={startPasswordReset} className="space-y-4">
          <span className="grid h-10 w-10 place-items-center bg-rose-50 text-msi-red"><KeyRound size={19}/></span><div><h2 id="auth-dialog-title" className="text-lg font-semibold text-slate-900">Reset your password</h2><p className="mt-1 text-xs leading-5 text-slate-500">Enter your company email to receive reset instructions.</p></div>
          <div><label className="field-label" htmlFor="reset-email">Company email</label><input id="reset-email" type="email" className="field" value={email} onChange={(event) => setEmail(event.target.value)} required/></div><button disabled={busy} className="btn-primary w-full">{busy ? "Sending…" : "Send reset instructions"}</button>
        </form>}
        {flow === "reset-done" && <div className="space-y-4 text-center"><span className="mx-auto grid h-10 w-10 place-items-center bg-emerald-50 text-emerald-700"><ShieldCheck size={20}/></span><h2 id="auth-dialog-title" className="text-lg font-semibold text-slate-900">Reset instructions sent</h2><p className="text-xs leading-5 text-slate-500">If your account exists, password reset instructions have been sent to your email.</p><button type="button" onClick={() => { setFlow(null); setError(""); }} className="btn-primary w-full">Return to sign in</button></div>}
      </section>
    </div>}
    {error && <div role="alert" className="fixed right-4 top-4 z-[80] flex w-[min(380px,calc(100vw-2rem))] items-start gap-3 border border-rose-200 bg-white px-4 py-3 text-sm text-rose-700 shadow-lg" aria-live="assertive">
      <AlertCircle size={17} className="mt-0.5 shrink-0"/>
      <p className="min-w-0 flex-1 leading-5">{error}</p>
      <button type="button" aria-label="Dismiss error" onClick={() => setError("")} className="-mr-1 -mt-1 grid h-7 w-7 shrink-0 place-items-center text-rose-500 hover:bg-rose-50"><X size={15}/></button>
    </div>}
  </main>;
}
