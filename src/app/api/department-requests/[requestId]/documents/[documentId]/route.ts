import { readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { readSession } from "@/lib/auth";
import { database } from "@/lib/db";

export const runtime = "nodejs";
export async function GET(request: NextRequest, { params }: { params: Promise<{ requestId: string; documentId: string }> }) {
  const session = await readSession(); if (!session) return NextResponse.json({ error: "Sign in is required." }, { status: 401 });
  try {
    const { requestId, documentId } = await params;
    const { rows: [doc] } = await database().query("select f.original_name,f.storage_key,f.mime_type,r.organization_id,r.source_department_id,r.target_department_id from department_request_documents f join department_requests r on r.id=f.request_id where f.id=$1 and f.request_id=$2", [documentId, requestId]);
    if (!doc) return NextResponse.json({ error: "Attachment not found." }, { status: 404 });
    if (doc.organization_id !== session.organizationId || (!session.permissions.includes("platform.manage") && doc.source_department_id !== session.departmentId && doc.target_department_id !== session.departmentId)) return NextResponse.json({ error: "You cannot access this attachment." }, { status: 403 });
    const folder = process.env.REQUEST_UPLOAD_DIR || join(process.cwd(), "uploads", "requests"); const bytes = await readFile(join(folder, basename(doc.storage_key)));
    return new NextResponse(bytes, { headers: { "Content-Type": doc.mime_type, "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(doc.original_name)}`, "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" } });
  } catch (error) { console.error("Request document download failed", error); return NextResponse.json({ error: "Attachment could not be downloaded." }, { status: 404 }); }
}
