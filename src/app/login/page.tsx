"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Eye, EyeOff, KeyRound, ShieldCheck, X } from "lucide-react";
import { OtpCodeInput } from "@/components/common/otp-code-input";
import { BrandLogo } from "@/components/common/brand-logo";
import { ThemeToggle } from "@/components/common/theme-toggle";
import { useToast } from "@/components/common/toast-provider";

type AuthStep = "credentials" | "verify" | "setup" | "setup-code";

export default function LoginPage() {
  const router = useRouter();
  const toast = useToast();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [secret, setSecret] = useState("");
  const [step, setStep] = useState<AuthStep>("credentials");
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [qrError, setQrError] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [resetCode, setResetCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordResetDone, setPasswordResetDone] = useState(false);

  async function loadMfaState(nextStep: "verify" | "setup") {
    setStep(nextStep);
    setQrError(false);
    try {
      const response = await fetch("/api/auth/mfa/status", { cache: "no-store" });
      const result = await response.json() as { error?: string; enrollmentRequired?: boolean; secret?: string | null; email?: string };
      if (!response.ok) throw new Error(result.error || "Authenticator setup could not be loaded.");
      setStep(result.enrollmentRequired ? "setup" : "verify");
      setSecret(result.secret || "");
      if (result.email) setEmail(result.email);
    } catch (reason) {
      setStep(nextStep);
      toast.push(reason instanceof Error ? reason.message : "Authenticator verification could not be loaded.", "error");
    }
  }

  useEffect(() => {
    const reason = new URLSearchParams(window.location.search).get("google");
    if (!reason) return;
    if (reason === "verify" || reason === "setup") {
      void loadMfaState(reason);
      window.history.replaceState({}, "", "/login");
      return;
    }
    const messages: Record<string, string> = {
      unconfigured: "Google sign-in needs OAuth credentials in .env.local and a matching callback URL in Google Cloud Console.",
      soon: "Google sign-in needs OAuth credentials in .env.local.",
      noaccount: "This Google account is not linked to an active MSI user. Ask your administrator to create your account.",
      domain: "Use your MSI company Google account to sign in.",
      cancelled: "Google sign-in was cancelled.",
      state: "Google sign-in session expired. Please try again.",
      unverified: "Google could not verify this email address.",
    };
    toast.push(messages[reason] || "Google sign-in could not be completed. Please try again.", "error");
    window.history.replaceState({}, "", "/login");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!forgotOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeForgot();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [forgotOpen]);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    try {
      const response = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password, rememberMe: true }) });
      const result = await response.json() as { error?: string; mfaRequired?: boolean; enrollmentRequired?: boolean };
      if (!response.ok) throw new Error(result.error || "Sign in failed.");
      if (result.enrollmentRequired) { await loadMfaState("setup"); return; }
      if (result.mfaRequired) { await loadMfaState("verify"); return; }
      toast.push("Signed in successfully.", "success", 2500);
      router.replace("/");
      router.refresh();
    } catch (reason) {
      toast.push(reason instanceof Error ? reason.message : "Sign in failed. Please try again.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function finishAuthenticator(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    try {
      const endpoint = step === "setup-code" ? "/api/auth/mfa/enroll" : "/api/auth/mfa/verify";
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "Authenticator verification failed.");
      toast.push("Verification complete. Opening workspace…", "success", 2500);
      router.replace("/");
      router.refresh();
    } catch (reason) {
      toast.push(reason instanceof Error ? reason.message : "Authenticator verification failed.", "error");
    } finally {
      setBusy(false);
    }
  }

  function continueAuthenticatorSetup() {
    setCode("");
    setStep("setup-code");
  }

  async function startPasswordReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    try {
      const response = await fetch("/api/auth/forgot-password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) });
      const result = await response.json() as { message?: string; error?: string };
      if (!response.ok) throw new Error(result.message || result.error || "Password reset is unavailable.");
      setResetSent(true);
      toast.push("Verification ready. Enter your Authenticator code.", "success");
    } catch (reason) {
      toast.push(reason instanceof Error ? reason.message : "Password reset is unavailable.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function completePasswordReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    if (newPassword.length < 12 || newPassword !== confirmPassword) {
      toast.push(newPassword.length < 12 ? "Choose a password with at least 12 characters." : "Passwords do not match.", "error");
      setBusy(false);
      return;
    }
    try {
      const response = await fetch("/api/auth/forgot-password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, code: resetCode, newPassword }) });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "Password reset failed.");
      setPasswordResetDone(true);
      toast.push("Password updated successfully. You can now sign in.", "success");
    } catch (reason) {
      toast.push(reason instanceof Error ? reason.message : "Password reset failed.", "error");
    } finally {
      setBusy(false);
    }
  }

  function closeForgot() {
    setForgotOpen(false);
    setResetSent(false);
    setPasswordResetDone(false);
    setResetCode("");
    setNewPassword("");
    setConfirmPassword("");
  }

  return (
    <main className="msi-auth-bg relative grid min-h-screen place-items-center px-4 py-6">
      <div className="absolute right-4 top-4 z-10">
        <ThemeToggle className="surface border border-slate-200 bg-white/90" />
      </div>

      <section className="surface anim-modal-in relative w-full max-w-[388px] overflow-hidden shadow-xl">
        <div className="h-[2.5px] w-full bg-[#E21521]" />
        <div className="px-6 py-6 sm:px-7 sm:py-6">
          <div className="mb-5 flex items-center justify-between">
            <BrandLogo variant="lockup" markClassName="h-9 w-9" compact />
          </div>

          {step === "credentials" ? (
            <div className="anim-fade-up">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-msi-red">Enterprise sign in</p>
              <h1 className="mt-1 text-xl font-semibold tracking-tight text-slate-900">Welcome back</h1>
              <p className="mt-1 text-xs leading-5 text-slate-500">Sign in with your MSI company account.</p>

              <button
                type="button"
                onClick={() => window.location.assign("/api/auth/google/start")}
                disabled={busy}
                className="mt-4 flex h-9 w-full items-center justify-center gap-2.5 border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 shadow-sm hover:border-slate-400 hover:bg-slate-50 disabled:opacity-50"
              >
                <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.66-5.17 3.66-9.17z" />
                  <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.13 0-5.78-2.11-6.73-4.96H1.19v3.15C3.17 21.36 7.23 24 12 24z" />
                  <path fill="#FBBC05" d="M5.27 14.24c-.25-.72-.38-1.49-.38-2.24s.13-1.52.38-2.24V6.6H1.19C.43 8.13 0 9.87 0 12s.43 3.87 1.19 5.4l4.08-3.16z" />
                  <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.23 0 3.17 2.64 1.19 6.6l4.08 3.15c.95-2.85 3.6-4.96 6.73-4.96z" />
                </svg>
                <span>Continue with Google</span>
              </button>

              <div className="relative my-4">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-200" />
                </div>
                <div className="relative flex justify-center">
                  <span className="bg-white px-2 text-[9px] font-medium uppercase tracking-[0.14em] text-slate-400">Or corporate credentials</span>
                </div>
              </div>

              <form className="space-y-3" onSubmit={signIn}>
                <div>
                  <label htmlFor="email" className="field-label">Company email</label>
                  <input id="email" className="field h-9 text-[13px]" type="email" name="email" autoComplete="username" placeholder="name@msi.com.np" value={email} onChange={(event) => setEmail(event.target.value)} required />
                </div>
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label htmlFor="password" className="field-label !mb-0">Password</label>
                    <button type="button" onClick={() => { setResetSent(false); setPasswordResetDone(false); setForgotOpen(true); }} className="text-[11px] font-medium text-msi-red hover:underline">Forgot password?</button>
                  </div>
                  <div className="relative">
                    <input id="password" className="field h-9 pr-9 text-[13px]" type={showPassword ? "text" : "password"} name="password" autoComplete="current-password" placeholder="Enter your password" value={password} onChange={(event) => setPassword(event.target.value)} required />
                    <button type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword(!showPassword)} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700">
                      {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>
                <button disabled={busy} className="btn-primary mt-1 h-9 w-full text-[13px]">
                  {busy ? "Signing in…" : <>Sign in <ArrowRight size={14} /></>}
                </button>
              </form>

              <p className="mt-4 border-t border-slate-100 pt-3 text-center text-[11px] text-slate-400">
                Need an account? Contact your MSI administrator.
              </p>
            </div>
          ) : (
            <div className="anim-fade-up">
              <button type="button" onClick={() => { setStep("credentials"); setCode(""); }} className="mb-4 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900">
                <ArrowLeft size={13} /> Back to sign in
              </button>
              <div className="flex items-center gap-2.5">
                <span className="grid h-9 w-9 shrink-0 place-items-center bg-rose-50 text-msi-red"><ShieldCheck size={18} /></span>
                <div>
                  <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-msi-red">Two-step verification</p>
                  <h1 className="text-lg font-semibold leading-tight tracking-tight text-slate-900">
                    {step === "setup" ? "Set up Authenticator" : step === "setup-code" ? "Enter your first code" : "Verify your sign-in"}
                  </h1>
                </div>
              </div>
              <p className="mt-2.5 text-xs leading-5 text-slate-500">
                {step === "setup"
                  ? "Open Google Authenticator on your phone and scan this QR code."
                  : step === "setup-code"
                    ? "Enter the 6-digit code shown in Google Authenticator to finish setup."
                    : "Enter the current 6-digit code from Google Authenticator."}
              </p>

              {step === "setup" && (
                <div className="mt-4 border border-slate-200 bg-slate-50 p-3">
                  <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start">
                    <div className="grid h-[148px] w-[148px] shrink-0 place-items-center border border-slate-200 bg-white p-1.5">
                      {qrError ? (
                        <button type="button" onClick={() => { setQrError(false); void loadMfaState("setup"); }} className="px-2 text-center text-[11px] font-medium text-slate-500 hover:text-slate-800">
                          QR unavailable.<br />Click to retry
                        </button>
                      ) : (
                        <img
                          src="/api/auth/mfa/qr"
                          alt="Google Authenticator setup QR code"
                          className="h-full w-full"
                          onError={() => {
                            setQrError(true);
                            toast.push("Authenticator QR could not load. Check the database connection and try again.", "error");
                          }}
                        />
                      )}
                    </div>
                    <div className="min-w-0 text-[11px] leading-5 text-slate-600">
                      <p className="font-semibold text-slate-800">Google Authenticator</p>
                      <ol className="mt-1 list-inside list-decimal space-y-0.5">
                        <li>Open the app and tap +</li>
                        <li>Scan this QR code</li>
                        <li>Continue to enter the code</li>
                      </ol>
                      {secret && (
                        <div className="mt-2">
                          <p className="text-[9px] font-semibold uppercase tracking-wide text-slate-400">Manual key</p>
                          <code className="mt-0.5 block break-all border border-slate-200 bg-white px-2 py-1 text-[10px] font-medium tracking-wide text-slate-700">{secret}</code>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {step === "setup" ? (
                <button type="button" onClick={continueAuthenticatorSetup} className="btn-primary mt-4 h-9 w-full">
                  Next <ArrowRight size={14} />
                </button>
              ) : (
                <form className="mt-4 space-y-3.5" onSubmit={finishAuthenticator}>
                  <div>
                    <label className="field-label">Six-digit code</label>
                    <OtpCodeInput value={code} onChange={setCode} label="Six-digit Google Authenticator code" />
                  </div>
                  <button disabled={busy || code.length !== 6} className="btn-primary h-9 w-full">
                    {busy ? "Verifying…" : step === "setup-code" ? "Verify and secure account" : "Verify and sign in"}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </section>

      <p className="mt-4 text-center text-[10px] text-slate-400">
        Mahavir Shree International · Operations Workspace
      </p>

      {forgotOpen && (
        <div
          className="anim-backdrop-in fixed inset-0 z-50 grid place-items-center bg-slate-950/40 p-4 backdrop-blur-[2px]"
          role="presentation"
          onMouseDown={(event) => { if (event.target === event.currentTarget) closeForgot(); }}
        >
          <section role="dialog" aria-modal="true" aria-labelledby="reset-title" className="surface anim-modal-in relative w-full max-w-[390px] overflow-hidden shadow-2xl">
            <div className="h-[2px] w-full bg-[#E21521]" />
            <div className="p-5 sm:p-6">
              <button type="button" aria-label="Close" onClick={closeForgot} className="absolute right-3 top-3 grid h-7 w-7 place-items-center text-slate-400 hover:bg-slate-50 hover:text-slate-700">
                <X size={15} />
              </button>
              {passwordResetDone ? (
                <div className="space-y-3">
                  <span className="grid h-9 w-9 place-items-center bg-emerald-50 text-emerald-700"><ShieldCheck size={18} /></span>
                  <h2 id="reset-title" className="text-base font-semibold text-slate-900">Password updated</h2>
                  <p className="text-xs leading-5 text-slate-500">You can now sign in with your new password.</p>
                  <button type="button" onClick={closeForgot} className="btn-primary h-9 w-full">Return to sign in</button>
                </div>
              ) : resetSent ? (
                <form onSubmit={completePasswordReset} className="space-y-3">
                  <span className="grid h-9 w-9 place-items-center bg-rose-50 text-msi-red"><KeyRound size={17} /></span>
                  <div>
                    <h2 id="reset-title" className="text-base font-semibold text-slate-900">Verify and reset password</h2>
                    <p className="mt-0.5 text-xs leading-5 text-slate-500">Enter your Authenticator code and choose a new password.</p>
                  </div>
                  <div>
                    <label className="field-label">Six-digit Authenticator code</label>
                    <OtpCodeInput value={resetCode} onChange={setResetCode} label="Password reset Authenticator code" />
                  </div>
                  <input className="field" type="password" autoComplete="new-password" minLength={12} maxLength={200} placeholder="New password (min 12 characters)" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} required />
                  <input className="field" type="password" autoComplete="new-password" minLength={12} maxLength={200} placeholder="Confirm new password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required />
                  <button disabled={busy || resetCode.length !== 6} className="btn-primary h-9 w-full">{busy ? "Updating…" : "Update password"}</button>
                </form>
              ) : (
                <form onSubmit={startPasswordReset} className="space-y-3">
                  <span className="grid h-9 w-9 place-items-center bg-rose-50 text-msi-red"><KeyRound size={17} /></span>
                  <div>
                    <h2 id="reset-title" className="text-base font-semibold text-slate-900">Reset your password</h2>
                    <p className="mt-0.5 text-xs leading-5 text-slate-500">Enter your company email to continue.</p>
                  </div>
                  <div>
                    <label className="field-label" htmlFor="reset-email">Company email</label>
                    <input id="reset-email" type="email" className="field" placeholder="name@msi.com.np" value={email} onChange={(event) => setEmail(event.target.value)} required />
                  </div>
                  <button disabled={busy} className="btn-primary h-9 w-full">{busy ? "Checking…" : "Continue"}</button>
                </form>
              )}
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
