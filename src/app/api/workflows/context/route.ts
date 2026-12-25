import { readSession } from "@/lib/auth";
import { canViewWorkflowModule, isWorkflowAdmin } from "@/lib/workflow-auth";
import { deriveExitProgress, publicDefinition } from "@/lib/workflow-api";
import { getWorkflow, listExecutions, listWorkflows } from "@/lib/workflow-store";
import type { WorkflowRecord } from "@/lib/workflow-types";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const session = await readSession();
  if (!session) return Response.json({ error: "Sign in is required." }, { status: 401 });
  try {
    const url = new URL(request.url);
    const module = (url.searchParams.get("module") || "exit").slice(0, 60);
    const departmentCode = (url.searchParams.get("department") || "").toUpperCase().slice(0, 20);
    const status = (url.searchParams.get("status") || "").slice(0, 40);
    const admin = isWorkflowAdmin(session);
    if (!canViewWorkflowModule(session, module, departmentCode || session.departmentCode)) {
      return Response.json({ error: "You do not have access to this workflow." }, { status: 403 });
    }
    const workflows = await listWorkflows(session.organizationId, { module, departmentCode: departmentCode || undefined });
    let workflow = workflows.find((item: WorkflowRecord) => item.status === "published" && item.is_active)
      || workflows.find((item: WorkflowRecord) => item.status === "published")
      || (admin ? workflows[0] : undefined);
    if (!workflow && workflows.length && admin) workflow = workflows[0];
    if (!workflow) return Response.json({ workflow: null, nodeStates: {}, executions: [], canEdit: admin });
    const full = await getWorkflow(session.organizationId, workflow.id);
    if (!full) return Response.json({ workflow: null, nodeStates: {}, executions: [], canEdit: admin });
    const nodeStates = module === "exit" ? deriveExitProgress(full.definition, status) : {};
    const visible = admin ? full : { ...full, definition: publicDefinition(full.definition, false) };
    const executions = admin ? await listExecutions(session.organizationId, full.id, 5) : [];
    return Response.json({
      workflow: visible,
      nodeStates,
      executions,
      canEdit: admin,
      canViewTechnical: admin,
      isAdmin: admin,
    });
  } catch (error) {
    console.error("Workflow context failed", error);
    return Response.json({ error: "The workflow context could not be loaded." }, { status: 503 });
  }
}
