import { readSession, requirePermission } from "@/lib/auth";
import { database } from "@/lib/db";

export const runtime = "nodejs";

export async function GET() {
  const session = await readSession();
  if (!session) return Response.json({ error: "Sign in is required." }, { status: 401 });
  try {
    const { rows } = await database().query(
      `select d.code, d.name, d.business_area, d.module_status,
              count(w.id) filter (where w.status <> 'completed' and w.status <> 'cancelled' and ($2::boolean or d.id=$3))::int as open_items
       from departments d left join work_items w on w.department_id=d.id
       where d.organization_id=$1 and d.module_status in ('active','first_module')
       group by d.id order by case when d.code='HRA' then 0 else 1 end, d.name`,
      [session.organizationId, session.permissions.includes("platform.manage"), session.departmentId],
    );
    return Response.json(rows);
  } catch {
    return Response.json({ error: "Department data could not be loaded." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const access = await requirePermission("departments.manage");
  if (access.response) return access.response;
  try {
    const body = await request.json();
    const code = typeof body.code === "string" ? body.code.trim().toUpperCase() : "";
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const businessArea = typeof body.businessArea === "string" ? body.businessArea.trim() : "Corporate";
    if (!/^[A-Z][A-Z0-9]{1,7}$/.test(code) || name.length < 2 || name.length > 120 || businessArea.length > 80) return Response.json({ error: "Enter a short department code, name and business area." }, { status: 400 });
    const { rows: [department] } = await database().query(
      `insert into departments(organization_id,code,name,business_area,module_status) values($1,$2,$3,$4,'active') returning code,name,business_area,module_status`,
      [access.session!.organizationId, code, name, businessArea || "Corporate"],
    );
    await database().query("insert into audit_events(organization_id,actor_id,action,entity_type,entity_id,details) values($1,$2,'department.created','department',$3,$4)", [access.session!.organizationId, access.session!.userId, code, JSON.stringify({ code, name, businessArea })]);
    return Response.json(department, { status: 201 });
  } catch (error) {
    if ((error as { code?: string })?.code === "23505") return Response.json({ error: "That department code or name already exists." }, { status: 409 });
    console.error("Department creation failed", error);
    return Response.json({ error: "Department could not be created." }, { status: 503 });
  }
}
