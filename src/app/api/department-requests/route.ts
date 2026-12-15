import { readSession } from "@/lib/auth";
import { database } from "@/lib/db";

export const runtime = "nodejs";

export async function GET() {
  const session = await readSession();
  if (!session) return Response.json({ error: "Sign in is required." }, { status: 401 });
  try {
    const { rows } = await database().query(
      `select r.id,r.reference,r.title,r.request_type,r.description,r.expected_outcome,r.priority,r.status,r.response_note,r.target_date,r.created_at,r.updated_at,
              src.code as source_code,src.name as source_name,dst.code as target_code,dst.name as target_name,u.name as requester_name,
              (select json_agg(json_build_object('type',h.event_type,'note',h.note,'at',h.created_at,'actor',h.actor_name) order by h.created_at desc)
               from (select e.event_type,e.note,e.created_at,actor.name as actor_name from department_request_events e left join users actor on actor.id=e.actor_id where e.request_id=r.id order by e.created_at desc limit 10) h) as history,
              (select coalesce(json_agg(json_build_object('id',f.id,'name',f.original_name,'size',f.size_bytes) order by f.created_at),'[]'::json) from department_request_documents f where f.request_id=r.id) as documents
       from department_requests r join departments src on src.id=r.source_department_id join departments dst on dst.id=r.target_department_id join users u on u.id=r.requested_by
       where r.organization_id=$1 and ($2::boolean or r.source_department_id=$3 or r.target_department_id=$3)
       order by case when r.status in ('submitted','accepted','in_progress','needs_information') then 0 else 1 end,r.created_at desc limit 500`,
      [session.organizationId, session.permissions.includes("platform.manage"), session.departmentId],
    );
    return Response.json(rows);
  } catch (error) { console.error("Department request list failed", error); return Response.json({ error: "Department requests could not be loaded." }, { status: 503 }); }
}

export async function POST(request: Request) {
  const session = await readSession();
  if (!session) return Response.json({ error: "Sign in is required." }, { status: 401 });
  const allowed = session.permissions.includes("platform.manage") || session.permissions.includes("department.requests.create") || session.permissions.includes("department.tasks.create") || session.permissions.includes("hr.tasks.create");
  if (!allowed) return Response.json({ error: "Your role cannot submit department requests." }, { status: 403 });
  try {
    const body = await request.json();
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const description = typeof body.description === "string" ? body.description.trim() : "";
    const expectedOutcome = typeof body.expectedOutcome === "string" ? body.expectedOutcome.trim() : "";
    const requestType = typeof body.requestType === "string" ? body.requestType.trim().slice(0, 80) : "Digital change";
    const targetCode = typeof body.targetCode === "string" ? body.targetCode.trim().toUpperCase() : "";
    const sourceCode = session.permissions.includes("platform.manage") && typeof body.sourceCode === "string" ? body.sourceCode.trim().toUpperCase() : session.departmentCode;
    const priority = ["low", "normal", "high", "critical"].includes(body.priority) ? body.priority : "normal";
    const targetDate = typeof body.targetDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.targetDate) ? body.targetDate : null;
    if (title.length < 3 || title.length > 180 || description.length > 8000 || expectedOutcome.length > 3000 || requestType.length < 2 || !targetCode || sourceCode === targetCode) return Response.json({ error: "Enter a request title and choose a different destination department." }, { status: 400 });
    const client = await database().connect();
    try {
      await client.query("begin");
      const { rows: departments } = await client.query("select id,code,name from departments where organization_id=$1 and code=any($2::text[]) and module_status in ('active','first_module')", [session.organizationId, [sourceCode, targetCode]]);
      const source = departments.find((item: any) => item.code === sourceCode);
      const target = departments.find((item: any) => item.code === targetCode);
      if (!source || !target) { await client.query("rollback"); return Response.json({ error: "Choose active source and destination departments." }, { status: 400 }); }
      if (!session.permissions.includes("platform.manage") && source.id !== session.departmentId) { await client.query("rollback"); return Response.json({ error: "You can only send a request from your assigned department." }, { status: 403 }); }
      const reference = `REQ-${new Date().toISOString().slice(0, 10).replaceAll("-", "")}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
      const { rows: [created] } = await client.query(
        `insert into department_requests(organization_id,reference,source_department_id,target_department_id,requested_by,title,request_type,description,expected_outcome,priority,target_date)
         values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id,reference`,
        [session.organizationId, reference, source.id, target.id, session.userId, title, requestType, description, expectedOutcome, priority, targetDate],
      );
      await client.query("insert into department_request_events(request_id,actor_id,event_type,note) values($1,$2,'submitted',$3)", [created.id, session.userId, `${source.code} sent this request to ${target.code}.`]);
      await client.query("insert into audit_events(organization_id,actor_id,department_id,action,entity_type,entity_id,details) values($1,$2,$3,'department_request.submitted','department_request',$4,$5)", [session.organizationId, session.userId, source.id, created.id, JSON.stringify({ reference, sourceCode, targetCode, title })]);
      await client.query(
        `insert into notifications(organization_id,recipient_id,event_type,subject,body)
         select $1,ur.user_id,'department_request.submitted',$2,$3 from user_roles ur join roles role on role.id=ur.role_id join users u on u.id=ur.user_id
         where ur.organization_id=$1 and ur.department_id=$4 and u.status='active' and role.role_key in ('department_head','department_admin')`,
        [session.organizationId, `${reference}: ${title}`, `${source.name} sent a ${requestType.toLowerCase()} request to ${target.name}.`, target.id],
      );
      await client.query("commit");
      return Response.json({ ...created, source_code: source.code, source_name: source.name, target_code: target.code, target_name: target.name, status: "submitted" }, { status: 201 });
    } catch (error) { await client.query("rollback"); throw error; }
    finally { client.release(); }
  } catch (error) { console.error("Department request creation failed", error); return Response.json({ error: "The request could not be submitted." }, { status: 503 }); }
}
