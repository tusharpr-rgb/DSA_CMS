import { readSession } from "@/lib/auth";
import { database } from "@/lib/db";

export const runtime = "nodejs";
const validStatuses = ["accepted", "in_progress", "needs_information", "completed", "rejected", "cancelled"];

export async function PATCH(request: Request, context: { params: Promise<{ requestId: string }> }) {
  const session = await readSession();
  if (!session) return Response.json({ error: "Sign in is required." }, { status: 401 });
  try {
    const { requestId } = await context.params;
    const body = await request.json();
    const status = typeof body.status === "string" ? body.status : "";
    const note = typeof body.note === "string" ? body.note.trim().slice(0, 3000) : "";
    if (!validStatuses.includes(status)) return Response.json({ error: "Choose a valid request status." }, { status: 400 });
    const { rows: [item] } = await database().query(
      `select id,organization_id,source_department_id,target_department_id,requested_by,reference,title from department_requests where id=$1 and organization_id=$2`,
      [requestId, session.organizationId],
    );
    if (!item) return Response.json({ error: "That request could not be found." }, { status: 404 });
    const isPlatformAdmin = session.permissions.includes("platform.manage");
    const isTarget = session.departmentId === item.target_department_id && session.permissions.some((permission) => ["department.requests.manage", "department.tasks.update", "department.tasks.create"].includes(permission));
    const isRequester = session.userId === item.requested_by;
    const canCancel = status === "cancelled" && isRequester && session.departmentId === item.source_department_id;
    if (!isPlatformAdmin && !isTarget && !canCancel) return Response.json({ error: "Only the destination department or the platform administrator can update this request." }, { status: 403 });
    if (isRequester && !isTarget && !isPlatformAdmin && status !== "cancelled") return Response.json({ error: "The requesting department can only cancel its own open request." }, { status: 403 });
    const { rows: [updated] } = await database().query("update department_requests set status=$1,response_note=$2,updated_at=now() where id=$3 returning id,reference,status,response_note,updated_at", [status, note, requestId]);
    await database().query("insert into department_request_events(request_id,actor_id,event_type,note) values($1,$2,$3,$4)", [requestId, session.userId, status, note]);
    await database().query("insert into audit_events(organization_id,actor_id,department_id,action,entity_type,entity_id,details) values($1,$2,$3,'department_request.updated','department_request',$4,$5)", [session.organizationId, session.userId, session.departmentId || item.target_department_id, requestId, JSON.stringify({ reference: item.reference, status, note })]);
    return Response.json(updated);
  } catch (error) { console.error("Department request update failed", error); return Response.json({ error: "The request could not be updated." }, { status: 503 }); }
}
