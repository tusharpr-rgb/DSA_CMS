import { spawn } from "node:child_process";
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
    const python = `import sys
import qrcode
import qrcode.image.svg
uri = sys.stdin.read(2049)
if not uri.startswith("otpauth://totp/") or len(uri) > 2048:
    raise SystemExit(2)
image = qrcode.make(uri, image_factory=qrcode.image.svg.SvgPathImage, box_size=6, border=4)
sys.stdout.buffer.write(image.to_string())`;

    const svg = await new Promise<Buffer>((resolve, reject) => {
      const executable = process.env.PYTHON_PATH || (process.platform === "win32" ? "python" : "python3");
      const child = spawn(executable, ["-c", python], { stdio: ["pipe", "pipe", "pipe"] });
      const chunks: Buffer[] = [];
      const errors: Buffer[] = [];
      let size = 0;
      child.stdout.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > 512_000) { child.kill(); reject(new Error("QR output exceeded its size limit.")); return; }
        chunks.push(chunk);
      });
      child.stderr.on("data", (chunk: Buffer) => errors.push(chunk));
      child.on("error", reject);
      child.on("close", (code) => code === 0 ? resolve(Buffer.concat(chunks)) : reject(new Error(Buffer.concat(errors).toString("utf8").slice(0, 300) || "QR generator failed.")));
      child.stdin.end(uri, "utf8");
    });

    return new NextResponse(new Uint8Array(svg), {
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
