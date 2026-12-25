import { readSession } from "@/lib/auth";
import { isWorkflowAdmin } from "@/lib/workflow-auth";
import { getWorkflow, setWorkflowActive } from "@/lib/workflow-store";

export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ workflowId: string }> }) {
  const session = await readSession();
  if (!session) return Response.json({ error: "Sign in is required." }, { status: 401 });
  if (!isWorkflowAdmin(session)) return Response.json({ error: "Only DSA Super Admin can activate or deactivate workflows." }, { status: 403 });
  try {
    const { workflowId } = await context.params;
    const body = await request.json().catch(() => ({}));
    const active = body.active !== false;
    const result = await setWorkflowActive(session.organizationId, workflowId, active, session.userId, session.name);
    if ("error" in result && result.error) return Response.json({ error: result.error }, { status: result.status || 400 });
    return Response.json({ ...result, workflow: await getWorkflow(session.organizationId, workflowId) });
  } catch (error) {
    console.error("Workflow activation failed", error);
    return Response.json({ error: "The workflow activation state could not be changed." }, { status: 503 });
  }
}
