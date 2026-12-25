import type { Session } from "./auth";

export function isWorkflowAdmin(session: Session): boolean {
  if (session.permissions.includes("platform.manage")) return true;
  return ["super_admin", "director"].includes(session.roleKey);
}

export function isExitWorkflowViewer(session: Session): boolean {
  if (isWorkflowAdmin(session)) return true;
  const departmentCode = session.departmentCode.toUpperCase();
  return departmentCode === "HRA" && ["department_head", "department_admin"].includes(session.roleKey);
}

export function canViewWorkflowModule(session: Session, module: string, departmentCode: string): boolean {
  if (isWorkflowAdmin(session)) return true;
  if (module === "exit") return isExitWorkflowViewer(session);
  if (module === "department_request" || module === "dsa_request") return true;
  if (!departmentCode || departmentCode === "ALL") return true;
  return session.departmentCode.toUpperCase() === departmentCode.toUpperCase();
}

export function isExitPlatformAdmin(session: Session): boolean {
  if (session.permissions.includes("platform.manage")) return true;
  const departmentCode = session.departmentCode.toUpperCase();
  return (departmentCode === "HRA" || departmentCode === "DSA") && ["department_head", "department_admin", "super_admin", "director"].includes(session.roleKey);
}
