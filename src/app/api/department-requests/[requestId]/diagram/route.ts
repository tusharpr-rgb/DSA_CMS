import { readSession } from "@/lib/auth";
import { database } from "@/lib/db";
import { generateAutomationDiagram, parseDiagramInput } from "@/lib/automation-diagram";

export const runtime = "nodejs";

export async function POST(_request: Request, context: { params: Promise<{ requestId: string }> }) {
  const session = await readSession();
  if (!session) return Response.json({ error: "Sign in is required." }, { status: 401 });
  try {
    const { requestId } = await context.params;
    if (!/^[0-9a-f-]{36}$/i.test(requestId)) return Response.json({ error: "Request was not found." }, { status: 404 });
    const { rows: [row] } = await database().query(
      `select r.id,r.title,r.request_type,r.description,r.expected_outcome,r.priority,r.automation_options,r.diagram,r.diagram_source,r.diagram_generated_at,
              src.code as source_code,src.name as source_name,dst.code as target_code,dst.name as target_name,u.name as requester_name
       from department_requests r join departments src on src.id=r.source_department_id join departments dst on dst.id=r.target_department_id join users u on u.id=r.requested_by
       where r.id=$1 and r.organization_id=$2`,
      [requestId, session.organizationId],
    );
    if (!row) return Response.json({ error: "Request was not found." }, { status: 404 });
    const isPlatform = session.permissions.includes("platform.manage");
    const isTargetTeam = row.target_code === session.departmentCode && (session.permissions.includes("department.requests.manage") || session.permissions.includes("department.tasks.read") || session.permissions.includes("department.tasks.update") || row.target_code === "DSA");
    if (!isPlatform && !isTargetTeam) return Response.json({ error: "Only the DSA team or Super Admin can generate the workflow diagram." }, { status: 403 });
    const generated = await generateAutomationDiagram(parseDiagramInput(row));
    await database().query(
      "update department_requests set diagram=$1::jsonb, diagram_source=$2, diagram_generated_at=now(), updated_at=now() where id=$3 and organization_id=$4",
      [JSON.stringify(generated.diagram), generated.source, requestId, session.organizationId],
    );
    await database().query("insert into department_request_events(request_id,actor_id,event_type,note) values($1,$2,'diagram.generated',$3)", [requestId, session.userId, `Workflow diagram regenerated (${generated.source === "gemini" ? "Gemini AI" : "built-in template"}).`]);
    await database().query("insert into audit_events(organization_id,actor_id,department_id,action,entity_type,entity_id,details) values($1,$2,$3,'department_request.diagram_generated','department_request',$4,$5)", [session.organizationId, session.userId, session.departmentId || null, requestId, JSON.stringify({ reference: row.reference || requestId, source: generated.source })]);
    const { rows: [updated] } = await database().query("select diagram,diagram_source,diagram_generated_at from department_requests where id=$1", [requestId]);
    return Response.json(updated);
  } catch (error) {
    console.error("Diagram regeneration failed", error);
    return Response.json({ error: "The workflow diagram could not be generated." }, { status: 503 });
  }
}
