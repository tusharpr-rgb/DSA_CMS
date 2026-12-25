export type DiagramNodeType = "trigger" | "task" | "approval" | "notification" | "integration" | "complete";
export type DiagramNode = { id: string; label: string; type: DiagramNodeType; owner: string; description: string };
export type DiagramEdge = { from: string; to: string; label: string };
export type AutomationDiagram = {
  title: string;
  summary: string;
  integrations: string[];
  nodes: DiagramNode[];
  edges: DiagramEdge[];
  manualSteps: string[];
  risks: string[];
  generatedBy: "gemini" | "template";
};

export const integrationOptions: { key: string; label: string; description: string }[] = [
  { key: "google_drive", label: "Google Drive", description: "Store, move and share files automatically in Drive folders" },
  { key: "excel_sheets", label: "Excel / Google Sheets", description: "Read and write Excel or Google Sheets registers and reports" },
  { key: "email_notifications", label: "Email notifications", description: "Send automatic email alerts and reminders" },
  { key: "google_workspace", label: "Google Workspace", description: "Use Google sign-in, Gmail, Calendar and Drive together" },
  { key: "webhook_api", label: "API / Webhook", description: "Connect with another system using an API or webhook" },
  { key: "document_generation", label: "Document generation", description: "Generate letters, reports or PDFs automatically" },
  { key: "whatsapp_sms", label: "WhatsApp / SMS", description: "Send short updates on mobile" },
];

export function integrationLabel(key: string) {
  return integrationOptions.find((item) => item.key === key)?.label || key.replaceAll("_", " ");
}

export type DiagramInput = {
  title: string;
  requestType: string;
  sourceName: string;
  targetName: string;
  requesterName: string;
  description: string;
  expectedOutcome: string;
  priority: string;
  priorityLabel?: string;
  integrations: string[];
  currentTools: string;
  processSteps: string;
};

function inferSteps(input: DiagramInput): string[] {
  const lines = (input.processSteps || "").split(/\r?\n/).map((line) => line.replace(/^[\s\-*\d.)]+/, "").trim()).filter((line) => line.length > 2);
  if (lines.length) return lines.slice(0, 4);
  return ["Request received and recorded", "Details verified by the responsible team", "Automation runs and updates the record", "Requester receives the result"];
}

export function buildFallbackDiagram(input: DiagramInput): AutomationDiagram {
  const steps = inferSteps(input);
  const nodes: DiagramNode[] = [];
  const edges: DiagramEdge[] = [];
  const push = (node: DiagramNode, label = "Next") => {
    if (nodes.length) edges.push({ from: nodes[nodes.length - 1].id, to: node.id, label });
    nodes.push(node);
  };
  push({ id: "trigger", label: `${input.sourceName} submits request`, type: "trigger", owner: input.requesterName || input.sourceName, description: `${input.requestType} request for ${input.targetName}` });
  push({ id: "review", label: "DSA intake review", type: "approval", owner: `${input.targetName} admin`, description: "DSA admin reviews the request, attachments and workflow diagram. No auto-assignment." }, "Submitted");
  push({ id: "validate", label: "Validate details & access", type: "task", owner: `${input.targetName} team`, description: input.currentTools ? `Check current tools: ${input.currentTools}` : "Confirm inputs, formats and owners with the department" }, "Accepted");
  steps.slice(0, 3).forEach((step, index) => push({ id: `step-${index + 1}`, label: step, type: "task", owner: index === 0 ? input.sourceName : `${input.targetName} team`, description: `Process step ${index + 1} from the submitted workflow` }, "Step"));
  if (input.integrations.length) {
    nodes.push({ id: "integrations", label: "Connect tools", type: "integration", owner: `${input.targetName} team`, description: input.integrations.map(integrationLabel).join(", ") });
    edges.push({ from: "step-1", to: "integrations", label: "Setup" });
  }
  const lastTask = nodes[nodes.length - 1].id;
  push({ id: "notify", label: "Email & in-app notification", type: "notification", owner: `${input.targetName} team`, description: "Notify the requesting department and owner about the status" }, "Or after each step");
  push({ id: "complete", label: "Publish workflow & monitor", type: "complete", owner: `${input.targetName} + ${input.sourceName}`, description: input.expectedOutcome || "Workflow goes live and results are tracked" }, "Approved");
  if (input.integrations.length) edges.push({ from: lastTask, to: "notify", label: "Automated" });
  return {
    title: input.title,
    summary: `${input.sourceName} wants ${input.targetName} to automate "${input.title}" (${input.requestType.toLowerCase()}, ${input.priority} priority). ${input.expectedOutcome || input.description}`.trim().slice(0, 600),
    integrations: input.integrations,
    nodes,
    edges,
    manualSteps: steps,
    risks: ["Confirm access permissions for connected tools", "Test with sample data before go-live"],
    generatedBy: "template",
  };
}

