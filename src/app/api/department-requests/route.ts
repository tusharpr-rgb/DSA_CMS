import { readSession } from "@/lib/auth";
import { database } from "@/lib/db";
import { generateAutomationDiagram, integrationLabel, integrationOptions, type DiagramInput } from "@/lib/automation-diagram";
import { mailConfigured, sendMailSafe } from "@/lib/mail";

export const runtime = "nodejs";

const ALLOWED_INTEGRATIONS = new Set(integrationOptions.map((item) => item.key));

export async function GET() {
  const session = await readSession();
  if (!session) return Response.json({ error: "Sign in is required." }, { status: 401 });
  try {
    const { rows } = await database().query(
      `select r.id,r.reference,r.title,r.request_type,r.description,r.expected_outcome,r.priority,r.status,r.response_note,r.target_date,r.created_at,r.updated_at,
              r.automation_options,r.diagram,r.diagram_source,r.diagram_generated_at,
              src.code as source_code,src.name as source_name,dst.code as target_code,dst.name as target_name,u.name as requester_name,
              (select json_agg(json_build_object('type',h.event_type,'note',h.note,'at',h.created_at,'actor',h.actor_name) order by h.created_at desc)
               from (select e.event_type,e.note,e.created_at,actor.name as actor_name from department_request_events e left join users actor on actor.id=e.actor_id where e.request_id=r.id order by e.created_at desc limit 10) h) as history,
              (select coalesce(json_agg(json_build_object('id',f.id,'name',f.original_name,'size',f.size_bytes) order by f.created_at),'[]'::json) from department_request_documents f where f.request_id=r.id) as documents
       from department_requests r join departments src on src.id=r.source_department_id join departments dst on dst.id=r.target_department_id join users u on u.id=r.requested_by
       where r.organization_id=$1 and ($2::boolean or r.source_department_id=$3 or r.target_department_id=$3)
       order by case when r.status in ('submitted','accepted','in_progress','needs_information') then 0 else 1 end,r.created_at desc limit 500`,
      [session.organizationId, session.permissions.includes("platform.manage"), session.departmentId],
    );
    return Response.json(rows);
  } catch (error) { console.error("Department request list failed", error); return Response.json({ error: "Department requests could not be loaded." }, { status: 503 }); }
}

