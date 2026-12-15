import { NextRequest, NextResponse } from "next/server";
import { createSession, MFA_PENDING_COOKIE, readMfaPending, SESSION_COOKIE, SESSION_MAX_AGE_SECONDS } from "@/lib/auth";
import { database } from "@/lib/db";
import { decryptTotpSecret, matchTotpStep } from "@/lib/totp";

export const runtime = "nodejs";
export async function POST(request: NextRequest) {
  const pending = await readMfaPending();
  if (!pending) return NextResponse.json({ error: "Authenticator setup expired. Sign in again." }, { status: 401 });
  try {
    const { code } = await request.json();
    const { rows: [mfa] } = await database().query("select secret_ciphertext,enabled_at,last_used_step,failed_attempts,locked_until from user_department_mfa where user_id=$1 and department_id=$2", [pending.userId, pending.departmentId]);
    if (!mfa || mfa.enabled_at) return NextResponse.json({ error: "This department enrollment is no longer pending. Sign in again." }, { status: 409 });
    if (mfa.locked_until && new Date(mfa.locked_until).getTime() > Date.now()) return NextResponse.json({ error: "Authenticator setup is temporarily locked. Sign in again later." }, { status: 429 });
    const step = typeof code === "string" ? matchTotpStep(decryptTotpSecret(mfa.secret_ciphertext), code, Number(mfa.last_used_step)) : null;
    if (step === null) {
      await database().query("update user_department_mfa set failed_attempts=failed_attempts+1,locked_until=case when failed_attempts+1>=5 then now()+interval '10 minutes' else locked_until end,updated_at=now() where user_id=$1 and department_id=$2", [pending.userId, pending.departmentId]);
      return NextResponse.json({ error: "The code did not match. Check the Authenticator for this department." }, { status: 401 });
    }
    const { rowCount } = await database().query("update user_department_mfa set enabled_at=now(),last_used_step=$1,failed_attempts=0,locked_until=null,updated_at=now() where user_id=$2 and department_id=$3 and enabled_at is null and last_used_step<$1", [step, pending.userId, pending.departmentId]);
    if (!rowCount) return NextResponse.json({ error: "That Authenticator code was already used. Try the next code." }, { status: 401 });
    await database().query("insert into audit_events(organization_id,actor_id,department_id,action,entity_type,entity_id,details) values($1,$2,$3,'user.department_mfa_enrolled','user',$4,$5)", [pending.organizationId, pending.userId, pending.departmentId, pending.userId, JSON.stringify({ departmentCode: pending.departmentCode })]);
    const response = NextResponse.json({ user: { id: pending.userId, name: pending.name, email: pending.email, role: pending.roleKey }, department: { code: pending.departmentCode }, enrollmentComplete: true });
    const token = await createSession(pending);
    response.cookies.set(SESSION_COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: SESSION_MAX_AGE_SECONDS });
    response.cookies.set(MFA_PENDING_COOKIE, "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/", maxAge: 0 });
    return response;
  } catch (error) { console.error("Authenticator enrollment failed", error); return NextResponse.json({ error: "Authenticator enrollment could not be completed." }, { status: 503 }); }
}
