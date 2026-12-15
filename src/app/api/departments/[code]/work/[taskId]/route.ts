import { database } from "@/lib/db";
import { departmentAccess, departmentPermission } from "@/lib/department-access";

export const runtime = "nodejs";
export async function PATCH(request: Request, { params }: { params: Promise<{ code: string; taskId: string }> }) {
  const { code, taskId } = await params;
  if (code.toUpperCase() !== "HRA") return Response.json({ error: "Department work modules are not enabled yet. Use department requests." }, { status: 404 });
  const access = await departmentAccess(code, departmentPermission(code, "update"));
  if (access.response) return access.response;
  try {
    const body = await request.json();
    const statusAllowed = ["not_started", "in_progress", "pending_review", "on_hold", "completed", "cancelled"];
    if (body.progress !== undefined && (!Number.isInteger(body.progress) || body.progress < 0 || body.progress > 100)) return Response.json({ error: "Progress must be between 0 and 100." }, { status: 400 });
    if (body.status !== undefined && !statusAllowed.includes(body.status)) return Response.json({ error: "Choose a valid work status." }, { status: 400 });
    const client = await database().connect();
    try {
      await client.query("begin");
      const { rows: [old] } = await client.query("select w.*,d.id as dept_id from work_items w join departments d on d.id=w.department_id where w.id=$1 and w.organization_id=$2 and d.code=$3 for update", [taskId, access.session!.organizationId, code.toUpperCase()]);
      if (!old) { await client.query("rollback"); return Response.json({ error: "Work item was not found in this department." }, { status: 404 }); }
      const nextDue = typeof body.dueDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.dueDate) ? body.dueDate : old.due_date;
      const nextStatus = body.status || old.status;
      const nextProgress = body.progress ?? old.progress;
      const pendingReason = typeof body.pendingReason === "string" ? body.pendingReason.slice(0, 2000) : old.pending_reason;
      const nextAction = typeof body.nextAction === "string" ? body.nextAction.slice(0, 500) : old.next_action;
      const { rows: [updated] } = await client.query(
        `update work_items set status=$1,progress=$2,due_date=$3,
         original_due_date=case when due_date is distinct from $3 and original_due_date is null then due_date else original_due_date end,
         revised_due_date=case when due_date is distinct from $3 then $3 else revised_due_date end,
         pending_reason=$4,next_action=$5,completed_at=case when $1='completed' then coalesce(completed_at,now()) else null end,
         updated_at=now() where id=$6 returning id,reference,title,status,progress,due_date,original_due_date,revised_due_date,pending_reason,next_action,completed_at`,
        [nextStatus, nextProgress, nextDue, pendingReason, nextAction, taskId],
      );
      await client.query("insert into audit_events(organization_id,actor_id,department_id,action,entity_type,entity_id,details) values($1,$2,$3,'work_item.updated','work_item',$4,$5)", [access.session!.organizationId, access.session!.userId, old.dept_id, taskId, JSON.stringify({ code: code.toUpperCase(), status: nextStatus, progress: nextProgress, dueDate: nextDue })]);
      await client.query("commit");
      return Response.json(updated);
    } catch (error) { await client.query("rollback"); throw error; }
    finally { client.release(); }
  } catch (error) { console.error("Department work update failed", error); return Response.json({ error: "Work item could not be updated." }, { status: 503 }); }
}
