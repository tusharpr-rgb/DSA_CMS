export default function Loading() {
  return (
    <main className="grid min-h-screen place-items-center bg-msi-canvas text-slate-500" aria-label="Loading workspace">
      <div className="w-[min(360px,calc(100vw-40px))] border border-slate-200 bg-white p-5 shadow-xl">
        <div className="flex items-center gap-3"><img src="/brand/mark.png" alt="" className="h-10 w-10 object-contain"/><div><p className="text-sm font-semibold text-slate-900">Preparing your workspace</p><p className="mt-1 text-xs text-slate-500">Mahavir Shree International</p></div><span className="ml-auto flex gap-1" aria-hidden="true"><i className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#E21521] [animation-delay:-.2s]"/><i className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#E21521] [animation-delay:-.1s]"/><i className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#E21521]"/></span></div>
      </div>
    </main>
  );
}
