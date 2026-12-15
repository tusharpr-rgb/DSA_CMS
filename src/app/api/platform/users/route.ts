import bcrypt from "bcryptjs";
import { requireUserManagement } from "@/lib/auth";
import { database } from "@/lib/db";
import { companyEmailHint, isCompanyEmailAllowed } from "@/lib/company-email";

export const runtime = "nodejs";

export async function GET() {
  const access = await requireUserManagement();
  if (access.response) return access.response;
  try {
    const { rows } = await database().query(
      `select u.id,u.name,u.email,u.status,r.role_key,r.name as role_name,d.code as department_code,d.name as department
       from users u join user_roles ur on ur.user_id=u.id join roles r on r.id=ur.role_id
       left join departments d on d.id=ur.department_id where ur.organization_id=$1 and ($3::boolean or ur.department_id=$2)
       order by u.name,r.role_key,d.name limit 1000`, [access.session!.organizationId, access.session!.departmentId, access.session!.permissions.includes("platform.manage")],
    );
    return Response.json(rows);
  } catch { return Response.json({ error: "User access could not be loaded." }, { status: 503 }); }
}

export async function POST(request: Request) {
  const access = await requireUserManagement();
  if (access.response) return access.response;
  try {
    const body = await request.json();
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    const roleKey = typeof body.roleKey === "string" ? body.roleKey : "";
    const departmentCode = typeof body.departmentCode === "string" ? body.departmentCode.toUpperCase() : "";
    const isPlatformAdmin = access.session!.permissions.includes("platform.manage");
    const globalRole = ["super_admin", "director"].includes(roleKey);
    if (!isPlatformAdmin && !globalRole && departmentCode !== access.session!.departmentCode) return Response.json({ error: "You can only assign roles in your department." }, { status: 403 });
    const allowedRoles = isPlatformAdmin
      ? ["super_admin", "director", "department_head", "department_admin", "management_reviewer", "employee"]
      : ["department_head", "department_admin", "employee"];
    if (name.length < 2 || name.length > 120 || !isCompanyEmailAllowed(email) || password.length < 12 || password.length > 200 || !allowedRoles.includes(roleKey) || (!globalRole && !/^[A-Z][A-Z0-9]{1,7}$/.test(departmentCode))) {
      return Response.json({ error: `Enter a name, a password of at least 12 characters, and a valid department role. ${companyEmailHint}` }, { status: 400 });
    }
    if (globalRole && !isPlatformAdmin) return Response.json({ error: "Only platform administrators can create Super Admin or Director accounts." }, { status: 403 });
    const client = await database().connect();
    try {
      await client.query("begin");
      const { rows: [role] } = await client.query("select id from roles where organization_id=$1 and role_key=$2", [access.session!.organizationId, roleKey]);
      const { rows: [department] } = globalRole ? { rows: [null] } : await client.query("select id from departments where organization_id=$1 and code=$2", [access.session!.organizationId, departmentCode]);
      if (!role || (!globalRole && !department)) throw new Error("The requested role or department is not configured.");
      const { rows: [created] } = await client.query("insert into users(name,email,password_hash) values($1,$2,$3) returning id,name,email", [name, email, await bcrypt.hash(password, 12)]);
      await client.query("insert into user_roles(user_id,organization_id,role_id,department_id) values($1,$2,$3,$4)", [created.id, access.session!.organizationId, role.id, department?.id ?? null]);
      await client.query("insert into audit_events(organization_id,actor_id,department_id,action,entity_type,entity_id,details) values($1,$2,$3,'user.access_granted','user',$4,$5)", [access.session!.organizationId, access.session!.userId, department?.id ?? null, created.id, JSON.stringify({ email, roleKey, departmentCode: globalRole ? null : departmentCode })]);
      await client.query("commit");
      return Response.json({ ...created, role: roleKey, departmentCode: globalRole ? null : departmentCode }, { status: 201 });
    } catch (error) { await client.query("rollback"); throw error; }
    finally { client.release(); }
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (code === "23505") return Response.json({ error: "An account with this email or role assignment already exists." }, { status: 409 });
    console.error("User provisioning failed", error);
    return Response.json({ error: "The account could not be created." }, { status: 503 });
  }
}
