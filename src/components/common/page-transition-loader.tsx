"use client";

import { useEffect, useState } from "react";
import { BrandLogo } from "@/components/common/brand-logo";

export function PageTransitionLoader() {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(false), 120);
    return () => window.clearTimeout(timer);
  }, []);

  if (!visible) return null;
  return (
    <div className="anim-backdrop-in fixed inset-0 z-[100] grid place-items-center bg-slate-950/15 backdrop-blur-[2px]" role="status" aria-live="polite">
      <div className="surface anim-modal-in w-[min(320px,calc(100vw-32px))] overflow-hidden shadow-2xl">
        <div className="h-[2px] w-full bg-[#E21521]" />
        <div className="flex items-center gap-3 p-4">
          <BrandLogo variant="mark" markClassName="h-9 w-9" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-slate-900">Preparing your workspace</p>
            <p className="mt-0.5 text-[10px] text-slate-500">Mahavir Shree International</p>
          </div>
          <span className="flex items-center gap-1" aria-hidden="true">
            <i className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#E21521] [animation-delay:-.24s]" />
            <i className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#E21521] [animation-delay:-.12s]" />
            <i className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#E21521]" />
          </span>
        </div>
      </div>
    </div>
  );
}
