import { NextRequest, NextResponse } from "next/server";
import { createMfaPending, createSession, MFA_PENDING_COOKIE, readSession, SESSION_COOKIE, SESSION_MAX_AGE_SECONDS, type MfaPending } from "@/lib/auth";
import { database } from "@/lib/db";
import { authenticatorUri, createTotpSecret, decryptTotpSecret, encryptTotpSecret, matchTotpStep } from "@/lib/totp";

export const runtime = "nodejs";
async function finish(response: NextResponse, session: MfaPending) {
  response.cookies.set(SESSION_COOKIE, await createSession(session), { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: SESSION_MAX_AGE_SECONDS });
  response.cookies.set(MFA_PENDING_COOKIE, "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/", maxAge: 0 });
}

export async function POST(request: NextRequest) {
  const current = await readSession();
  if (!current) return NextResponse.json({ error: "Sign in is required." }, { status: 401 });
  try {
    const { departmentCode: rawCode, code: otp } = await request.json();
    const departmentCode = typeof rawCode === "string" ? rawCode.trim().toUpperCase() : "";
    const { rows: [grant] } = await database().query(
      `select d.id as department_id,d.code as department_code,r.role_key,
              r.permissions || case when d.code='HRA' and exists (
                select 1 from user_exit_process_access e
                where e.organization_id=ur.organization_id and e.user_id=u.id and e.department_id=d.id
              ) then array['hr.tasks.read','hr.tasks.update']::text[] else array[]::text[] end as permissions,
              u.id as user_id,u.name,u.email,ur.organization_id
       from departments d join user_roles ur on ur.organization_id=d.organization_id and ur.user_id=$1
       join roles r on r.id=ur.role_id join users u on u.id=ur.user_id
       where d.organization_id=$2 and d.code=$3 and d.module_status in ('active','first_module')
         and (ur.department_id=d.id or (ur.department_id is null and r.role_key in ('super_admin','director')))
         and u.status='active'
       order by case when r.role_key='super_admin' then 0 when r.role_key='director' then 1 when r.role_key='department_head' then 2 when r.role_key='department_admin' then 3 else 4 end,ur.assigned_at limit 1`,
      [current.userId, current.organizationId, departmentCode],
    );
    if (!grant) return NextResponse.json({ error: "That department is not assigned to this account." }, { status: 403 });
    const next: MfaPending = { userId: grant.user_id, organizationId: grant.organization_id, departmentId: grant.department_id, departmentCode: grant.department_code, roleKey: grant.role_key, name: grant.name, email: grant.email, permissions: grant.permissions };
    const { rows: [mfa] } = await database().query("select secret_ciphertext,enabled_at,last_used_step,failed_attempts,locked_until from user_department_mfa where user_id=$1 and department_id=$2", [next.userId, next.departmentId]);
    if (mfa?.enabled_at) {
      if (mfa.locked_until && new Date(mfa.locked_until).getTime() > Date.now()) return NextResponse.json({ error: "Authenticator access is temporarily locked. Try again later." }, { status: 429 });
      const step = typeof otp === "string" ? matchTotpStep(decryptTotpSecret(mfa.secret_ciphertext), otp, Number(mfa.last_used_step)) : null;
      if (step === null) {
        await database().query("update user_department_mfa set failed_attempts=failed_attempts+1,locked_until=case when failed_attempts+1>=5 then now()+interval '10 minutes' else locked_until end,updated_at=now() where user_id=$1 and department_id=$2", [next.userId, next.departmentId]);
        return NextResponse.json({ error: "Enter the current six-digit code for this department." }, { status: 401 });
      }
      const { rowCount } = await database().query("update user_department_mfa set last_used_step=$1,failed_attempts=0,locked_until=null,updated_at=now() where user_id=$2 and department_id=$3 and enabled_at is not null and last_used_step<$1", [step, next.userId, next.departmentId]);
      if (!rowCount) return NextResponse.json({ error: "That code was already used. Wait for a new Authenticator code." }, { status: 401 });
      const response = NextResponse.json({ department: { code: next.departmentCode } }); await finish(response, next); return response;
    }
    const secret = createTotpSecret();
    await database().query(`insert into user_department_mfa(user_id,organization_id,department_id,secret_ciphertext) values($1,$2,$3,$4)
      on conflict(user_id,department_id) do update set secret_ciphertext=excluded.secret_ciphertext,enabled_at=null,failed_attempts=0,locked_until=null,updated_at=now()`, [next.userId, next.organizationId, next.departmentId, encryptTotpSecret(secret)]);
    const response = NextResponse.json({ enrollmentRequired: true, department: { code: next.departmentCode }, setupSecret: secret, provisioningUri: authenticatorUri(secret, next.email, next.departmentCode) });
    response.cookies.set(MFA_PENDING_COOKIE, await createMfaPending(next), { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/", maxAge: 10 * 60 });
    return response;
  } catch (error) { console.error("Department switch failed", error); return NextResponse.json({ error: "Department access could not be verified." }, { status: 503 }); }
}
