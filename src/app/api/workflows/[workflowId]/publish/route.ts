import { readSession } from "@/lib/auth";
import { isWorkflowAdmin } from "@/lib/workflow-auth";
import { getWorkflow, publishWorkflow } from "@/lib/workflow-store";

export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ workflowId: string }> }) {
  const session = await readSession();
  if (!session) return Response.json({ error: "Sign in is required." }, { status: 401 });
  if (!isWorkflowAdmin(session)) return Response.json({ error: "Only DSA Super Admin can publish workflows." }, { status: 403 });
  try {
    const { workflowId } = await context.params;
    const body = await request.json().catch(() => ({}));
    const result = await publishWorkflow(session.organizationId, workflowId, session.userId, session.name, typeof body.changeNote === "string" ? body.changeNote : "");
    if ("error" in result && result.error) return Response.json({ error: result.error, issues: result.issues || [] }, { status: result.status || 422 });
    const workflow = await getWorkflow(session.organizationId, workflowId);
    return Response.json({ ...result, workflow });
  } catch (error) {
    console.error("Workflow publish failed", error);
    return Response.json({ error: "The workflow could not be published." }, { status: 503 });
  }
}
