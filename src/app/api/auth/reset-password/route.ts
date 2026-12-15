import { createHash } from "node:crypto";
import bcrypt from "bcryptjs";
import type { PoolClient } from "pg";
import { NextRequest, NextResponse } from "next/server";
import { database } from "@/lib/db";
import { decryptTotpSecret, matchTotpStep } from "@/lib/totp";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  let client: any;
  try {
    const { token, password, code } = await request.json();
    if (typeof token !== "string" || token.length < 30 || typeof password !== "string" || password.length < 12 || password.length > 200 || typeof code !== "string" || !/^\d{6}$/.test(code)) return NextResponse.json({ error: "Use a valid reset link, Authenticator code, and a password with at least 12 characters." }, { status: 400 });
    const tokenHash = createHash("sha256").update(token).digest("hex");
    client = await database().connect();
    await client.query("begin");
    const { rows: [record] } = await client.query("select id,user_id from password_reset_tokens where token_hash=$1 and used_at is null and expires_at>now() for update", [tokenHash]);
    if (!record) { await client.query("rollback"); return NextResponse.json({ error: "This reset link has expired or was already used." }, { status: 400 }); }
    const { rows: factors } = await client.query("select id,organization_id,department_id,secret_ciphertext,last_used_step,locked_until from user_department_mfa where user_id=$1 and enabled_at is not null order by created_at desc for update", [record.user_id]);
    let matched: { factor: (typeof factors)[number]; step: number } | null = null;
    for (const factor of factors) {
      if (factor.locked_until && new Date(factor.locked_until).getTime() > Date.now()) continue;
      const step = matchTotpStep(decryptTotpSecret(factor.secret_ciphertext), code, Number(factor.last_used_step));
      if (step !== null) { matched = { factor, step }; break; }
    }
    if (!matched) {
      await client.query("update user_department_mfa set failed_attempts=failed_attempts+1,locked_until=case when failed_attempts+1>=5 then now()+interval '10 minutes' else locked_until end,updated_at=now() where user_id=$1 and enabled_at is not null", [record.user_id]);
      await client.query("commit");
      return NextResponse.json({ error: "The Authenticator code could not be verified." }, { status: 401 });
    }
    const { rowCount } = await client.query("update user_department_mfa set last_used_step=$1,failed_attempts=0,locked_until=null,updated_at=now() where id=$2 and last_used_step<$1", [matched.step, matched.factor.id]);
    if (!rowCount) { await client.query("rollback"); return NextResponse.json({ error: "That code was already used. Wait for the next code." }, { status: 401 }); }
    await client.query("update users set password_hash=$1,updated_at=now() where id=$2", [await bcrypt.hash(password, 12), record.user_id]);
    await client.query("update password_reset_tokens set used_at=now() where user_id=$1 and used_at is null", [record.user_id]);
    await client.query("insert into audit_events(organization_id,actor_id,department_id,action,entity_type,entity_id,details) values($1,$2,$3,'user.password_reset','user',$4,$5)", [matched.factor.organization_id, record.user_id, matched.factor.department_id, record.user_id, JSON.stringify({ method: "reset_link_and_authenticator" })]);
    await client.query("commit");
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (client) await client.query("rollback").catch(() => undefined);
    console.error("Password reset failed", error);
    return NextResponse.json({ error: "Password reset is temporarily unavailable." }, { status: 503 });
  } finally { client?.release(); }
}
