import { redirect } from "next/navigation";
import { ExitProcessWorkspace } from "@/components/exit-process-workspace";
import { readSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function ExitProcessPage() {
  const session = await readSession();
  if (!session) redirect("/login");
  const canAccess = session.permissions.includes("platform.manage") || (
    session.departmentCode.toUpperCase() === "HRA" &&
    (session.permissions.includes("hr.tasks.read") || session.permissions.includes("department.tasks.read"))
  );
  if (!canAccess) {
    return <main className="grid min-h-screen place-items-center bg-msi-canvas p-6"><section className="surface max-w-md p-7 text-center"><h1 className="text-lg font-semibold">Exit Process access is restricted</h1><p className="mt-2 text-sm text-slate-500">Only HR and DSA platform administrators can access exit cases.</p><a className="btn-secondary mt-5" href="/">Return to DSA</a></section></main>;
  }
  return <main className="min-h-screen bg-msi-canvas p-4 text-msi-ink sm:p-6">
    <div className="mx-auto max-w-[1500px]">
      <a href="/" className="mb-4 inline-flex text-xs font-medium text-slate-500 hover:text-msi-red">← Back to DSA</a>
      <ExitProcessWorkspace />
    </div>
  </main>;
}
