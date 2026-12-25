"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Download, FileText, RefreshCw } from "lucide-react";

type CaseInfo = { reference: string; employee_name: string; employee_code: string; department: string; designation: string; status: string };

export default function ExitDocumentViewPage() {
  const params = useParams<{ reference: string }>();
  const reference = decodeURIComponent(String(params?.reference || ""));
  const [info, setInfo] = useState<CaseInfo | null>(null);
  const [pdfUrl, setPdfUrl] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const metaResponse = await fetch(`/api/exit/cases/${encodeURIComponent(reference)}`, { cache: "no-store" });
      const meta = await metaResponse.json().catch(() => null) as (CaseInfo & { error?: string }) | null;
      if (!metaResponse.ok) throw new Error(meta?.error || "This exit case could not be loaded.");
      setInfo(meta);
      const pdfResponse = await fetch(`/api/exit/cases/${encodeURIComponent(reference)}/document.pdf`, { cache: "no-store" });
      if (!pdfResponse.ok) {
        const data = await pdfResponse.json().catch(() => null) as { error?: string } | null;
        throw new Error(data?.error || "The document could not be generated.");
      }
      const blob = await pdfResponse.blob();
      setPdfUrl((current) => {
        if (current) URL.revokeObjectURL(current);
        return URL.createObjectURL(blob);
      });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The document could not be loaded.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (reference) void load();
    return () => { setPdfUrl((current) => { if (current) URL.revokeObjectURL(current); return ""; }); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reference]);

  return <main className="min-h-screen bg-msi-canvas p-4 text-msi-ink sm:p-6">
    <div className="mx-auto max-w-6xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <a href="/exit-process" className="text-xs font-medium text-slate-500 hover:text-msi-red">← Exit Process</a>
          <p className="mt-2 text-[10px] font-semibold uppercase tracking-widest text-msi-red">Official exit document</p>
          <h1 className="mt-1 text-xl font-semibold">{info ? `${info.employee_name} · ${info.employee_code}` : reference}</h1>
          {info && <p className="mt-1 text-xs text-slate-500">{info.designation} · {info.department} · {info.reference}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary h-9 text-[11px]" onClick={() => void load()} disabled={loading}><RefreshCw size={13} className={loading ? "animate-spin" : ""} />Refresh</button>
          <a className="btn-secondary h-9 text-[11px]" href={`/api/exit/cases/${encodeURIComponent(reference)}/document.pdf`}><Download size={13} />Download PDF</a>
          <a className="btn-secondary h-9 text-[11px]" href={`/api/exit/cases/${encodeURIComponent(reference)}/document.docx`}><Download size={13} />Download DOCX</a>
        </div>
      </div>
      {error && <div role="alert" className="fixed right-4 top-4 z-[90] flex w-[min(400px,calc(100vw-2rem))] items-start gap-3 border border-rose-200 bg-white px-4 py-3 text-sm text-rose-700 shadow-xl"><span className="min-w-0 flex-1">{error}</span><button type="button" onClick={() => setError("")} className="shrink-0">✕</button></div>}
      <section className="surface overflow-hidden">
        <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-3 text-xs text-slate-600"><FileText size={14} className="text-msi-red" />Exit &amp; No Dues form · Duties Handover · Asset Handover (same official layout)</div>
        {loading && !pdfUrl ? <div className="grid h-[70vh] place-items-center text-xs text-slate-400">Generating document…</div> : pdfUrl ? <iframe title={`Exit document ${reference}`} src={pdfUrl} className="h-[78vh] w-full bg-slate-100" /> : <div className="grid h-[40vh] place-items-center text-xs text-slate-400">Document preview is not available.</div>}
      </section>
    </div>
  </main>;
}
