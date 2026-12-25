import { readSession } from "@/lib/auth";
import { canViewWorkflowModule, isWorkflowAdmin } from "@/lib/workflow-auth";
import { actOnExecution, getExecution, getWorkflow } from "@/lib/workflow-store";

export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ executionId: string }> }) {
  const session = await readSession();
  if (!session) return Response.json({ error: "Sign in is required." }, { status: 401 });
  try {
    const { executionId } = await context.params;
    const body = await request.json().catch(() => ({}));
    const action = body.action === "reject" ? "reject" : body.action === "approve" ? "approve" : "";
    if (!action) return Response.json({ error: "Choose approve or reject." }, { status: 400 });
    const execution = await getExecution(session.organizationId, executionId);
    if (!execution) return Response.json({ error: "Execution not found." }, { status: 404 });
    const admin = isWorkflowAdmin(session);
    const workflow = await getWorkflow(session.organizationId, execution.workflow_id);
    if (!admin) {
      if (execution.mode !== "live" || !workflow || !canViewWorkflowModule(session, workflow.module, workflow.department_code)) {
        return Response.json({ error: "You do not have access to this execution." }, { status: 403 });
      }
    }
    const result = await actOnExecution({
      organizationId: session.organizationId,
      executionId,
      action,
      note: typeof body.note === "string" ? body.note : "",
      userId: session.userId,
      userName: session.name,
      authorized: admin,
    });
    if ("error" in result && result.error) return Response.json({ error: result.error }, { status: result.status || 400 });
    return Response.json({ execution: result.execution });
  } catch (error) {
    console.error("Workflow execution action failed", error);
    return Response.json({ error: "The workflow action could not be completed." }, { status: 503 });
  }
}
