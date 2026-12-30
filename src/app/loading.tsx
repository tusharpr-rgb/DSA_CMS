import { BrandLogo } from "@/components/common/brand-logo";

export default function Loading() {
  return (
    <main className="grid min-h-screen place-items-center bg-msi-canvas p-4 text-slate-500" aria-label="Loading workspace">
      <div className="surface anim-modal-in w-[min(340px,calc(100vw-32px))] overflow-hidden">
        <div className="h-[2px] w-full bg-[#E21521]" />
        <div className="flex items-center gap-3 p-4">
          <BrandLogo variant="mark" markClassName="h-9 w-9" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-slate-900">Preparing your workspace</p>
            <p className="mt-0.5 text-[11px] text-slate-500">Mahavir Shree International</p>
          </div>
          <span className="flex items-center gap-1" aria-hidden="true">
            <i className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#E21521] [animation-delay:-.24s]" />
            <i className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#E21521] [animation-delay:-.12s]" />
            <i className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#E21521]" />
          </span>
        </div>
      </div>
    </main>
  );
}
