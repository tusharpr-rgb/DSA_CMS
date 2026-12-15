import { requirePermission } from "@/lib/auth";
import { database } from "@/lib/db";

export const runtime = "nodejs";

export async function GET() {
  const access = await requirePermission("audit.read");
  if (access.response) return access.response;
  try {
    const { rows } = await database().query(
      `select a.id, a.action, a.entity_type, a.created_at, u.name as actor, d.name as department
       from audit_events a left join users u on u.id=a.actor_id left join departments d on d.id=a.department_id
       where a.organization_id=$1 and (a.department_id=$2 or a.department_id is null) order by a.created_at desc limit 100`,
      [access.session!.organizationId, access.session!.departmentId],
    );
    return Response.json(rows);
  } catch {
    return Response.json({ error: "Audit events could not be loaded." }, { status: 503 });
  }
}
