import { readSession } from "@/lib/auth";
import { database } from "@/lib/db";

export const runtime = "nodejs";

export async function PATCH(request: Request, { params }: { params: Promise<{ taskId: string }> }) {
  const session = await readSession();
  if (!session) return Response.json({ error: "Sign in is required." }, { status: 401 });
  if (!session.permissions.includes("assigned.tasks.update")) return Response.json({ error: "You do not have permission for this action." }, { status: 403 });
  const { taskId } = await params;
  try {
    const body = await request.json();
    const statuses = ["not_started", "in_progress", "pending_review", "on_hold", "completed"];
    if (!statuses.includes(body.status) || !Number.isInteger(body.progress) || body.progress < 0 || body.progress > 100) return Response.json({ error: "Choose a valid status and progress value from 0 to 100." }, { status: 400 });
    const pendingReason = typeof body.pendingReason === "string" ? body.pendingReason.trim().slice(0, 2000) : "";
    const nextAction = typeof body.nextAction === "string" ? body.nextAction.trim().slice(0, 500) : "";
    const client = await database().connect();
    try {
      await client.query("begin");
      const { rows: [item] } = await client.query(
        `select w.id,w.department_id from work_items w join departments d on d.id=w.department_id left join employee_profiles ep on ep.id=w.assignee_id
         where w.id=$1 and w.organization_id=$2 and d.code=$4 and (w.owner_user_id=$3 or ep.user_id=$3) for update of w`,
        [taskId, session.organizationId, session.userId, session.departmentCode],
      );
      if (!item) { await client.query("rollback"); return Response.json({ error: "Assigned work item was not found." }, { status: 404 }); }
      const { rows: [updated] } = await client.query(
        `update work_items set status=$1, progress=$2, pending_reason=$3, next_action=$4,
         completed_at=case when $1='completed' then coalesce(completed_at,now()) else null end, updated_at=now()
         where id=$5 returning id,reference,title,status,progress,due_date,pending_reason,next_action`,
        [body.status, body.progress, pendingReason, nextAction, taskId],
      );
      await client.query("insert into audit_events(organization_id,actor_id,department_id,action,entity_type,entity_id,details) values($1,$2,$3,'assigned_work.updated','work_item',$4,$5)", [session.organizationId, session.userId, item.department_id, taskId, JSON.stringify({ status: body.status, progress: body.progress })]);
      await client.query("commit");
      return Response.json(updated);
    } catch (error) { await client.query("rollback"); throw error; }
    finally { client.release(); }
  } catch (error) {
    console.error("Assigned work update failed", error);
    return Response.json({ error: "Your work update could not be saved." }, { status: 503 });
  }
}
