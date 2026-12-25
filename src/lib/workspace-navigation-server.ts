import { database } from "@/lib/db";
import { defaultWorkspaceTabs, normalizeWorkspaceTabs, withoutForeignExitTabs, type WorkspaceTab } from "@/lib/workspace-navigation";

export async function loadDepartmentNavigation(organizationId: string, departmentCode: string, departmentName: string): Promise<WorkspaceTab[]> {
  const code = departmentCode.toUpperCase();
  try {
    const { rows: [saved] } = await database().query(
      "select tabs from department_navigation where organization_id=$1 and department_code=$2",
      [organizationId, code],
    );
    const stored = saved && Array.isArray(saved.tabs) ? saved.tabs as WorkspaceTab[] : [];
    const tabs = stored.length ? normalizeWorkspaceTabs(stored, code, departmentName) : defaultWorkspaceTabs(code, departmentName);
    return withoutForeignExitTabs(tabs, code);
  } catch (error) {
    console.error("Workspace navigation load failed", error);
    return withoutForeignExitTabs(defaultWorkspaceTabs(code, departmentName), code);
  }
}
