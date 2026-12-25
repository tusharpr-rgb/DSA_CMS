import { NextRequest, NextResponse } from "next/server";
import { ADMIN_SESSION_COOKIE, createSession, readSession, SESSION_COOKIE, SESSION_MAX_AGE_SECONDS } from "@/lib/auth";
import { database } from "@/lib/db";

export const runtime = "nodejs";

export async function GET() {
  const session = await readSession();
  if (!session) return NextResponse.json({ error: "Sign in is required." }, { status: 401 });
  if (!session.permissions.includes("platform.manage")) return NextResponse.json({ error: "Only Super Admin can use quick user access." }, { status: 403 });
  try {
    const { rows } = await database().query(
      `select distinct on (u.id, d.code) u.id,u.name,u.email,r.role_key,r.name as role_name,d.code as department_code,d.name as department_name,u.status
       from users u join user_roles ur on ur.user_id=u.id join roles r on r.id=ur.role_id
       left join departments d on d.id=ur.department_id
       where ur.organization_id=$1 and u.status='active'
       order by u.id, d.code, case when r.role_key in ('super_admin','director') then 0 when r.role_key='department_head' then 1 when r.role_key='department_admin' then 2 else 3 end`,
      [session.organizationId],
    );
    return NextResponse.json(rows);
  } catch (error) {
    console.error("Quick access list failed", error);
    return NextResponse.json({ error: "Users could not be loaded." }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  const current = await readSession();
  if (!current) return NextResponse.json({ error: "Sign in is required." }, { status: 401 });
  if (!current.permissions.includes("platform.manage")) return NextResponse.json({ error: "Only Super Admin can open another user's access." }, { status: 403 });
  if (current.impersonatorId) return NextResponse.json({ error: "Return to Super Admin before opening another user." }, { status: 409 });
  try {
    const body = await request.json();
    const userId = typeof body.userId === "string" ? body.userId : "";
    const departmentCode = typeof body.departmentCode === "string" ? body.departmentCode.toUpperCase() : "";
    if (!userId) return NextResponse.json({ error: "Choose a user." }, { status: 400 });
    const { rows: [target] } = await database().query(
      `select u.id,u.name,u.email,r.role_key,
              r.permissions || case when d.code='HRA' and exists (
                select 1 from user_exit_process_access e
                where e.organization_id=ur.organization_id and e.user_id=u.id and e.department_id=d.id
              ) then array['hr.tasks.read','hr.tasks.update']::text[] else array[]::text[] end as permissions,
              ur.organization_id,d.id as department_id,d.code as department_code
       from users u join user_roles ur on ur.user_id=u.id join roles r on r.id=ur.role_id
       join departments d on d.organization_id=ur.organization_id and (d.id=ur.department_id or (ur.department_id is null and d.code='HRA'))
       where u.id=$1 and ur.organization_id=$2 and u.status='active'
         and ($3='' or d.code=$3)
         and (ur.department_id=d.id or (ur.department_id is null and r.role_key in ('super_admin','director')))
       order by case when r.role_key in ('super_admin','director') then 0 when r.role_key='department_head' then 1 when r.role_key='department_admin' then 2 else 3 end,case when d.code='HRA' then 0 else 1 end,ur.assigned_at limit 1`,
      [userId, current.organizationId, departmentCode],
    );
    if (!target) return NextResponse.json({ error: "That active user was not found." }, { status: 404 });
    const originalToken = request.cookies.get(SESSION_COOKIE)?.value || "";
    const nextSession = {
      userId: String(target.id), organizationId: String(target.organization_id), departmentId: String(target.department_id), departmentCode: String(target.department_code),
      roleKey: String(target.role_key), name: String(target.name), email: String(target.email), rememberMe: true,
      permissions: Array.isArray(target.permissions) ? target.permissions.filter((item: unknown): item is string => typeof item === "string") : [],
      impersonatorId: current.userId, impersonatorName: current.name,
    };
    await database().query("insert into audit_events(organization_id,actor_id,department_id,action,entity_type,entity_id,details) values($1,$2,$3,'auth.quick_access','user',$4,$5)", [current.organizationId, current.userId, current.departmentId || null, target.id, JSON.stringify({ targetEmail: target.email, targetRole: target.role_key, targetDepartment: target.department_code, superAdmin: current.email })]);
    const response = NextResponse.json({ ok: true, user: { id: nextSession.userId, name: nextSession.name, role: nextSession.roleKey, department: nextSession.departmentCode } });
    response.cookies.set(ADMIN_SESSION_COOKIE, originalToken, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: SESSION_MAX_AGE_SECONDS });
    response.cookies.set(SESSION_COOKIE, await createSession(nextSession), { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: SESSION_MAX_AGE_SECONDS });
    return response;
  } catch (error) {
    console.error("Quick access failed", error);
    return NextResponse.json({ error: "User access could not be opened." }, { status: 503 });
  }
}