export async function POST(request: Request) {
  const session = await readSession();
  if (!session) return Response.json({ error: "Sign in is required." }, { status: 401 });
  const allowed = session.permissions.includes("platform.manage") || session.permissions.includes("department.requests.create") || session.permissions.includes("department.tasks.create") || session.permissions.includes("hr.tasks.create");
  if (!allowed) return Response.json({ error: "Your role cannot submit department requests." }, { status: 403 });
  try {
    const body = await request.json();
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const description = typeof body.description === "string" ? body.description.trim() : "";
    const expectedOutcome = typeof body.expectedOutcome === "string" ? body.expectedOutcome.trim() : "";
    const requestType = typeof body.requestType === "string" ? body.requestType.trim().slice(0, 80) : "Digital change";
    const targetCode = typeof body.targetCode === "string" ? body.targetCode.trim().toUpperCase() : "";
    const sourceCode = session.permissions.includes("platform.manage") && typeof body.sourceCode === "string" && body.sourceCode ? body.sourceCode.trim().toUpperCase() : session.departmentCode;
    const priority = ["low", "normal", "high", "critical"].includes(body.priority) ? body.priority : "normal";
    const targetDate = typeof body.targetDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.targetDate) ? body.targetDate : null;
    const integrations = Array.isArray(body.integrations) ? body.integrations.filter((item: unknown) => typeof item === "string" && ALLOWED_INTEGRATIONS.has(item)).slice(0, 10) : [];
    const currentTools = typeof body.currentTools === "string" ? body.currentTools.trim().slice(0, 1000) : "";
    const processSteps = typeof body.processSteps === "string" ? body.processSteps.trim().slice(0, 6000) : "";
    if (title.length < 3 || title.length > 180 || description.length > 8000 || expectedOutcome.length > 3000 || requestType.length < 2 || !targetCode || sourceCode === targetCode) return Response.json({ error: "Enter a request title and choose a different destination department." }, { status: 400 });
    const client = await database().connect();
    let recipients: { id: string; name: string; email: string }[] = [];
    let diagramPayload: { diagram: unknown; source: string } = { diagram: null, source: "" };
    let created: { id: string; reference: string } | null = null;
    let names: { source: string; target: string } = { source: sourceCode, target: targetCode };
    try {
      await client.query("begin");
      const { rows: departments } = await client.query("select id,code,name from departments where organization_id=$1 and code=any($2::text[]) and module_status in ('active','first_module')", [session.organizationId, [sourceCode, targetCode]]);
      const source = departments.find((item: { code: string }) => item.code === sourceCode);
      const target = departments.find((item: { code: string }) => item.code === targetCode);
      if (!source || !target) { await client.query("rollback"); return Response.json({ error: "Choose active source and destination departments." }, { status: 400 }); }
      if (!session.permissions.includes("platform.manage") && source.id !== session.departmentId) { await client.query("rollback"); return Response.json({ error: "You can only send a request from your assigned department." }, { status: 403 }); }
      names = { source: source.name, target: target.name };
      const reference = `REQ-${new Date().toISOString().slice(0, 10).replaceAll("-", "")}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
      const diagramInput: DiagramInput = { title, requestType, sourceName: source.name, targetName: target.name, requesterName: session.name, description, expectedOutcome, priority, integrations, currentTools, processSteps };
      const generated = await generateAutomationDiagram(diagramInput);
      diagramPayload = { diagram: generated.diagram, source: generated.source };
      const options = { integrations, currentTools, processSteps };
      const result = await client.query(
        `insert into department_requests(organization_id,reference,source_department_id,target_department_id,requested_by,title,request_type,description,expected_outcome,priority,target_date,automation_options,diagram,diagram_source,diagram_generated_at)
         values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13::jsonb,$14,now()) returning id,reference`,
        [session.organizationId, reference, source.id, target.id, session.userId, title, requestType, description, expectedOutcome, priority, targetDate, JSON.stringify(options), JSON.stringify(generated.diagram), generated.source],
      );
      created = result.rows[0];
      await client.query("insert into department_request_events(request_id,actor_id,event_type,note) values($1,$2,'submitted',$3)", [created!.id, session.userId, `${source.code} sent this request to ${target.code}. Workflow diagram generated (${generated.source}).`]);
      await client.query("insert into audit_events(organization_id,actor_id,department_id,action,entity_type,entity_id,details) values($1,$2,$3,'department_request.submitted','department_request',$4,$5)", [session.organizationId, session.userId, source.id, created!.id, JSON.stringify({ reference, sourceCode, targetCode, title, integrations, diagramSource: generated.source })]);
      const { rows: recipientRows } = await client.query(
        `select distinct u.id,u.name,u.email
         from users u join user_roles ur on ur.user_id=u.id join roles role on role.id=ur.role_id
         where ur.organization_id=$1 and u.status='active'
           and (ur.department_id=$2 or (ur.department_id is null and role.role_key in ('super_admin','director')))`,
        [session.organizationId, target.id],
      );
      recipients = recipientRows;
      for (const recipient of recipientRows) {
        await client.query(
          "insert into notifications(organization_id,recipient_id,event_type,subject,body) values($1,$2,'department_request.submitted',$3,$4)",
          [session.organizationId, recipient.id, `${reference}: ${title}`, `${source.name} sent a ${requestType.toLowerCase()} request to ${target.name}. Priority: ${priority}. DSA admin can review it in DSA Request Inbox.`],
        );
      }
      await client.query("commit");
    } catch (error) { await client.query("rollback"); throw error; }
    finally { client.release(); }

    let emailSent = 0;
    const emailBody = [
      `New department automation request`,
      ``,
      `Reference: ${created!.reference}`,
      `Title: ${title}`,
      `From: ${names.source} (${session.name})`,
      `To: ${names.target}`,
      `Type: ${requestType} · Priority: ${priority}`,
      ``,
      `Description: ${description || "(not provided)"}`,
      `Expected outcome: ${expectedOutcome || "(not provided)"}`,
      `Current tools: ${currentTools || "(not provided)"}`,
      processSteps ? `Today's process:\n${processSteps}` : "",
      `Connect / automation options: ${integrations.length ? integrations.map(integrationLabel).join(", ") : "(none selected)"}`,
      ``,
      `A workflow diagram was generated automatically (${diagramPayload.source}). Review the request in DSA Request Inbox. It is not assigned to a person; the DSA admin will review and use it.`,
    ].filter(Boolean).join("\n");
    if (mailConfigured()) {
      for (const recipient of recipients) {
        const result = await sendMailSafe({ to: recipient.email, subject: `[DSA Request] ${created!.reference}: ${title}`, text: emailBody });
        if (result.sent) emailSent += 1;
      }
      if (session.email && !recipients.some((item) => item.email.toLowerCase() === session.email.toLowerCase())) {
        const result = await sendMailSafe({ to: session.email, subject: `[DSA Request received] ${created!.reference}: ${title}`, text: `Your request was sent to ${names.target} and DSA was notified.\n\n${emailBody}` });
        if (result.sent) emailSent += 1;
      }
    }
    return Response.json({ ...created, source_code: sourceCode, source_name: names.source, target_code: targetCode, target_name: names.target, status: "submitted", automation_options: { integrations, currentTools, processSteps }, diagram: diagramPayload.diagram, diagram_source: diagramPayload.source, notified: recipients.length, email_sent: emailSent }, { status: 201 });
  } catch (error) { console.error("Department request creation failed", error); return Response.json({ error: "The request could not be submitted." }, { status: 503 }); }
}
