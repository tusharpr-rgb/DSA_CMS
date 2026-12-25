import workspaceNavigationSeed from "@/data/workspace-navigation.json";

export type ExitView = "cases" | "workflow" | "history" | "invitations" | "report" | "email" | "templates" | "deliveries" | "control";

export type WorkspaceTab = {
  id: string;
  departmentCode: string;
  departmentName: string;
  label: string;
  icon?: string;
  kind: "main" | "secondary";
  parentId?: string;
  target: "overview" | "work" | "exit" | "requests" | "custom";
  exitView?: ExitView;
  description: string;
  /** Empty or missing = visible to everyone in the department. */
  visibleRoles?: string[];
};

export const workspaceNavigationStorageKey = "msi-workspace-navigation";
export const departmentRoleOptions = [
  { key: "department_head", label: "Department Head" },
  { key: "department_admin", label: "Department Admin" },
  { key: "management_reviewer", label: "Management Reviewer" },
  { key: "employee", label: "Team Member" },
];

function genericDepartmentTabs(departmentCode: string, departmentName: string): WorkspaceTab[] {
  const prefix = departmentCode.toLowerCase();
  return [
    { id: `${prefix}-dashboard`, departmentCode, departmentName, label: "Dashboard", icon: "LayoutDashboard", kind: "main", target: "overview", description: `${departmentName} dashboard`, visibleRoles: [] },
    { id: `${prefix}-workspace`, departmentCode, departmentName, label: "Department workspace", icon: "BriefcaseBusiness", kind: "main", target: "work", description: `${departmentName} workspace`, visibleRoles: [] },
  ];
}

/** Each department keeps its own tabs. HR Exit Process is not copied into other departments. */
export function defaultWorkspaceTabs(departmentCode: string, departmentName: string): WorkspaceTab[] {
  const code = departmentCode.toUpperCase();
  const seed = workspaceNavigationSeed as WorkspaceTab[];
  const own = seed.filter((tab) => tab.departmentCode === code);
  const source = own.length ? own : genericDepartmentTabs(code, departmentName);
  return withoutForeignExitTabs(source, code).map((tab) => ({ ...tab, departmentCode: code, departmentName, visibleRoles: tab.visibleRoles || [] }));
}

export function normalizeWorkspaceTabs(saved: WorkspaceTab[], departmentCode: string, departmentName: string): WorkspaceTab[] {
  const defaults = defaultWorkspaceTabs(departmentCode, departmentName);
  if (!saved.length) return defaults;
  const savedForDepartment = saved.filter((item) => item.departmentCode === departmentCode);
  if (!savedForDepartment.length) return defaults;
  const normalizedSaved = savedForDepartment.map((tab) => ({ ...tab, departmentName, visibleRoles: Array.isArray(tab.visibleRoles) ? tab.visibleRoles : [] }));
  const defaultById = new Map(defaults.map((tab) => [tab.id, tab]));
  const merged = normalizedSaved.map((tab) => {
    const base = defaultById.get(tab.id);
    return base ? { ...base, label: tab.label || base.label, icon: tab.icon || base.icon, description: tab.description ?? base.description, visibleRoles: tab.visibleRoles || [], kind: tab.kind, parentId: tab.parentId, target: tab.target, exitView: tab.exitView } : tab;
  });
  const savedIds = new Set(normalizedSaved.map((tab) => tab.id));
  return withoutForeignExitTabs([...merged, ...defaults.filter((tab) => !savedIds.has(tab.id))], departmentCode);
}

export function filterWorkspaceTabsForRole(tabs: WorkspaceTab[], roleKey: string): WorkspaceTab[] {
  const visible = tabs.filter((tab) => !tab.visibleRoles?.length || tab.visibleRoles.includes(roleKey));
  const visibleIds = new Set(visible.filter((tab) => tab.kind === "main").map((tab) => tab.id));
  return visible.filter((tab) => tab.kind === "main" || (tab.parentId ? visibleIds.has(tab.parentId) : true));
}

/** Exit Process is an HR module. DSA keeps it only for Super Admin administration. */
export function departmentOwnsExitModule(departmentCode: string): boolean {
  const code = departmentCode.toUpperCase();
  return code === "HRA" || code === "DSA";
}

export function workspacePath(departmentCode: string, tabId: string): string {
  return `/workspace/${encodeURIComponent(departmentCode.toLowerCase())}/${encodeURIComponent(tabId)}`;
}

export function withoutForeignExitTabs(tabs: WorkspaceTab[], departmentCode: string): WorkspaceTab[] {
  if (departmentOwnsExitModule(departmentCode)) return tabs;
  const removed = new Set(tabs.filter((tab) => tab.target === "exit").map((tab) => tab.id));
  return tabs.filter((tab) => tab.target !== "exit" && !(tab.parentId && removed.has(tab.parentId)));
}

/** Tabs this signed-in user may see and open. Role limits and Exit Process access are both applied. */
export function visibleWorkspaceTabs(tabs: WorkspaceTab[], roleKey: string, departmentCode: string, options?: { isPlatformAdmin?: boolean }): WorkspaceTab[] {
  const code = departmentCode.toUpperCase();
  let next = withoutForeignExitTabs(tabs, code);
  if (code === "DSA" && !options?.isPlatformAdmin) {
    const removed = new Set(next.filter((tab) => tab.target === "exit").map((tab) => tab.id));
    next = next.filter((tab) => tab.target !== "exit" && !(tab.parentId && removed.has(tab.parentId)));
  }
  return filterWorkspaceTabsForRole(next, roleKey);
}

export function firstWorkspacePath(departmentCode: string, tabs: WorkspaceTab[]): string {
  const main = tabs.find((tab) => tab.kind === "main") || tabs[0];
  return workspacePath(departmentCode, main?.id || "dashboard");
}

export function readWorkspaceTabs(): WorkspaceTab[] {
  try {
    const value = localStorage.getItem(workspaceNavigationStorageKey);
    return value ? JSON.parse(value) as WorkspaceTab[] : [];
  } catch {
    return [];
  }
}
