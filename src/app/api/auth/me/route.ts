import { NextResponse } from "next/server";
import { readSession } from "@/lib/auth";

export async function GET() {
  const session = await readSession();
  if (!session) return NextResponse.json({ error: "Sign in is required." }, { status: 401 });
  const isExitAdmin = session.permissions.includes("platform.manage") || (["HRA", "DSA"].includes(session.departmentCode.toUpperCase()) && ["department_head", "department_admin", "super_admin", "director"].includes(session.roleKey));
  return NextResponse.json({ user: { id: session.userId, name: session.name, email: session.email, role: session.roleKey }, organizationId: session.organizationId, departmentId: session.departmentId, departmentCode: session.departmentCode, roleKey: session.roleKey, isExitAdmin, permissions: session.permissions });
}
