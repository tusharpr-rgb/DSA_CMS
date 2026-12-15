import { database } from "@/lib/db";
import { departmentAccess, departmentPermission } from "@/lib/department-access";

export const runtime = "nodejs";
const codePattern = /^[A-Z][A-Z0-9]{1,7}$/;

export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code: raw } = await params;
  const code = raw.toUpperCase();
  if (!codePattern.test(code)) return Response.json({ error: "Invalid department code." }, { status: 400 });
  const access = await departmentAccess(code, departmentPermission(code, "read"));
  if (access.response) return access.response;
  try {
    const { rows } = await database().query(
      `select w.id, w.reference, w.title, w.description, w.category, w.priority, w.status,
              w.due_date, w.original_due_date, w.revised_due_date, w.progress, w.pending_reason,
              w.next_action, w.review_required, d.name as department, coalesce(u.name,'Unassigned') as owner
       from work_items w join departments d on d.id=w.department_id
       left join employee_profiles ep on ep.id=w.assignee_id left join users u on u.id=coalesce(ep.user_id,w.owner_user_id)
       where w.organization_id=$1 and d.code=$2
       order by case when w.status in ('completed','cancelled') then 1 else 0 end, w.due_date nulls last, w.created_at desc limit 500`,
      [access.session!.organizationId, code],
    );
    return Response.json(rows);
  } catch { return Response.json({ error: "Department work could not be loaded." }, { status: 503 }); }
}

export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code: raw } = await params;
  const code = raw.toUpperCase();
  if (!codePattern.test(code)) return Response.json({ error: "Invalid department code." }, { status: 400 });
  const access = await departmentAccess(code, departmentPermission(code, "create"));
  if (access.response) return access.response;
  try {
    const body = await request.json();
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const description = typeof body.description === "string" ? body.description.trim() : "";
    const category = typeof body.category === "string" ? body.category.trim().slice(0, 80) : "General";
    const priority = ["low", "normal", "high", "critical"].includes(body.priority) ? body.priority : "normal";
    const dueDate = typeof body.dueDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.dueDate) ? body.dueDate : null;
    const ownerUserId = typeof body.ownerUserId === "string" && body.ownerUserId ? body.ownerUserId : null;
    if (title.length < 2 || title.length > 180 || description.length > 8000) return Response.json({ error: "Enter a title up to 180 characters and description up to 8,000 characters." }, { status: 400 });
    const client = await database().connect();
    try {
      await client.query("begin");
      await client.query("select pg_advisory_xact_lock(hashtextextended($1 || ':' || $2, 0))", [access.session!.organizationId, code]);
      const { rows: [department] } = await client.query("select id from departments where organization_id=$1 and code=$2 and module_status in ('active','first_module')", [access.session!.organizationId, code]);
      if (!department) { await client.query("rollback"); return Response.json({ error: "This department module is not active." }, { status: 404 }); }
      if (ownerUserId) {
        const { rowCount } = await client.query(
          `select 1 from user_roles ur join users u on u.id=ur.user_id
           where ur.organization_id=$1 and ur.department_id=$3 and u.id=$2 and u.status='active' limit 1`,
          [access.session!.organizationId, ownerUserId, department.id],
        );
        if (!rowCount) { await client.query("rollback"); return Response.json({ error: "Choose an active user assigned to this department." }, { status: 400 }); }
      }
      const { rows: [serial] } = await client.query("select coalesce(max((regexp_match(reference, $3))[1]::int),0)+1 as next from work_items where organization_id=$1 and department_id=$2", [access.session!.organizationId, department.id, `${code}-[0-9]{2}-([0-9]+)$`]);
      const reference = `${code}-${String(new Date().getFullYear()).slice(-2)}-${String(serial.next).padStart(4, "0")}`;
      const { rows: [item] } = await client.query(
        `insert into work_items(organization_id,department_id,reference,title,description,category,priority,due_date,original_due_date,created_by,review_required,owner_user_id)
         values($1,$2,$3,$4,$5,$6,$7,$8,$8,$9,$10,$11)
         returning id,reference,title,description,category,priority,status,due_date,progress,review_required`,
        [access.session!.organizationId, department.id, reference, title, description, category || "General", priority, dueDate, access.session!.userId, body.reviewRequired === true, ownerUserId],
      );
      await client.query("insert into audit_events(organization_id,actor_id,department_id,action,entity_type,entity_id,details) values($1,$2,$3,'work_item.created','work_item',$4,$5)", [access.session!.organizationId, access.session!.userId, department.id, item.id, JSON.stringify({ code, reference, title })]);
      await client.query("commit");
      return Response.json(item, { status: 201 });
    } catch (error) { await client.query("rollback"); throw error; }
    finally { client.release(); }
  } catch (error) {
    console.error("Department work creation failed", error);
    return Response.json({ error: "Work item could not be saved." }, { status: 503 });
  }
}
