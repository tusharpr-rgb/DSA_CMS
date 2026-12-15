import workspaceNavigationSeed from "@/data/workspace-navigation.json";

export type WorkspaceTab = {
  id: string;
  departmentCode: string;
  departmentName: string;
  label: string;
  icon?: string;
  kind: "main" | "secondary";
  parentId?: string;
  target: "overview" | "work" | "exit" | "requests" | "custom";
  description: string;
};

export const workspaceNavigationStorageKey = "msi-workspace-navigation";

export function defaultWorkspaceTabs(departmentCode: string, departmentName: string): WorkspaceTab[] {
  return (workspaceNavigationSeed as WorkspaceTab[])
    .filter((tab) => tab.departmentCode === departmentCode)
    .map((tab) => ({ ...tab, departmentName }));
}

export function normalizeWorkspaceTabs(saved: WorkspaceTab[], departmentCode: string, departmentName: string): WorkspaceTab[] {
  if (!saved.length) return defaultWorkspaceTabs(departmentCode, departmentName);
  const prefix = departmentCode.toLowerCase();
  const legacyIds = new Set([`${prefix}-main`, `${prefix}-work`, `${prefix}-requests`, ...(departmentCode === "HRA" ? ["hra-exit"] : [])]);
  const defaults = defaultWorkspaceTabs(departmentCode, departmentName);
  const legacyWorkId = `${prefix}-work`;
  const migratedDefaults = defaults.map((tab) => {
    const legacyId = tab.id === (departmentCode === "HRA" ? "hra-task-management" : `${prefix}-workspace`) ? legacyWorkId : tab.id === "hra-exit-process" ? "hra-exit" : "";
    const prior = saved.find((item) => item.id === tab.id) || (legacyId ? saved.find((item) => item.id === legacyId) : undefined);
    return { ...tab, ...prior, label: tab.target === "overview" ? "Dashboard" : prior?.label || tab.label, icon: prior?.icon || tab.icon, id: tab.id, parentId: tab.kind === "secondary" ? tab.parentId : undefined };
  });
  const defaultIds = new Set(defaults.map((tab) => tab.id));
  const additional = saved.filter((tab) => !defaultIds.has(tab.id) && !legacyIds.has(tab.id)).map((tab) => ({ ...tab, icon: tab.icon || (tab.target === "overview" ? "LayoutDashboard" : tab.target === "work" ? "ListTodo" : tab.target === "exit" ? "LogOut" : tab.target === "requests" ? "Workflow" : tab.kind === "secondary" ? "FileText" : "BriefcaseBusiness"), parentId: tab.parentId === `${prefix}-main` ? departmentCode === "HRA" && tab.target === "exit" ? "hra-exit-process" : departmentCode === "HRA" ? "hra-task-management" : `${prefix}-workspace` : tab.parentId }));
  return [...migratedDefaults, ...additional];
}

export function readWorkspaceTabs(): WorkspaceTab[] {
  try {
    const value = localStorage.getItem(workspaceNavigationStorageKey);
    return value ? JSON.parse(value) as WorkspaceTab[] : [];
  } catch {
    return [];
  }
}
