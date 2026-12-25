import { NextRequest, NextResponse } from "next/server";
import { ADMIN_SESSION_COOKIE, readSession, SESSION_COOKIE, SESSION_MAX_AGE_SECONDS, verifySessionToken } from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const current = await readSession();
  const adminToken = request.cookies.get(ADMIN_SESSION_COOKIE)?.value || "";
  const admin = adminToken ? await verifySessionToken(adminToken) : null;
  if (!admin || !admin.permissions.includes("platform.manage")) {
    return NextResponse.redirect(new URL(current ? "/" : "/login", request.url), { status: 303 });
  }
  const response = NextResponse.redirect(new URL("/", request.url), { status: 303 });
  response.cookies.set(SESSION_COOKIE, adminToken, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: SESSION_MAX_AGE_SECONDS });
  response.cookies.set(ADMIN_SESSION_COOKIE, "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 0 });
  return response;
}
