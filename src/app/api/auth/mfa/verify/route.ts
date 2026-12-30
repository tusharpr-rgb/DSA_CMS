import { NextRequest, NextResponse } from "next/server";
import { createSession, MFA_PENDING_COOKIE, readMfaPending, SESSION_COOKIE, SESSION_MAX_AGE_SECONDS } from "@/lib/auth";
import { database } from "@/lib/db";
import { decryptTotpSecret, matchTotpStep } from "@/lib/totp";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const pending = await readMfaPending();
  if (!pending) return NextResponse.json({ error: "Verification expired. Sign in again." }, { status: 401 });
  try {
    const body = await request.json() as { code?: unknown };
    const code = typeof body.code === "string" ? body.code : "";
    const { rows: [factor] } = await database().query(
      "select secret_ciphertext,enabled_at,last_used_step,failed_attempts,locked_until from user_department_mfa where user_id=$1 and department_id=$2",
      [pending.userId, pending.departmentId],
    );
    if (!factor?.enabled_at) return NextResponse.json({ error: "Finish Authenticator setup before signing in." }, { status: 409 });
    if (factor.locked_until && new Date(factor.locked_until).getTime() > Date.now()) {
      return NextResponse.json({ error: "Too many incorrect codes. Try again in 10 minutes." }, { status: 429 });
    }
    const step = matchTotpStep(decryptTotpSecret(factor.secret_ciphertext), code, Number(factor.last_used_step));
    if (step === null) {
      await database().query(
        "update user_department_mfa set failed_attempts=failed_attempts+1,locked_until=case when failed_attempts+1>=5 then now()+interval '10 minutes' else locked_until end,updated_at=now() where user_id=$1 and department_id=$2",
        [pending.userId, pending.departmentId],
      );
      return NextResponse.json({ error: "That code did not match. Check Google Authenticator and try the current six-digit code." }, { status: 401 });
    }
    const { rowCount } = await database().query(
      "update user_department_mfa set last_used_step=$1,failed_attempts=0,locked_until=null,updated_at=now() where user_id=$2 and department_id=$3 and enabled_at is not null and last_used_step<$1",
      [step, pending.userId, pending.departmentId],
    );
    if (!rowCount) return NextResponse.json({ error: "That code was already used. Wait for the next code." }, { status: 401 });
    await database().query(
      "insert into audit_events(organization_id,actor_id,department_id,action,entity_type,entity_id,details) values($1,$2,$3,'auth.signin','user',$4,$5)",
      [pending.organizationId, pending.userId, pending.departmentId || null, pending.userId, JSON.stringify({ method: "authenticator" })],
    );
    const response = NextResponse.json({ department: { code: pending.departmentCode } });
    response.cookies.set(SESSION_COOKIE, await createSession(pending), { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: SESSION_MAX_AGE_SECONDS });
    response.cookies.set(MFA_PENDING_COOKIE, "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/", maxAge: 0 });
    return response;
  } catch (error) {
    console.error("Authenticator verification failed", error);
    return NextResponse.json({ error: "Verification is temporarily unavailable." }, { status: 503 });
  }
}