function normalizeDiagram(raw: unknown, input: DiagramInput): AutomationDiagram {
  const fallback = buildFallbackDiagram(input);
  if (!raw || typeof raw !== "object") return fallback;
  const record = raw as Record<string, unknown>;
  const allowedTypes: DiagramNodeType[] = ["trigger", "task", "approval", "notification", "integration", "complete"];
  const rawNodes = Array.isArray(record.nodes) ? record.nodes : [];
  const nodes: DiagramNode[] = rawNodes.map((item, index) => {
    const node = (item || {}) as Record<string, unknown>;
    const rawType = String(node.type || "task").toLowerCase() as DiagramNodeType;
    return {
      id: String(node.id || `node-${index + 1}`).replace(/[^a-zA-Z0-9_-]/g, "-") || `node-${index + 1}`,
      label: String(node.label || node.title || `Step ${index + 1}`).slice(0, 120),
      type: allowedTypes.includes(rawType) ? rawType : "task",
      owner: String(node.owner || input.targetName).slice(0, 100),
      description: String(node.description || node.detail || "").slice(0, 300),
    };
  });
  if (nodes.length < 3) return fallback;
  const ids = new Set(nodes.map((node) => node.id));
  const rawEdges = Array.isArray(record.edges) ? record.edges : [];
  const edges: DiagramEdge[] = rawEdges.map((item) => item as Record<string, unknown>).filter((edge) => ids.has(String(edge.from)) && ids.has(String(edge.to))).map((edge) => ({ from: String(edge.from), to: String(edge.to), label: String(edge.label || "").slice(0, 60) }));
  const finalEdges = edges.length ? edges : nodes.slice(1).map((node, index) => ({ from: nodes[index].id, to: node.id, label: "" }));
  const rawIntegrations = Array.isArray(record.integrations) ? record.integrations.map((item) => String(item)).filter((item) => item.length < 50) : [];
  return {
    title: String(record.title || input.title).slice(0, 160),
    summary: String(record.summary || fallback.summary).slice(0, 800),
    integrations: rawIntegrations.length ? rawIntegrations : input.integrations.map(integrationLabel),
    nodes,
    edges: finalEdges,
    manualSteps: Array.isArray(record.manualSteps) ? record.manualSteps.map(String).slice(0, 8) : fallback.manualSteps,
    risks: Array.isArray(record.risks) ? record.risks.map(String).slice(0, 6) : fallback.risks,
    generatedBy: "gemini",
  };
}

export async function generateAutomationDiagram(input: DiagramInput): Promise<{ diagram: AutomationDiagram; source: "gemini" | "template" }> {
  const key = process.env.GEMINI_API_KEY || process.env.GOOGLE_GEMINI_API_KEY || "";
  if (!key) {
    const diagram = buildFallbackDiagram(input);
    return { diagram, source: "template" };
  }
  const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
  const prompt = `You are the workflow designer for the DSA (Digital Systems & Automation) department at Mahavir Shree International.
Create a clear automation workflow diagram for the request below. Reply with ONLY valid JSON matching this exact schema:
{"title":"string","summary":"string","integrations":["string"],"nodes":[{"id":"short-id","label":"step title","type":"trigger|task|approval|notification|integration|complete","owner":"who does it","description":"one line detail"}],"edges":[{"from":"node id","to":"node id","label":"short label"}],"manualSteps":["string"],"risks":["string"]}
Rules: 5 to 9 nodes, first node type trigger, last node type complete, every edge must reference existing node ids, include nodes for each selected tool integration and for email notification, keep labels short. Do not auto-assign the request to a person; DSA admin reviews it.
Request:
- Title: ${input.title}
- Request type: ${input.requestType}
- From department: ${input.sourceName}
- To department: ${input.targetName}
- Requester: ${input.requesterName}
- Priority: ${input.priority}
- Description: ${input.description || "(none)"}
- Expected outcome: ${input.expectedOutcome || "(none)"}
- Current tools: ${input.currentTools || "(not specified)"}
- Today's process steps: ${input.processSteps || "(not specified)"}
- Selected integration options: ${input.integrations.map(integrationLabel).join(", ") || "(none)"}`;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { temperature: 0.3, responseMimeType: "application/json" } }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!response.ok) throw new Error(`Gemini returned ${response.status}`);
    const data = await response.json() as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    const text = (data.candidates?.[0]?.content?.parts || []).map((part) => part.text || "").join("").trim();
    const cleaned = text.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
    const parsed = JSON.parse(cleaned) as unknown;
    return { diagram: normalizeDiagram(parsed, input), source: "gemini" };
  } catch (error) {
    console.error("Gemini diagram generation failed; using template diagram", error);
    return { diagram: buildFallbackDiagram(input), source: "template" };
  }
}

export function parseDiagramInput(row: Record<string, unknown>): DiagramInput {
  const options = (row.automation_options || {}) as Record<string, unknown>;
  const priorityRaw = String(row.priority || "normal");
  return {
    title: String(row.title || "Automation request"),
    requestType: String(row.request_type || "Digital automation"),
    sourceName: String(row.source_name || row.source_code || "Department"),
    targetName: String(row.target_name || row.target_code || "DSA"),
    requesterName: String(row.requester_name || "Requester"),
    description: String(row.description || ""),
    expectedOutcome: String(row.expected_outcome || ""),
    priority: priorityRaw,
    priorityLabel: priorityRaw.charAt(0).toUpperCase() + priorityRaw.slice(1),
    integrations: Array.isArray(options.integrations) ? options.integrations.map(String) : [],
    currentTools: String(options.currentTools || ""),
    processSteps: String(options.processSteps || ""),
  };
}
