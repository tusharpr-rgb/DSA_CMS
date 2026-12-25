import { readSession } from "@/lib/auth";
import { canViewWorkflowModule, isWorkflowAdmin } from "@/lib/workflow-auth";
import { canSeeWorkflow, publicDefinition } from "@/lib/workflow-api";
import { deleteWorkflow, getWorkflow, historyWorkflow, listVersions, updateWorkflow } from "@/lib/workflow-store";

export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ workflowId: string }> }) {
  const session = await readSession();
  if (!session) return Response.json({ error: "Sign in is required." }, { status: 401 });
  try {
    const { workflowId } = await context.params;
    const workflow = await getWorkflow(session.organizationId, workflowId);
    if (!workflow) return Response.json({ error: "Workflow not found." }, { status: 404 });
    const admin = isWorkflowAdmin(session);
    if (!admin && !canSeeWorkflow(session, workflow, canViewWorkflowModule)) {
      return Response.json({ error: "You do not have access to this workflow." }, { status: 403 });
    }
    if (!admin) return Response.json({ workflow: { ...workflow, definition: publicDefinition(workflow.definition, false) }, versions: [], executions: [], canEdit: false });
    const [versions, executions] = await Promise.all([listVersions(session.organizationId, workflowId), historyWorkflow(session.organizationId, workflowId, 20)]);
    return Response.json({ workflow, versions, executions, canEdit: true });
  } catch (error) {
    console.error("Workflow load failed", error);
    return Response.json({ error: "The workflow could not be loaded." }, { status: 503 });
  }
}

export async function PUT(request: Request, context: { params: Promise<{ workflowId: string }> }) {
  const session = await readSession();
  if (!session) return Response.json({ error: "Sign in is required." }, { status: 401 });
  if (!isWorkflowAdmin(session)) return Response.json({ error: "Only DSA Super Admin can edit workflows." }, { status: 403 });
  try {
    const { workflowId } = await context.params;
    const body = await request.json();
    const workflow = await updateWorkflow(session.organizationId, workflowId, {
      name: typeof body.name === "string" ? body.name : undefined,
      description: typeof body.description === "string" ? body.description : undefined,
      module: typeof body.module === "string" ? body.module : undefined,
      department_code: typeof body.department_code === "string" ? body.department_code.toUpperCase() : undefined,
      definition: body.definition,
    }, session.userId);
    if (!workflow) return Response.json({ error: "Workflow not found." }, { status: 404 });
    return Response.json({ workflow });
  } catch (error) {
    console.error("Workflow save failed", error);
    return Response.json({ error: "The workflow draft could not be saved." }, { status: 503 });
  }
}

export async function DELETE(_request: Request, context: { params: Promise<{ workflowId: string }> }) {
  const session = await readSession();
  if (!session) return Response.json({ error: "Sign in is required." }, { status: 401 });
  if (!isWorkflowAdmin(session)) return Response.json({ error: "Only DSA Super Admin can delete workflows." }, { status: 403 });
  try {
    const { workflowId } = await context.params;
    const removed = await deleteWorkflow(session.organizationId, workflowId);
    if (!removed) return Response.json({ error: "Workflow not found." }, { status: 404 });
    return Response.json({ ok: true });
  } catch (error) {
    console.error("Workflow delete failed", error);
    return Response.json({ error: "The workflow could not be deleted." }, { status: 503 });
  }
}
