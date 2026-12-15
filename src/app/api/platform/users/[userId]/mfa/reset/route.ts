import { requirePermission } from "@/lib/auth";
import { database } from "@/lib/db";

export const runtime = "nodejs";
export async function POST(request: Request, { params }: { params: Promise<{ userId: string }> }) {
  const access = await requirePermission("users.manage");
  if (access.response) return access.response;
  if (!access.session!.permissions.includes("platform.manage")) return Response.json({ error: "Only a platform administrator can reset Authenticator enrollment." }, { status: 403 });
  const { userId } = await params;
  if (userId === access.session!.userId) return Response.json({ error: "Ask another platform administrator to reset your Authenticator enrollment." }, { status: 400 });
  try {
    const body = await request.json().catch(() => ({}));
    const departmentCode = typeof body.departmentCode === "string" ? body.departmentCode.trim().toUpperCase() : access.session!.departmentCode;
    const { rows: [department] } = await database().query("select id from departments where organization_id=$1 and code=$2", [access.session!.organizationId, departmentCode]);
    if (!department) return Response.json({ error: "That department could not be found." }, { status: 404 });
    const client = await database().connect();
    try {
      await client.query("begin");
      const { rows: [target] } = await client.query("select id,name from users where id=$1", [userId]);
      if (!target) { await client.query("rollback"); return Response.json({ error: "Account was not found." }, { status: 404 }); }
      const { rowCount } = await client.query("delete from user_department_mfa where user_id=$1 and department_id=$2", [userId, department.id]);
      await client.query("insert into audit_events(organization_id,actor_id,department_id,action,entity_type,entity_id,details) values($1,$2,$3,'user.department_mfa_reset','user',$4,$5)", [access.session!.organizationId, access.session!.userId, department.id, userId, JSON.stringify({ name: target.name, departmentCode })]);
      await client.query("commit");
      return Response.json({ reset: Boolean(rowCount), departmentCode });
    } catch (error) { await client.query("rollback"); throw error; }
    finally { client.release(); }
  } catch (error) { console.error("Authenticator reset failed", error); return Response.json({ error: "Department Authenticator could not be reset." }, { status: 503 }); }
}
