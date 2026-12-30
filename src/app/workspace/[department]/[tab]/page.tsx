import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { BrandLogo } from "@/components/common/brand-logo";
import { ImpersonationBanner } from "@/components/quick-access";
import { readSession } from "@/lib/auth";
import { database } from "@/lib/db";
import { loadDepartmentNavigation } from "@/lib/workspace-navigation-server";
import { firstWorkspacePath, visibleWorkspaceTabs } from "@/lib/workspace-navigation";

export const dynamic = "force-dynamic";

const RESERVED = new Set(["requests", "people", "profile", "platform"]);

export default async function DepartmentWorkspacePage({ params }: { params: Promise<{ department: string; tab: string }> }) {
  const session = await readSession();
  if (!session) redirect("/login");
  const { department, tab } = await params;
  const code = decodeURIComponent(department || "").trim().toUpperCase();
  const tabId = decodeURIComponent(tab || "").trim();
  const isPlatform = session.permissions.includes("platform.manage") && !session.impersonatorId;
  const ownCode = session.departmentCode.toUpperCase();

  if (!/^[A-Z0-9_-]{2,12}$/.test(code)) redirect("/");
  if (!isPlatform && ownCode !== code) {
    return <Denied title="This department is outside your access" body="Your account can open only the workspace assigned to your department. Tabs from another department are not available from this address." href={ownCode ? undefined : "/"} />;
  }

  let departmentName = code;
  try {
    const { rows: [row] } = await database().query("select name from departments where organization_id=$1 and code=$2", [session.organizationId, code]);
    if (row?.name) departmentName = String(row.name);
    else if (!isPlatform) {
      return <Denied title="Department was not found" body="This workspace route is not configured for your organization." />;
    }
  } catch {
    departmentName = code;
  }

  const stored = await loadDepartmentNavigation(session.organizationId, code, departmentName);
  const visible = visibleWorkspaceTabs(stored, session.roleKey, code, { isPlatformAdmin: isPlatform });
  const reserved = RESERVED.has(tabId) ? tabId as "requests" | "people" | "profile" | "platform" : null;
  const selected = visible.find((item) => item.id === tabId) || null;
  const hidden = stored.find((item) => item.id === tabId) || null;

  if (!selected && !reserved && hidden) {
    return <Denied title="This tab is not available to your role" body={hidden.target === "exit" ? "Exit Process is only available to HR and the DSA Super Admin. It is not part of this department workspace." : "This screen is limited to selected roles in this department. It is hidden from your account."} href={visible.length ? firstWorkspacePath(code, visible) : "/"} />;
  }

  if (!selected && !reserved) {
    const fallback = firstWorkspacePath(code, visible);
    if (fallback.endsWith(`/${encodeURIComponent(tabId)}`) || !visible.length) {
      return <Denied title="This tab is not available" body="The screen is not assigned to your role, or it belongs to a different department." href={visible.length ? fallback : "/"} />;
    }
    redirect(fallback);
  }

  if (reserved === "people" && !isPlatform && !session.permissions.includes("department.users.manage") && !session.permissions.includes("people.read")) {
    return <Denied title="People & roles is restricted" body="Your role cannot open account administration for this department." href={firstWorkspacePath(code, visible)} />;
  }
  if (reserved === "platform" && !isPlatform) {
    return <Denied title="Platform setup is restricted" body="Only a DSA Super Admin can open platform setup." href={firstWorkspacePath(code, visible)} />;
  }
  if (selected?.target === "exit" && code !== "HRA" && !(isPlatform && code === "DSA")) {
    return <Denied title="Exit Process is restricted" body="Only HR and the DSA Super Admin can open Exit Process." href={firstWorkspacePath(code, visible)} />;
  }

  const canUseAssigned = isPlatform || session.permissions.includes("assigned.tasks.read") || session.permissions.includes("department.tasks.read") || session.permissions.includes("hr.tasks.read");
  if (!canUseAssigned) redirect("/");

  const impersonationBanner = session.impersonatorId ? <ImpersonationBanner name={session.name} department={session.departmentCode} adminName={session.impersonatorName || "Super Admin"} /> : null;
  return (
    <>
      {impersonationBanner}
      <AppShell
        user={{ id: session.userId, name: session.name, email: session.email, role: session.roleKey, permissions: session.permissions }}
        initialDepartmentCode={code}
        assignedOnly={!isPlatform && !session.permissions.includes("department.tasks.read") && !session.permissions.includes("hr.tasks.read")}
        initialTab={selected}
        activeTabId={selected?.id || ""}
        reservedView={selected ? null : reserved}
        navigationTabs={visible}
      />
    </>
  );
}

function Denied({ title, body, href }: { title: string; body: string; href?: string }) {
  return (
    <main className="msi-auth-bg grid min-h-screen place-items-center p-6">
      <section className="surface anim-modal-in w-full max-w-md overflow-hidden text-center shadow-xl">
        <div className="h-[2.5px] w-full bg-[#E21521]" />
        <div className="p-7">
          <BrandLogo variant="full" className="mx-auto mb-6 w-[240px]" />
          <h1 className="text-lg font-semibold text-slate-900">{title}</h1>
          <p className="mt-2 text-sm text-slate-500">{body}</p>
          <a className="btn-secondary mt-5" href={href || "/"}>Back to your workspace</a>
        </div>
      </section>
    </main>
  );
}
