import { readSession } from "@/lib/auth";
import { isWorkflowAdmin } from "@/lib/workflow-auth";
import { workflowSummary } from "@/lib/workflow-store";

export const runtime = "nodejs";

export async function GET() {
  const session = await readSession();
  if (!session) return Response.json({ error: "Sign in is required." }, { status: 401 });
  if (!isWorkflowAdmin(session)) return Response.json({ error: "DSA Super Admin access is required." }, { status: 403 });
  try {
    return Response.json(await workflowSummary(session.organizationId));
  } catch (error) {
    console.error("Workflow summary failed", error);
    return Response.json({ error: "Workflow health could not be loaded." }, { status: 503 });
  }
}
