import { database } from "@/lib/db";
import { departmentAccess, departmentPermission } from "@/lib/department-access";

export const runtime = "nodejs";
export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (code.toUpperCase() !== "HRA") return Response.json({ error: "Department work modules are not enabled yet." }, { status: 404 });
  const access = await departmentAccess(code, departmentPermission(code, "create"));
  if (access.response) return access.response;
  try {
    const { rows } = await database().query(
      `select distinct u.id,u.name,d.name as department from users u
       join user_roles ur on ur.user_id=u.id join departments d on d.id=ur.department_id
       where ur.organization_id=$1 and d.code=$2 and u.status='active' order by u.name limit 500`,
      [access.session!.organizationId, code.toUpperCase()],
    );
    return Response.json(rows);
  } catch { return Response.json({ error: "Department users could not be loaded." }, { status: 503 }); }
}
