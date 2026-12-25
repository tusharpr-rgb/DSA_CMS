import { readSession } from "@/lib/auth";
import { canViewWorkflowModule, isWorkflowAdmin } from "@/lib/workflow-auth";
import { getExecution, getWorkflow } from "@/lib/workflow-store";

export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ executionId: string }> }) {
  const session = await readSession();
  if (!session) return Response.json({ error: "Sign in is required." }, { status: 401 });
  try {
    const { executionId } = await context.params;
    const execution = await getExecution(session.organizationId, executionId);
    if (!execution) return Response.json({ error: "Execution not found." }, { status: 404 });
    if (!isWorkflowAdmin(session)) {
      if (execution.mode !== "live") return Response.json({ error: "You do not have access to this execution." }, { status: 403 });
      const workflow = await getWorkflow(session.organizationId, execution.workflow_id);
      if (!workflow || !canViewWorkflowModule(session, workflow.module, workflow.department_code)) {
        return Response.json({ error: "You do not have access to this execution." }, { status: 403 });
      }
    }
    return Response.json({ execution });
  } catch (error) {
    console.error("Workflow execution load failed", error);
    return Response.json({ error: "The execution could not be loaded." }, { status: 503 });
  }
}
