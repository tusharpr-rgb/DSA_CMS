import { SignJWT } from "jose";
import { readSession, type Session } from "@/lib/auth";
import type { NextRequest } from "next/server";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ path: string[] }> };

function serviceSecret(): Uint8Array {
  const secret = process.env.EXIT_SERVICE_SECRET;
  if (!secret || secret.length < 32) throw new Error("EXIT_SERVICE_SECRET must contain at least 32 characters.");
  return new TextEncoder().encode(secret);
}

async function signedActor(session: Session): Promise<string> {
  return new SignJWT({
    organizationId: session.organizationId,
    departmentCode: session.departmentCode,
    roleKey: session.roleKey,
    permissions: session.permissions,
    name: session.name,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer("dsa-cmas")
    .setAudience("dsa-exit-service")
    .setSubject(session.userId)
    .setIssuedAt()
    .setExpirationTime("60s")
    .sign(serviceSecret());
}

function isPublicRoute(method: string, path: string): boolean {
  if (method === "GET" && path === "public/form-options") return true;
  if (method === "POST" && ["public/exit-requests", "public/track"].includes(path)) return true;
  return method === "POST" && /^public\/exit-requests\/[A-Z0-9-]+\/(attachments|resubmit)$/i.test(path);
}

function requiredAction(method: string, parts: string[]): "read" | "create" | "update" | null {
  if (parts[0] === "cases") {
    if (method === "GET" && (parts.length === 1 || parts.length === 2 || (parts.length === 3 && /^document\.(pdf|docx)$/.test(parts[2])))) return "read";
    if (method === "POST" && parts.length === 1) return "create";
    if (method === "POST" && parts.length === 3 && parts[2] === "actions") return "update";
    if (method === "PATCH" && parts.length === 4 && parts[2] === "sections") return "update";
  }
  if (parts[0] === "email-templates") {
    if (method === "GET" && parts.length === 1) return "read";
    if (method === "PATCH" && parts.length === 2) return "update";
  }
  if (parts[0] === "email-deliveries" && method === "GET" && parts.length === 1) return "read";
  if (parts[0] === "attachments" && parts[1] === "case" && method === "POST" && parts.length === 3) return "update";
  if (parts[0] === "attachments" && method === "GET" && parts.length === 3 && parts[2] === "download") return "read";
  return null;
}

function mayUseExit(session: Session, action: "read" | "create" | "update"): boolean {
  if (session.permissions.includes("platform.manage")) return true;
  if (session.departmentCode.toUpperCase() !== "HRA") return false;
  return session.permissions.includes(`hr.tasks.${action}`)
    || session.permissions.includes(`department.tasks.${action}`);
}

function copyResponseHeaders(source: Headers): Headers {
  const headers = new Headers();
  for (const name of ["content-type", "content-disposition", "cache-control", "x-content-type-options"]) {
    const value = source.get(name);
    if (value) headers.set(name, value);
  }
  return headers;
}

async function handle(request: NextRequest, context: RouteContext): Promise<Response> {
  const { path: parts } = await context.params;
  if (!parts.length || parts.some((part) => part === "." || part === ".." || !/^[A-Za-z0-9_.-]+$/.test(part))) {
    return Response.json({ error: "Invalid exit-service path." }, { status: 400 });
  }
  const path = parts.join("/");
  const publicRoute = isPublicRoute(request.method, path);
  let token: string | null = null;
  if (!publicRoute) {
    const action = requiredAction(request.method, parts);
    if (!action) return Response.json({ error: "Exit-service route was not found." }, { status: 404 });
    const session = await readSession();
    if (!session) return Response.json({ error: "Sign in is required." }, { status: 401 });
    if (!mayUseExit(session, action)) {
      return Response.json({ error: "Only HR and DSA Super Admin may use Exit Process." }, { status: 403 });
    }
    if (!process.env.EXIT_SERVICE_SECRET || process.env.EXIT_SERVICE_SECRET.length < 32) {
      return Response.json({ error: "Exit Process authentication is unavailable." }, { status: 503 });
    }
    token = await signedActor(session);
  }

  const baseUrl = process.env.EXIT_SERVICE_URL;
  if (!baseUrl) return Response.json({ error: "EXIT_SERVICE_URL is not configured." }, { status: 503 });
  const headers = new Headers();
  const contentType = request.headers.get("content-type");
  if (contentType) headers.set("content-type", contentType);
  if (token) headers.set("authorization", `Bearer ${token}`);

  const declaredLength = Number(request.headers.get("content-length") || 0);
  if (declaredLength > 11 * 1024 * 1024) {
    return Response.json({ error: "Request body is too large." }, { status: 413 });
  }
  const body = ["GET", "HEAD"].includes(request.method) ? undefined : await request.arrayBuffer();
  if (body && body.byteLength > 11 * 1024 * 1024) {
    return Response.json({ error: "Request body is too large." }, { status: 413 });
  }
  try {
    const upstream = await fetch(`${baseUrl.replace(/\/+$/, "")}/api/${path}${request.nextUrl.search}`, {
      method: request.method,
      headers,
      body,
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(20_000),
    });
    return new Response(await upstream.arrayBuffer(), {
      status: upstream.status,
      headers: copyResponseHeaders(upstream.headers),
    });
  } catch (error) {
    if (error instanceof TypeError || error instanceof DOMException) {
      console.error("Exit-service request failed.", error);
      return Response.json({ error: "Exit Process service is unavailable." }, { status: 503 });
    }
    throw error;
  }
}

export const GET = handle;
export const POST = handle;
export const PATCH = handle;
