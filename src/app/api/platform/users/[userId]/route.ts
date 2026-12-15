import { requireUserManagement } from "@/lib/auth";
import { database } from "@/lib/db";

export const runtime = "nodejs";
export async function PATCH(request: Request, { params }: { params: Promise<{ userId: string }> }) {
  const access = await requireUserManagement();
  if (access.response) return access.response;
  const { userId } = await params;
  if (userId === access.session!.userId) return Response.json({ error: "You cannot change or disable your own administrator account." }, { status: 400 });
  try {
    const body = await request.json();
    const status = body.status;
    const roleKey = typeof body.roleKey === "string" ? body.roleKey : "";
    const currentIsGlobal = body.currentIsGlobal === true;
    const globalRole = ["super_admin", "director"].includes(roleKey);
    const isPlatformAdmin = access.session!.permissions.includes("platform.manage");
    const targetDepartmentCode = String(body.departmentCode || access.session!.departmentCode).toUpperCase();
    if (!isPlatformAdmin && targetDepartmentCode !== access.session!.departmentCode) return Response.json({ error: "You can only manage roles in your department." }, { status: 403 });
    const allowedRoles = isPlatformAdmin ? ["super_admin", "director", "department_head", "department_admin", "management_reviewer", "employee"] : ["department_head", "department_admin", "employee"];
    if (status !== undefined && status !== "active" && status !== "disabled") return Response.json({ error: "Choose active or disabled status." }, { status: 400 });
    if (roleKey && (!allowedRoles.includes(roleKey) || (globalRole && !isPlatformAdmin))) return Response.json({ error: "This role cannot be assigned from your account." }, { status: 403 });
    if (roleKey && !isPlatformAdmin && !globalRole && access.session!.departmentCode !== String(body.departmentCode || access.session!.departmentCode).toUpperCase()) return Response.json({ error: "You can only change roles in your department." }, { status: 403 });
    if (status === undefined && !roleKey) return Response.json({ error: "Provide an account status or role update." }, { status: 400 });

    const client = await database().connect();
    try {
      await client.query("begin");
      const { rows: [target] } = await client.query("select id,name,status from users where id=$1 for update", [userId]);
      if (!target) { await client.query("rollback"); return Response.json({ error: "Account was not found." }, { status: 404 }); }
      if (!isPlatformAdmin) {
        const { rowCount } = await client.query("select 1 from user_roles where user_id=$1 and organization_id=$2 and department_id=$3 limit 1", [userId, access.session!.organizationId, access.session!.departmentId]);
        if (!rowCount) { await client.query("rollback"); return Response.json({ error: "That account is outside your department." }, { status: 403 }); }
      }
      if (status === "disabled" || (roleKey && globalRole === false && currentIsGlobal)) {
        const { rows: [platformAdmins] } = await client.query(
          `select count(distinct u.id)::int as count from users u join user_roles ur on ur.user_id=u.id join roles r on r.id=ur.role_id
           where u.status='active' and ur.organization_id=$1 and ur.department_id is null and r.role_key in ('super_admin','director')`,
          [access.session!.organizationId],
        );
        const { rowCount: isPlatformAdminTarget } = await client.query("select 1 from user_roles ur join roles r on r.id=ur.role_id where ur.user_id=$1 and ur.organization_id=$2 and ((ur.department_id is null and r.role_key in ('super_admin','director')) or ($3::boolean and ur.department_id=$4)) limit 1", [userId, access.session!.organizationId, !currentIsGlobal, access.session!.departmentId]);
        if (isPlatformAdminTarget && platformAdmins.count <= 1) { await client.query("rollback"); return Response.json({ error: "Keep at least one active Super Admin or Director account." }, { status: 400 }); }
      }
      if (status !== undefined) await client.query("update users set status=$1,updated_at=now() where id=$2", [status, userId]);
      if (roleKey) {
        const { rows: [role] } = await client.query("select id from roles where organization_id=$1 and role_key=$2", [access.session!.organizationId, roleKey]);
        if (!role) { await client.query("rollback"); return Response.json({ error: "The requested role is not configured." }, { status: 400 }); }
        if (globalRole) {
          await client.query("delete from user_roles where user_id=$1 and organization_id=$2", [userId, access.session!.organizationId]);
          await client.query("insert into user_roles(user_id,organization_id,role_id,department_id) values($1,$2,$3,null)", [userId, access.session!.organizationId, role.id]);
        } else {
          const { rows: [targetDepartment] } = await client.query("select id from departments where organization_id=$1 and code=$2", [access.session!.organizationId, targetDepartmentCode]);
          if (!targetDepartment) { await client.query("rollback"); return Response.json({ error: "That department is not configured." }, { status: 400 }); }
          if (currentIsGlobal) await client.query("delete from user_roles where user_id=$1 and organization_id=$2 and department_id is null", [userId, access.session!.organizationId]);
          else await client.query("delete from user_roles where user_id=$1 and organization_id=$2 and department_id=$3", [userId, access.session!.organizationId, targetDepartment.id]);
          await client.query("insert into user_roles(user_id,organization_id,role_id,department_id) values($1,$2,$3,$4)", [userId, access.session!.organizationId, role.id, targetDepartment.id]);
        }
      }
      const action = roleKey ? "user.role_changed" : status === "disabled" ? "user.disabled" : "user.enabled";
      const { rows: [auditDepartment] } = await client.query("select id from departments where organization_id=$1 and code=$2", [access.session!.organizationId, targetDepartmentCode]);
      await client.query("insert into audit_events(organization_id,actor_id,department_id,action,entity_type,entity_id,details) values($1,$2,$3,$4,'user',$5,$6)", [access.session!.organizationId, access.session!.userId, auditDepartment?.id ?? access.session!.departmentId, action, userId, JSON.stringify({ name: target.name, status: status ?? target.status, roleKey: roleKey || undefined, departmentCode: targetDepartmentCode })]);
      await client.query("commit");
      return Response.json({ id: userId, status: status ?? target.status, role: roleKey || undefined });
    } catch (error) { await client.query("rollback"); throw error; }
    finally { client.release(); }
  } catch (error) { console.error("Account access update failed", error); return Response.json({ error: "Account access could not be updated." }, { status: 503 }); }
}
