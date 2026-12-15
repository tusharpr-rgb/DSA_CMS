import { NextResponse } from "next/server";
import { readSession } from "@/lib/auth";

export async function GET() {
  const session = await readSession();
  if (!session) return NextResponse.json({ error: "Sign in is required." }, { status: 401 });
  return NextResponse.json({ user: { id: session.userId, name: session.name, email: session.email, role: session.roleKey }, organizationId: session.organizationId, departmentId: session.departmentId, permissions: session.permissions });
}
