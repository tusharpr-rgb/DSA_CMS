"use client";

import { useRef } from "react";

export function OtpCodeInput({ value, onChange, label = "Authenticator code" }: { value: string; onChange: (value: string) => void; label?: string }) {
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = value.padEnd(6).slice(0, 6).split("");
  function setDigit(index: number, input: string) {
    const numeric = input.replace(/\D/g, "");
    if (numeric.length > 1) {
      const pasted = numeric.slice(0, 6);
      onChange(pasted);
      refs.current[Math.min(pasted.length, 5)]?.focus();
      return;
    }
    const next = digits.map((item) => item === " " ? "" : item);
    next[index] = numeric;
    onChange(next.join("").slice(0, 6));
    if (numeric && index < 5) refs.current[index + 1]?.focus();
  }
  return <div role="group" aria-label={label} className="flex gap-2">{digits.map((digit, index) => <input key={index} ref={(element) => { refs.current[index] = element; }} aria-label={`${label}, digit ${index + 1}`} value={digit.trim()} onChange={(event) => setDigit(index, event.target.value)} onKeyDown={(event) => { if (event.key === "Backspace") { event.preventDefault(); if (digit.trim()) setDigit(index, ""); else if (index > 0) { refs.current[index - 1]?.focus(); setDigit(index - 1, ""); } } if (event.key === "ArrowLeft" && index > 0) refs.current[index - 1]?.focus(); if (event.key === "ArrowRight" && index < 5) refs.current[index + 1]?.focus(); }} onPaste={(event) => { event.preventDefault(); setDigit(index, event.clipboardData.getData("text")); }} inputMode="numeric" autoComplete={index === 0 ? "one-time-code" : "off"} pattern="[0-9]*" maxLength={1} required className="h-11 min-w-0 flex-1 border border-slate-300 bg-white text-center text-lg font-semibold tabular-nums text-slate-900 outline-none transition focus:border-msi-red focus:ring-2 focus:ring-rose-500/15"/> )}</div>;
}
