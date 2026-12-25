import { readSession } from "@/lib/auth";
import { isWorkflowAdmin } from "@/lib/workflow-auth";
import { getWorkflow, startExecution } from "@/lib/workflow-store";

export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ workflowId: string }> }) {
  const session = await readSession();
  if (!session) return Response.json({ error: "Sign in is required." }, { status: 401 });
  if (!isWorkflowAdmin(session)) return Response.json({ error: "Only DSA Super Admin can test workflows." }, { status: 403 });
  try {
    const { workflowId } = await context.params;
    const body = await request.json().catch(() => ({}));
    const workflow = await getWorkflow(session.organizationId, workflowId);
    if (!workflow) return Response.json({ error: "Workflow not found." }, { status: 404 });
    const testContext = (body.context && typeof body.context === "object" ? body.context : {}) as Record<string, unknown>;
    const execution = await startExecution({
      organizationId: session.organizationId,
      workflow,
      userId: session.userId,
      userName: session.name,
      mode: "test",
      context: testContext,
      definitionOverride: workflow.definition,
      versionId: null,
      versionNumber: null,
    });
    return Response.json({ execution }, { status: 201 });
  } catch (error) {
    console.error("Workflow test failed", error);
    return Response.json({ error: "The workflow test could not run." }, { status: 503 });
  }
}
