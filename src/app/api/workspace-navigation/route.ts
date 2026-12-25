import { readSession } from "@/lib/auth";
import { database } from "@/lib/db";
import { loadDepartmentNavigation } from "@/lib/workspace-navigation-server";
import { departmentOwnsExitModule, departmentRoleOptions, visibleWorkspaceTabs, type ExitView, type WorkspaceTab } from "@/lib/workspace-navigation";

export const runtime = "nodejs";

const ALLOWED_TARGETS = ["overview", "work", "exit", "requests", "custom"];
const ALLOWED_EXIT_VIEWS = ["cases", "workflow", "history", "invitations", "report", "email", "templates", "deliveries", "control"];
const ALLOWED_ROLES = new Set(departmentRoleOptions.map((item) => item.key));

function sanitizeTabs(raw: unknown, departmentCode: string, departmentName: string): WorkspaceTab[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 200).map((item, index) => {
    const tab = (item || {}) as Record<string, unknown>;
    const kind = tab.kind === "secondary" ? "secondary" : "main";
    const target = ALLOWED_TARGETS.includes(String(tab.target)) ? String(tab.target) as WorkspaceTab["target"] : "custom";
    const exitView = ALLOWED_EXIT_VIEWS.includes(String(tab.exitView)) ? String(tab.exitView) as ExitView : undefined;
    const visibleRoles = Array.isArray(tab.visibleRoles) ? tab.visibleRoles.map(String).filter((role) => ALLOWED_ROLES.has(role)) : [];
    return {
      id: String(tab.id || `${departmentCode.toLowerCase()}-tab-${index + 1}`).slice(0, 80),
      departmentCode,
      departmentName,
      label: String(tab.label || "Untitled tab").slice(0, 60),
      icon: typeof tab.icon === "string" ? tab.icon.slice(0, 40) : "Workflow",
      kind,
      parentId: kind === "secondary" && tab.parentId ? String(tab.parentId).slice(0, 80) : undefined,
      target,
      exitView,
      description: typeof tab.description === "string" ? tab.description.slice(0, 200) : "",
      visibleRoles,
    };
  });
}

export async function GET(request: Request) {
  const session = await readSession();
  if (!session) return Response.json({ error: "Sign in is required." }, { status: 401 });
  try {
    const code = (new URL(request.url).searchParams.get("department") || session.departmentCode || "").trim().toUpperCase();
    if (!code) return Response.json([]);
    const isPlatform = session.permissions.includes("platform.manage") && !session.impersonatorId;
    if (!isPlatform && code !== session.departmentCode.toUpperCase()) return Response.json({ error: "This department is outside your assigned access." }, { status: 403 });
    const { rows: [department] } = await database().query("select code,name from departments where organization_id=$1 and code=$2", [session.organizationId, code]);
    if (!department) return Response.json({ error: "Department was not found." }, { status: 404 });
    const tabs = await loadDepartmentNavigation(session.organizationId, department.code, department.name);
    if (isPlatform) return Response.json(tabs);
    return Response.json(visibleWorkspaceTabs(tabs, session.roleKey, department.code, { isPlatformAdmin: false }));
  } catch (error) {
    console.error("Workspace navigation load failed", error);
    return Response.json({ error: "Navigation could not be loaded." }, { status: 503 });
  }
}

export async function PUT(request: Request) {
  const session = await readSession();
  if (!session) return Response.json({ error: "Sign in is required." }, { status: 401 });
  try {
    const body = await request.json();
    const code = String(body.departmentCode || "").trim().toUpperCase();
    if (!code) return Response.json({ error: "Department is required." }, { status: 400 });
    const isPlatform = session.permissions.includes("platform.manage");
    const canManageOwn = session.departmentCode === code && (session.permissions.includes("department.users.manage") || session.permissions.includes("users.manage") || session.roleKey === "department_head" || session.roleKey === "department_admin");
    if (!isPlatform && !canManageOwn) return Response.json({ error: "Only Super Admin or this department's head/admin can change department tabs." }, { status: 403 });
    const { rows: [department] } = await database().query("select id,code,name from departments where organization_id=$1 and code=$2", [session.organizationId, code]);
    if (!department) return Response.json({ error: "Department was not found." }, { status: 404 });
    if (!departmentOwnsExitModule(department.code) && Array.isArray(body.tabs) && body.tabs.some((tab: { target?: string }) => tab?.target === "exit")) {
      return Response.json({ error: "Exit Process can only be added to HR & Administration or DSA." }, { status: 400 });
    }
    const tabs = sanitizeTabs(body.tabs, department.code, department.name).filter((tab) => departmentOwnsExitModule(department.code) || tab.target !== "exit");
    if (!tabs.length) return Response.json({ error: "Add at least one tab." }, { status: 400 });
    await database().query(
      `insert into department_navigation(organization_id,department_code,tabs,updated_by,updated_at) values($1,$2,$3::jsonb,$4,now())
       on conflict(organization_id,department_code) do update set tabs=excluded.tabs,updated_by=excluded.updated_by,updated_at=now()`,
      [session.organizationId, department.code, JSON.stringify(tabs), session.userId],
    );
    await database().query("insert into audit_events(organization_id,actor_id,department_id,action,entity_type,entity_id,details) values($1,$2,$3,'workspace_navigation.updated','department',$3,$4)", [session.organizationId, session.userId, department.id, JSON.stringify({ departmentCode: department.code, tabCount: tabs.length })]);
    return Response.json(tabs);
  } catch (error) {
    console.error("Workspace navigation save failed", error);
    return Response.json({ error: "Navigation could not be saved." }, { status: 503 });
  }
}
