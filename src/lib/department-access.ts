import { database } from "@/lib/db";
import { readSession } from "@/lib/auth";

export async function departmentAccess(code: string, permission: string) {
  const session = await readSession();
  if (!session) return { session: null, response: Response.json({ error: "Sign in is required." }, { status: 401 }) };
  if (session.permissions.includes("platform.manage")) return { session, response: null };
  if (session.departmentCode !== code.toUpperCase()) return { session, response: Response.json({ error: "This department is outside your assigned access." }, { status: 403 }) };
  try {
    const { rowCount } = await database().query(
      `select 1 from user_roles ur join roles r on r.id=ur.role_id join departments d on d.id=ur.department_id
       where ur.user_id=$1 and ur.organization_id=$2 and d.code=$3
         and ($4=any(r.permissions) or $5=any(r.permissions)) limit 1`,
      [session.userId, session.organizationId, code.toUpperCase(), permission, `department.tasks.${permission.split(".").at(-1)}`],
    );
    return rowCount ? { session, response: null } : { session, response: Response.json({ error: "This department is outside your assigned access." }, { status: 403 }) };
  } catch {
    if (session.departmentCode === code.toUpperCase()) {
      return { session, response: null };
    }
    return { session: null, response: Response.json({ error: "Department access could not be checked." }, { status: 503 }) };
  }
}

export function departmentPermission(code: string, action: "read" | "create" | "update" | "review") {
  return code.toUpperCase() === "HRA" && action !== "review" ? `hr.tasks.${action}` : `department.tasks.${action}`;
}
