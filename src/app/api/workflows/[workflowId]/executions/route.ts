import { readSession } from "@/lib/auth";
import { canViewWorkflowModule, isWorkflowAdmin } from "@/lib/workflow-auth";
import { canSeeWorkflow } from "@/lib/workflow-api";
import { getWorkflow, listExecutions, startExecution } from "@/lib/workflow-store";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ workflowId: string }> }) {
  const session = await readSession();
  if (!session) return Response.json({ error: "Sign in is required." }, { status: 401 });
  try {
    const { workflowId } = await context.params;
    const workflow = await getWorkflow(session.organizationId, workflowId);
    if (!workflow) return Response.json({ error: "Workflow not found." }, { status: 404 });
    if (!isWorkflowAdmin(session) && !canSeeWorkflow(session, workflow, canViewWorkflowModule)) {
      return Response.json({ error: "You do not have access to this workflow." }, { status: 403 });
    }
    const limit = Number(new URL(request.url).searchParams.get("limit") || 30);
    const executions = await listExecutions(session.organizationId, workflowId, Number.isFinite(limit) ? limit : 30);
    const filtered = isWorkflowAdmin(session) ? executions : executions.filter((item) => item.mode === "live");
    return Response.json({ executions: filtered });
  } catch (error) {
    console.error("Workflow executions failed", error);
    return Response.json({ error: "Execution history could not be loaded." }, { status: 503 });
  }
}

export async function POST(request: Request, context: { params: Promise<{ workflowId: string }> }) {
  const session = await readSession();
  if (!session) return Response.json({ error: "Sign in is required." }, { status: 401 });
  try {
    const { workflowId } = await context.params;
    const workflow = await getWorkflow(session.organizationId, workflowId);
    if (!workflow) return Response.json({ error: "Workflow not found." }, { status: 404 });
    const admin = isWorkflowAdmin(session);
    const allowed = admin || (canSeeWorkflow(session, workflow, canViewWorkflowModule)
      && (workflow.module === "department_request" || workflow.module === "hr_task" || workflow.department_code.toUpperCase() === session.departmentCode.toUpperCase()));
    if (!allowed) return Response.json({ error: "You cannot start this workflow." }, { status: 403 });
    if (!admin && (workflow.status !== "published" || !workflow.is_active)) {
      return Response.json({ error: "This workflow is not active." }, { status: 409 });
    }
    const body = await request.json().catch(() => ({}));
    const workflowContext = (body.context && typeof body.context === "object" ? body.context : {}) as Record<string, unknown>;
    const execution = await startExecution({
      organizationId: session.organizationId,
      workflow,
      userId: session.userId,
      userName: session.name,
      mode: "live",
      context: workflowContext,
      autoApprove: admin && workflow.module !== "exit" && body.autoApprove === true,
    });
    return Response.json({ execution }, { status: 201 });
  } catch (error) {
    console.error("Workflow execution start failed", error);
    return Response.json({ error: "The workflow could not be started." }, { status: 503 });
  }
}
