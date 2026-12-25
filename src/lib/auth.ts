import { cookies } from "next/headers";
import { jwtVerify, SignJWT } from "jose";

export const SESSION_COOKIE = "msi_cmas_session";
export const SESSION_MAX_AGE_SECONDS = 120 * 24 * 60 * 60;
export type Session = { userId: string; organizationId: string; departmentId: string; departmentCode: string; roleKey: string; name: string; email: string; permissions: string[]; rememberMe?: boolean; impersonatorId?: string; impersonatorName?: string };
export const ADMIN_SESSION_COOKIE = "msi_cmas_admin_session";
export type MfaPending = Omit<Session, "departmentId" | "departmentCode"> & { departmentId: string; departmentCode: string };
export const MFA_PENDING_COOKIE = "msi_cmas_mfa_pending";

function secret() {
  const value = process.env.SESSION_SECRET;
  if (!value || value.length < 32) throw new Error("SESSION_SECRET must be set to at least 32 characters.");
  return new TextEncoder().encode(value);
}

export async function createSession(session: Session) {
  return new SignJWT({ ...session, rememberMe: true }).setProtectedHeader({ alg: "HS256" }).setSubject(session.userId).setIssuedAt().setExpirationTime("120d").sign(secret());
}

export async function verifySessionToken(token: string): Promise<Session | null> {
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"] });
    if (typeof payload.sub !== "string" || typeof payload.organizationId !== "string" || typeof payload.roleKey !== "string") return null;
    return {
      userId: payload.sub,
      organizationId: payload.organizationId,
      departmentId: typeof payload.departmentId === "string" ? payload.departmentId : "",
      departmentCode: typeof payload.departmentCode === "string" ? payload.departmentCode : "",
      roleKey: payload.roleKey,
      name: typeof payload.name === "string" ? payload.name : "MSI user",
      email: typeof payload.email === "string" ? payload.email : "",
      permissions: Array.isArray(payload.permissions) ? payload.permissions.filter((item): item is string => typeof item === "string") : [],
      rememberMe: payload.rememberMe === true,
      impersonatorId: typeof payload.impersonatorId === "string" ? payload.impersonatorId : undefined,
      impersonatorName: typeof payload.impersonatorName === "string" ? payload.impersonatorName : undefined,
    };
  } catch {
    return null;
  }
}

export async function readSession(): Promise<Session | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return verifySessionToken(token);
}

export async function createMfaPending(pending: MfaPending) {
  return new SignJWT({ ...pending, purpose: "mfa-enrollment" }).setProtectedHeader({ alg: "HS256" }).setSubject(pending.userId).setIssuedAt().setExpirationTime("10m").sign(secret());
}

export async function readMfaPending(): Promise<MfaPending | null> {
  const token = (await cookies()).get(MFA_PENDING_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"] });
    if (payload.purpose !== "mfa-enrollment" || typeof payload.sub !== "string" || typeof payload.organizationId !== "string" || typeof payload.departmentId !== "string" || typeof payload.departmentCode !== "string" || typeof payload.roleKey !== "string") return null;
    return { userId: payload.sub, organizationId: payload.organizationId, departmentId: payload.departmentId, departmentCode: payload.departmentCode, roleKey: payload.roleKey, name: typeof payload.name === "string" ? payload.name : "MSI user", email: typeof payload.email === "string" ? payload.email : "", permissions: Array.isArray(payload.permissions) ? payload.permissions.filter((item): item is string => typeof item === "string") : [], rememberMe: payload.rememberMe === true };
  } catch { return null; }
}

export async function requirePermission(permission: string) {
  const session = await readSession();
  if (!session) return { session: null, response: Response.json({ error: "Sign in is required." }, { status: 401 }) };
  if (!session.permissions.includes(permission) && !session.permissions.includes("platform.manage")) {
    return { session, response: Response.json({ error: "You do not have permission for this action." }, { status: 403 }) };
  }
  return { session, response: null };
}

export async function requireUserManagement() {
  const session = await readSession();
  if (!session) return { session: null, response: Response.json({ error: "Sign in is required." }, { status: 401 }) };
  if (!["users.manage", "department.users.manage"].some((permission) => session.permissions.includes(permission)) && !session.permissions.includes("platform.manage")) {
    return { session, response: Response.json({ error: "You cannot manage accounts in this department." }, { status: 403 }) };
  }
  return { session, response: null };
}
