import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { createMfaPending, createSession, MFA_PENDING_COOKIE, SESSION_COOKIE, SESSION_MAX_AGE_SECONDS, type MfaPending } from "@/lib/auth";
import { database } from "@/lib/db";
import { authenticatorUri, createTotpSecret, decryptTotpSecret, encryptTotpSecret, matchTotpStep } from "@/lib/totp";
import { companyEmailHint, isCompanyEmailAllowed } from "@/lib/company-email";

export const runtime = "nodejs";

function sessionValues(user: Record<string, unknown>): MfaPending {
  return { userId: String(user.id), organizationId: String(user.organization_id), departmentId: String(user.department_id), departmentCode: String(user.department_code), roleKey: String(user.role_key), name: String(user.name), email: String(user.email), permissions: Array.isArray(user.permissions) ? user.permissions.filter((item): item is string => typeof item === "string") : [] };
}
async function finishLogin(response: NextResponse, session: MfaPending, clearPending = true) {
  const token = await createSession(session);
  response.cookies.set(SESSION_COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: SESSION_MAX_AGE_SECONDS });
  if (clearPending) response.cookies.set(MFA_PENDING_COOKIE, "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 0 });
}

export async function POST(request: NextRequest) {
  try {
    const { email: rawEmail, password, code: otp } = await request.json();
    if (typeof rawEmail !== "string" || typeof password !== "string" || password.length > 200) return NextResponse.json({ error: "Email and password are required." }, { status: 400 });
    const email = rawEmail.trim().toLowerCase();
    if (!isCompanyEmailAllowed(email)) return NextResponse.json({ error: companyEmailHint }, { status: 400 });
    const { rows: [user] } = await database().query(
      `select u.id,u.name,u.email,u.password_hash,r.role_key,
              r.permissions || case when d.code='HRA' and exists (
                select 1 from user_exit_process_access e
                where e.organization_id=ur.organization_id and e.user_id=u.id and e.department_id=d.id
              ) then array['hr.tasks.read','hr.tasks.update']::text[] else array[]::text[] end as permissions,
              ur.organization_id,d.id as department_id,d.code as department_code
       from users u
       join user_roles ur on ur.user_id=u.id
       join organizations o on o.id=ur.organization_id
       join roles r on r.id=ur.role_id
       join departments d on d.organization_id=o.id and (d.id=ur.department_id or (ur.department_id is null and d.code='HRA'))
       where lower(u.email)=lower($1) and u.status='active' and o.status='active' and d.module_status in ('active','first_module')
         and (ur.department_id=d.id or (ur.department_id is null and r.role_key in ('super_admin','director')))
       order by case when r.role_key='super_admin' then 0 when r.role_key='director' then 1 when r.role_key='department_head' then 2 when r.role_key='department_admin' then 3 else 4 end,case when d.code='HRA' then 0 else 1 end,ur.assigned_at limit 1`,
      [email],
    );
    if (!user) return NextResponse.json({ error: "Email is incorrect, or no department is assigned." }, { status: 401 });
    const passwordMatch = await bcrypt.compare(password, user.password_hash);
    if (!passwordMatch) return NextResponse.json({ error: "Email or password is incorrect." }, { status: 401 });
    const session = { ...sessionValues(user), rememberMe: true };
    const response = NextResponse.json({ user: { id: session.userId, name: session.name, email: session.email, role: session.roleKey }, department: { code: session.departmentCode } });
    await finishLogin(response, session);
    return response;
  } catch (error) {
    console.error("Sign-in failed", error);
    return NextResponse.json({ error: "Sign-in is unavailable. Check the database and session configuration." }, { status: 503 });
  }
}
