import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { createMfaPending, MFA_PENDING_COOKIE, type MfaPending } from "@/lib/auth";
import { database } from "@/lib/db";
import { createTotpSecret, decryptTotpSecret, encryptTotpSecret } from "@/lib/totp";
import { companyEmailHint, isCompanyEmailAllowed } from "@/lib/company-email";

export const runtime = "nodejs";

function sessionValues(user: Record<string, unknown>): MfaPending {
  return { userId: String(user.id), organizationId: String(user.organization_id), departmentId: String(user.department_id), departmentCode: String(user.department_code), roleKey: String(user.role_key), name: String(user.name), email: String(user.email), permissions: Array.isArray(user.permissions) ? user.permissions.filter((item): item is string => typeof item === "string") : [] };
}
export async function POST(request: NextRequest) {
  try {
    const { email: rawEmail, password } = await request.json();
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
       join departments d on d.organization_id=o.id and (d.id=ur.department_id or (ur.department_id is null and r.role_key in ('super_admin','director') and d.code='DSA'))
       where lower(u.email)=lower($1) and u.status='active' and o.status='active' and d.module_status in ('active','first_module')
         and (ur.department_id=d.id or (ur.department_id is null and r.role_key in ('super_admin','director')))
       order by case when r.role_key='super_admin' then 0 when r.role_key='director' then 1 when r.role_key='department_head' then 2 when r.role_key='department_admin' then 3 else 4 end,ur.assigned_at limit 1`,
      [email],
    );
    if (!user) return NextResponse.json({ error: "Email is incorrect, or no department is assigned." }, { status: 401 });
    const passwordMatch = await bcrypt.compare(password, user.password_hash);
    if (!passwordMatch) return NextResponse.json({ error: "Email or password is incorrect." }, { status: 401 });
    const session = { ...sessionValues(user), rememberMe: true };
    let { rows: [mfa] } = await database().query(
      "select secret_ciphertext,enabled_at from user_department_mfa where user_id=$1 and department_id=$2",
      [session.userId, session.departmentId],
    );
    if (!mfa) {
      const secret = createTotpSecret();
      await database().query(
        "insert into user_department_mfa(user_id,organization_id,department_id,secret_ciphertext) values($1,$2,$3,$4) on conflict(user_id,department_id) do nothing",
        [session.userId, session.organizationId, session.departmentId, encryptTotpSecret(secret)],
      );
      ({ rows: [mfa] } = await database().query(
        "select secret_ciphertext,enabled_at from user_department_mfa where user_id=$1 and department_id=$2",
        [session.userId, session.departmentId],
      ));
    }
    if (mfa && !mfa.enabled_at) {
      try {
        decryptTotpSecret(mfa.secret_ciphertext);
      } catch {
        await database().query(
          "update user_department_mfa set secret_ciphertext=$1,failed_attempts=0,locked_until=null,updated_at=now() where user_id=$2 and department_id=$3 and enabled_at is null",
          [encryptTotpSecret(createTotpSecret()), session.userId, session.departmentId],
        );
      }
    }
    const enrollmentRequired = !mfa?.enabled_at;
    const response = NextResponse.json({
      mfaRequired: !enrollmentRequired,
      enrollmentRequired,
      department: { code: session.departmentCode },
    });
    response.cookies.set(MFA_PENDING_COOKIE, await createMfaPending(session), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      path: "/",
      maxAge: 10 * 60,
    });
    return response;
  } catch (error) {
    console.error("Sign-in failed", error);
    return NextResponse.json({ error: "Sign-in is unavailable. Check the database and session configuration." }, { status: 503 });
  }
}
