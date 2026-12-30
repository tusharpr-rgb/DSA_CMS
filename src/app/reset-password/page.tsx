"use client";

import { FormEvent, Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { OtpCodeInput } from "@/components/common/otp-code-input";
import { BrandLogo } from "@/components/common/brand-logo";
import { ThemeToggle } from "@/components/common/theme-toggle";
import { useToast } from "@/components/common/toast-provider";

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<main className="msi-auth-bg grid min-h-screen place-items-center text-xs text-slate-500">Loading password reset…</main>}>
      <ResetPasswordForm />
    </Suspense>
  );
}

function ResetPasswordForm() {
  const params = useSearchParams();
  const router = useRouter();
  const toast = useToast();
  const token = params.get("token") || "";
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    const data = new FormData(event.currentTarget);
    const password = String(data.get("password") || "");
    if (password !== data.get("confirm")) {
      toast.push("Passwords do not match.", "error");
      setBusy(false);
      return;
    }
    try {
      const response = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password, code }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Password reset failed.");
      setDone(true);
      toast.push("Password updated. You can now sign in.", "success");
    } catch (reason) {
      toast.push(reason instanceof Error ? reason.message : "Password reset failed.", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="msi-auth-bg relative grid min-h-screen place-items-center px-4 py-6">
      <div className="absolute right-4 top-4 z-10">
        <ThemeToggle className="surface border border-slate-200 bg-white/90" />
      </div>
      <section className="surface anim-modal-in w-full max-w-[388px] overflow-hidden shadow-xl">
        <div className="h-[2.5px] w-full bg-[#E21521]" />
        <div className="p-6">
          <div className="mb-5">
            <BrandLogo variant="full" className="w-[210px]" />
          </div>
          <h1 className="text-lg font-semibold text-slate-900">Reset your password</h1>
          {done ? (
            <div className="mt-3 space-y-4">
              <div className="flex items-center gap-2.5 text-xs text-slate-600">
                <span className="grid h-8 w-8 shrink-0 place-items-center bg-emerald-50 text-emerald-700"><ShieldCheck size={16} /></span>
                <span>Your password has been updated. Return to sign in to continue.</span>
              </div>
              <button className="btn-primary h-9 w-full" onClick={() => router.push("/login")}>Return to sign in</button>
            </div>
          ) : (
            <form onSubmit={submit} className="mt-2 space-y-3">
              <p className="text-xs leading-5 text-slate-500">Verify with your Authenticator, then choose a password with at least 12 characters.</p>
              <OtpCodeInput value={code} onChange={setCode} label="Password reset Authenticator code" />
              <input className="field" name="password" type="password" minLength={12} maxLength={200} autoComplete="new-password" placeholder="New password" required />
              <input className="field" name="confirm" type="password" minLength={12} maxLength={200} autoComplete="new-password" placeholder="Confirm password" required />
              <button disabled={busy || !token || code.length !== 6} className="btn-primary h-9 w-full">
                {busy ? "Updating…" : "Verify and update password"}
              </button>
            </form>
          )}
        </div>
      </section>
    </main>
  );
}
