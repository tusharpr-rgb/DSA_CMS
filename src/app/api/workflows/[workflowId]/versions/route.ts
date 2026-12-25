import { readSession } from "@/lib/auth";
import { isWorkflowAdmin } from "@/lib/workflow-auth";
import { listVersions } from "@/lib/workflow-store";

export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ workflowId: string }> }) {
  const session = await readSession();
  if (!session) return Response.json({ error: "Sign in is required." }, { status: 401 });
  if (!isWorkflowAdmin(session)) return Response.json({ error: "Only DSA Super Admin can view workflow version history." }, { status: 403 });
  try {
    const { workflowId } = await context.params;
    return Response.json({ versions: await listVersions(session.organizationId, workflowId) });
  } catch (error) {
    console.error("Workflow versions failed", error);
    return Response.json({ error: "Version history could not be loaded." }, { status: 503 });
  }
}
