import { NextResponse } from "next/server";
import { readMfaPending } from "@/lib/auth";
import { database } from "@/lib/db";
import { decryptTotpSecret } from "@/lib/totp";

export const runtime = "nodejs";

export async function GET() {
  const pending = await readMfaPending();
  if (!pending) return NextResponse.json({ error: "Verification expired. Sign in again." }, { status: 401 });
  try {
    const { rows: [factor] } = await database().query(
      "select secret_ciphertext,enabled_at from user_department_mfa where user_id=$1 and department_id=$2",
      [pending.userId, pending.departmentId],
    );
    if (!factor) return NextResponse.json({ error: "Authenticator setup is unavailable. Sign in again." }, { status: 409 });
    return NextResponse.json({
      enrollmentRequired: !factor.enabled_at,
      department: pending.departmentCode,
      email: pending.email,
      secret: factor.enabled_at ? null : decryptTotpSecret(factor.secret_ciphertext),
    }, { headers: { "Cache-Control": "private, no-store, max-age=0" } });
  } catch (error) {
    console.error("Authenticator status could not be loaded", error);
    return NextResponse.json({ error: "Verification is temporarily unavailable." }, { status: 503 });
  }
}
