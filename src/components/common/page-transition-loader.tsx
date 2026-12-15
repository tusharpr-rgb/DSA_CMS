"use client";

import { useEffect, useState } from "react";

export function PageTransitionLoader() {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(false), 50);
    return () => window.clearTimeout(timer);
  }, []);

  if (!visible) return null;
  return (
    <div className="fixed inset-0 z-[100] grid place-items-center bg-slate-950/15 backdrop-blur-[2px]" role="status" aria-live="polite">
      <div className="w-[min(340px,calc(100vw-40px))] border border-slate-200 bg-white p-5 shadow-2xl">
        <div className="flex items-center gap-3">
          <img src="/brand/mark.png" alt="" className="h-10 w-10 object-contain" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-slate-900">Preparing your workspace</p>
            <p className="mt-1 text-[10px] text-slate-500">Mahavir Shree International</p>
          </div>
          <span className="flex items-center gap-1" aria-hidden="true"><i className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#E21521] [animation-delay:-.2s]"/><i className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#E21521] [animation-delay:-.1s]"/><i className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#E21521]"/></span>
        </div>
      </div>
    </div>
  );
}
