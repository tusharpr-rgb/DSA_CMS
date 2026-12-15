import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { readSession } from "@/lib/auth";
import { database } from "@/lib/db";

export const runtime = "nodejs";
const allowed = new Set([".pdf", ".doc", ".docx", ".xls", ".xlsx", ".csv", ".txt", ".png", ".jpg", ".jpeg"]);
export async function POST(request: NextRequest, { params }: { params: Promise<{ requestId: string }> }) {
  const session = await readSession(); if (!session) return NextResponse.json({ error: "Sign in is required." }, { status: 401 });
  try {
    const { requestId } = await params;
    const { rows: [record] } = await database().query("select source_department_id,target_department_id,organization_id from department_requests where id=$1", [requestId]);
    if (!record) return NextResponse.json({ error: "Request not found." }, { status: 404 });
    if (record.organization_id !== session.organizationId || (!session.permissions.includes("platform.manage") && record.source_department_id !== session.departmentId && record.target_department_id !== session.departmentId)) return NextResponse.json({ error: "You cannot access this request." }, { status: 403 });
    const data = await request.formData(); const files = data.getAll("files").filter((item): item is File => item instanceof File);
    if (!files.length || files.length > 5) return NextResponse.json({ error: "Choose between 1 and 5 files." }, { status: 400 });
    const folder = process.env.REQUEST_UPLOAD_DIR || join(process.cwd(), "uploads", "requests"); await mkdir(folder, { recursive: true });
    const saved = [];
    for (const file of files) {
      const extension = extname(file.name).toLowerCase();
      if (!allowed.has(extension) || file.size < 1 || file.size > 10 * 1024 * 1024) return NextResponse.json({ error: "Files must be PDF, Office, CSV, text or image files under 10 MB each." }, { status: 400 });
      const storageKey = `${randomUUID()}${extension}`; const bytes = Buffer.from(await file.arrayBuffer());
      await writeFile(join(folder, storageKey), bytes, { flag: "wx" });
      const safeName = basename(file.name).replace(/[\r\n\\/]/g, "_").slice(0, 240) || `attachment${extension}`;
      const { rows: [doc] } = await database().query("insert into department_request_documents(request_id,uploaded_by,original_name,storage_key,mime_type,size_bytes) values($1,$2,$3,$4,$5,$6) returning id,original_name,size_bytes", [requestId, session.userId, safeName, storageKey, file.type || "application/octet-stream", file.size]);
      await database().query("insert into department_request_events(request_id,actor_id,event_type,note) values($1,$2,'attachment_uploaded',$3)", [requestId, session.userId, `Attached document: ${safeName}`]);
      await database().query("insert into audit_events(organization_id,actor_id,department_id,action,entity_type,entity_id,details) values($1,$2,$3,'department_request.attachment_uploaded','department_request',$4,$5)", [record.organization_id, session.userId, record.source_department_id, requestId, JSON.stringify({ documentId: doc.id, name: safeName, size: file.size })]);
      saved.push(doc);
    }
    return NextResponse.json(saved, { status: 201 });
  } catch (error) { console.error("Request document upload failed", error); return NextResponse.json({ error: "Request attachments could not be saved." }, { status: 503 }); }
}
