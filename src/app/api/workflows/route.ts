import { readSession } from "@/lib/auth";
import { canViewWorkflowModule, isWorkflowAdmin } from "@/lib/workflow-auth";
import { publicDefinition } from "@/lib/workflow-api";
import { createWorkflow, listWorkflows } from "@/lib/workflow-store";
import type { WorkflowRecord } from "@/lib/workflow-types";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const session = await readSession();
  if (!session) return Response.json({ error: "Sign in is required." }, { status: 401 });
  try {
    const url = new URL(request.url);
    const module = url.searchParams.get("module") || undefined;
    const departmentCode = url.searchParams.get("department") || undefined;
    const admin = isWorkflowAdmin(session);
    let workflows = await listWorkflows(session.organizationId, admin ? { module, departmentCode } : { module, departmentCode: departmentCode || session.departmentCode });
    if (!admin) {
      workflows = workflows
        .filter((item: WorkflowRecord) => item.status === "published" && item.is_active && canViewWorkflowModule(session, item.module, item.department_code))
        .map((item: WorkflowRecord) => ({ ...item, definition: publicDefinition(item.definition, false), description: item.description }));
      return Response.json({ workflows, canEdit: false, isAdmin: false });
    }
    return Response.json({ workflows, canEdit: true, isAdmin: true });
  } catch (error) {
    console.error("Workflow list failed", error);
    return Response.json({ error: "Workflows could not be loaded." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const session = await readSession();
  if (!session) return Response.json({ error: "Sign in is required." }, { status: 401 });
  if (!isWorkflowAdmin(session)) return Response.json({ error: "Only DSA Super Admin can create workflows." }, { status: 403 });
  try {
    const body = await request.json();
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (name.length < 2 || name.length > 160) return Response.json({ error: "Enter a workflow name between 2 and 160 characters." }, { status: 400 });
    const module = typeof body.module === "string" && body.module ? body.module : "general";
    const departmentCode = typeof body.department_code === "string" ? body.department_code.toUpperCase().slice(0, 20) : "";
    const id = await createWorkflow(session.organizationId, {
      name,
      description: typeof body.description === "string" ? body.description : "",
      module,
      department_code: departmentCode,
      definition: body.definition,
    }, session.userId);
    return Response.json({ id }, { status: 201 });
  } catch (error) {
    console.error("Workflow create failed", error);
    return Response.json({ error: "The workflow could not be created." }, { status: 503 });
  }
}
