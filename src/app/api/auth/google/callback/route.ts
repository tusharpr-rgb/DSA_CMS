import { NextRequest, NextResponse } from "next/server";
import { createMfaPending, MFA_PENDING_COOKIE, type MfaPending } from "@/lib/auth";
import { database } from "@/lib/db";
import { isCompanyEmailAllowed } from "@/lib/company-email";
import { createTotpSecret, decryptTotpSecret, encryptTotpSecret } from "@/lib/totp";

export const runtime = "nodejs";

function fail(request: NextRequest, reason: string) {
  const response = NextResponse.redirect(new URL(`/login?google=${reason}`, request.url));
  response.cookies.set("msi_google_state", "", { httpOnly: true, path: "/", maxAge: 0 });
  return response;
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  if (params.get("error")) return fail(request, "cancelled");
  const code = params.get("code") || "";
  const state = params.get("state") || "";
  const expected = request.cookies.get("msi_google_state")?.value || "";
  const clientId = process.env.GOOGLE_CLIENT_ID || "";
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET || "";
  if (!clientId || !clientSecret) return fail(request, "unconfigured");
  if (!code || !state || !expected || state !== expected) return fail(request, "state");
  try {
    const redirectUri = process.env.GOOGLE_REDIRECT_URI || new URL("/api/auth/google/callback", request.nextUrl.origin).toString();
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, grant_type: "authorization_code" }),
    });
    if (!tokenResponse.ok) return fail(request, "token");
    const token = await tokenResponse.json() as { access_token?: string };
    if (!token.access_token) return fail(request, "token");
    const infoResponse = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", { headers: { Authorization: `Bearer ${token.access_token}` } });
    if (!infoResponse.ok) return fail(request, "userinfo");
    const info = await infoResponse.json() as { email?: string; email_verified?: boolean; name?: string };
    const email = (info.email || "").trim().toLowerCase();
    if (!email || info.email_verified !== true) return fail(request, "unverified");
    if (!isCompanyEmailAllowed(email)) return fail(request, "domain");
    const { rows: [user] } = await database().query(
      `select u.id,u.name,u.email,r.role_key,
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
    if (!user) return fail(request, "noaccount");
    const session: MfaPending = {
      userId: String(user.id), organizationId: String(user.organization_id), departmentId: String(user.department_id), departmentCode: String(user.department_code),
      roleKey: String(user.role_key), name: String(user.name), email: String(user.email), rememberMe: true,
      permissions: Array.isArray(user.permissions) ? user.permissions.filter((item: unknown): item is string => typeof item === "string") : [],
    };
    let { rows: [mfa] } = await database().query("select secret_ciphertext,enabled_at from user_department_mfa where user_id=$1 and department_id=$2", [session.userId, session.departmentId]);
    if (!mfa) {
      const secret = createTotpSecret();
      await database().query(
        "insert into user_department_mfa(user_id,organization_id,department_id,secret_ciphertext) values($1,$2,$3,$4) on conflict(user_id,department_id) do nothing",
        [session.userId, session.organizationId, session.departmentId, encryptTotpSecret(secret)],
      );
      ({ rows: [mfa] } = await database().query("select secret_ciphertext,enabled_at from user_department_mfa where user_id=$1 and department_id=$2", [session.userId, session.departmentId]));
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
    const response = NextResponse.redirect(new URL(`/login?google=${mfa?.enabled_at ? "verify" : "setup"}`, request.url));
    response.cookies.set(MFA_PENDING_COOKIE, await createMfaPending(session), { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/", maxAge: 10 * 60 });
    response.cookies.set("msi_google_state", "", { httpOnly: true, path: "/", maxAge: 0 });
    return response;
  } catch (error) {
    console.error("Google sign-in failed", error);
    return fail(request, "error");
  }
}
