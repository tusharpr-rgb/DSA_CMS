import bcrypt from "bcryptjs";
import type { PoolClient } from "pg";
import { NextRequest, NextResponse } from "next/server";
import { database } from "@/lib/db";
import { decryptTotpSecret, matchTotpStep } from "@/lib/totp";
import { isCompanyEmailAllowed } from "@/lib/company-email";

export const runtime = "nodejs";

const resetMessage = "If the account is eligible, enter its Authenticator code to continue.";
const invalidMessage = "The email or Authenticator code could not be verified.";

export async function POST(request: NextRequest) {
  let client: any;
  try {
    const body = await request.json();
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const code = typeof body.code === "string" ? body.code : "";
    const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";
    if (!isCompanyEmailAllowed(email)) return NextResponse.json({ message: resetMessage });
    if (!code) return NextResponse.json({ otpRequired: true, message: resetMessage });
    if (!/^\d{6}$/.test(code) || newPassword.length < 12 || newPassword.length > 200) return NextResponse.json({ error: "Enter the six-digit Authenticator code and a password with at least 12 characters." }, { status: 400 });

    client = await database().connect();
    await client.query("begin");
    const { rows: factors } = await client.query(
      `select m.id,m.user_id,m.organization_id,m.department_id,m.secret_ciphertext,m.last_used_step,m.failed_attempts,m.locked_until
       from users u join user_department_mfa m on m.user_id=u.id
       where lower(u.email)=lower($1) and u.status='active' and m.enabled_at is not null
       order by m.created_at desc for update of m`,
      [email],
    );
    let match: { factor: (typeof factors)[number]; step: number } | null = null;
    for (const factor of factors) {
      if (factor.locked_until && new Date(factor.locked_until).getTime() > Date.now()) continue;
      const step = matchTotpStep(decryptTotpSecret(factor.secret_ciphertext), code, Number(factor.last_used_step));
      if (step !== null) { match = { factor, step }; break; }
    }
    if (!match) {
      if (factors.length) await client.query("update user_department_mfa set failed_attempts=failed_attempts+1,locked_until=case when failed_attempts+1>=5 then now()+interval '10 minutes' else locked_until end,updated_at=now() where user_id=$1 and enabled_at is not null", [factors[0].user_id]);
      await client.query("commit");
      return NextResponse.json({ error: invalidMessage }, { status: 401 });
    }

    const { rowCount } = await client.query(
      "update user_department_mfa set last_used_step=$1,failed_attempts=0,locked_until=null,updated_at=now() where id=$2 and last_used_step<$1 and enabled_at is not null",
      [match.step, match.factor.id],
    );
    if (!rowCount) { await client.query("rollback"); return NextResponse.json({ error: "That code was already used. Wait for the next code and try again." }, { status: 401 }); }
    await client.query("update users set password_hash=$1,updated_at=now() where id=$2", [await bcrypt.hash(newPassword, 12), match.factor.user_id]);
    await client.query("update password_reset_tokens set used_at=now() where user_id=$1 and used_at is null", [match.factor.user_id]);
    await client.query(
      "insert into audit_events(organization_id,actor_id,department_id,action,entity_type,entity_id,details) values($1,$2,$3,'user.password_reset','user',$4,$5)",
      [match.factor.organization_id, match.factor.user_id, match.factor.department_id, match.factor.user_id, JSON.stringify({ method: "department_authenticator" })],
    );
    await client.query("commit");
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (client) await client.query("rollback").catch(() => undefined);
    console.error("Password reset failed", error);
    return NextResponse.json({ error: "Password reset is temporarily unavailable." }, { status: 503 });
  } finally { client?.release(); }
}
