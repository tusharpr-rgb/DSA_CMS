import QRCode from "qrcode";
import { NextResponse } from "next/server";
import { readMfaPending } from "@/lib/auth";
import { database } from "@/lib/db";
import { authenticatorUri, decryptTotpSecret } from "@/lib/totp";

export const runtime = "nodejs";

export async function GET() {
  const pending = await readMfaPending();
  if (!pending) return NextResponse.json({ error: "Authenticator setup expired. Sign in again." }, { status: 401 });

  try {
    const { rows: [mfa] } = await database().query(
      "select secret_ciphertext from user_department_mfa where user_id=$1 and department_id=$2 and enabled_at is null",
      [pending.userId, pending.departmentId],
    );
    if (!mfa) return NextResponse.json({ error: "Authenticator setup is no longer pending." }, { status: 409 });

    const uri = authenticatorUri(decryptTotpSecret(mfa.secret_ciphertext), pending.email, pending.departmentCode);
    const svg = await QRCode.toString(uri, { type: "svg", errorCorrectionLevel: "M", margin: 2, width: 256 });
    return new NextResponse(svg, {
      headers: {
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      },
    });
  } catch (error) {
    console.error("Authenticator QR generation failed", error);
    return NextResponse.json({ error: "The Authenticator QR could not be generated." }, { status: 503 });
  }
}
