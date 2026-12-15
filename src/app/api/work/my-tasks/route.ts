import { requirePermission } from "@/lib/auth";
import { database } from "@/lib/db";

export const runtime = "nodejs";

export async function GET() {
  const access = await requirePermission("assigned.tasks.read");
  if (access.response) return access.response;
  try {
    const { rows } = await database().query(
      `select w.id, w.reference, w.title, w.description, w.category, w.priority, w.status, w.due_date, w.progress,
              w.pending_reason, w.next_action, d.name as department, u.name as owner
       from work_items w join departments d on d.id=w.department_id
       left join employee_profiles ep on ep.id=w.assignee_id
       left join users u on u.id=coalesce(ep.user_id,w.owner_user_id)
       where w.organization_id=$1 and d.code=$3 and (w.owner_user_id=$2 or ep.user_id=$2)
       order by case when w.status in ('completed','cancelled') then 1 else 0 end, w.due_date nulls last, w.created_at desc limit 250`,
      [access.session!.organizationId, access.session!.userId, access.session!.departmentCode],
    );
    return Response.json(rows);
  } catch {
    return Response.json({ error: "Your assigned work could not be loaded." }, { status: 503 });
  }
}
