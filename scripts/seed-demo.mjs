import { createHmac, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import pg from "pg";
import bcrypt from "bcryptjs";

const { Pool } = pg;

async function loadLocalEnv() {
  try {
    const source = await readFile(resolve(process.cwd(), ".env.local"), "utf8");
    for (const line of source.split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (match && !process.env[match[1]]) process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, "");
    }
  } catch { /* env may come from shell */ }
}
await loadLocalEnv();
if (!process.env.DATABASE_URL) throw new Error("Set DATABASE_URL in .env.local.");
const demoPassword = process.env.DEMO_USER_PASSWORD || "";
if (demoPassword.length < 12) throw new Error("Set DEMO_USER_PASSWORD (at least 12 characters) in .env.local.");

const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.PGSSLMODE === "require" ? { rejectUnauthorized: true } : undefined });
const client = await pool.connect();
try {
  await client.query(await readFile(resolve(process.cwd(), "db/schema.sql"), "utf8"));
  await client.query("begin");
  const { rows: [org] } = await client.query("select id from organizations where slug='msi'");
  if (!org) throw new Error("Organization 'msi' is not initialized. Run npm run db:init first.");
  const { rows: departments } = await client.query("select id,code,name from departments where organization_id=$1 order by code", [org.id]);
  const { rows: roles } = await client.query("select id,role_key from roles where organization_id=$1", [org.id]);
  const roleIds = new Map(roles.map((role) => [role.role_key, role.id]));
  const demoHash = await bcrypt.hash(demoPassword, 12);

  // 1. Demo users for every department: head, admin, team member.
  const accounts = [];
  for (const dept of departments) {
    const prefix = dept.code.toLowerCase();
    accounts.push([`MSI Demo ${dept.name} Head`, `demo.${prefix}.head@msi.com.np`, dept, "department_head"]);
    accounts.push([`MSI Demo ${dept.name} Admin`, `demo.${prefix}.admin@msi.com.np`, dept, "department_admin"]);
    accounts.push([`MSI Demo ${dept.name} Team Member`, `demo.${prefix}.employee@msi.com.np`, dept, "employee"]);
  }
  const userIds = new Map();
  for (const [name, email, dept, roleKey] of accounts) {
    const { rows: [user] } = await client.query(
      "insert into users(name,email,password_hash) values($1,$2,$3) on conflict(email) do update set name=excluded.name,password_hash=excluded.password_hash,status='active' returning id",
      [name, email, demoHash],
    );
    await client.query("insert into user_roles(user_id,organization_id,role_id,department_id) values($1,$2,$3,$4) on conflict do nothing", [user.id, org.id, roleIds.get(roleKey), dept.id]);
    userIds.set(email, user.id);
  }
  console.log(`Demo users ready: ${accounts.length} accounts across ${departments.length} departments (password = DEMO_USER_PASSWORD).`);

  // 2. Demo exit cases (public form + track demo) with fixed PINs.
  const pinHash = (pin) => createHmac("sha256", `exit-pin:${process.env.EXIT_SERVICE_SECRET || "dsa-exit-service"}`).update(pin).digest("hex");
  const baseEmployee = (overrides) => ({
    employee_code: "DEMO-EXIT-001", employee_name: "Demo Employee", email: "demo.hra.employee@msi.com.np", mobile: "9800000001",
    department: "HR & Administration", designation: "HR Officer", exit_type: "Resignation", date_of_joining: "2022-04-01",
    reporting_manager: "MSI Demo HR Head", resignation_date: "2026-12-01", last_working_date: "2026-12-31", last_working_time: "17:30",
    reason_for_leaving: "Career opportunity", personal_email: "demo.employee.personal@example.com", personal_mobile: "9811111111",
    contact_address: "Kathmandu, Nepal", feedback: "Good learning experience.", roles_brief: "HR operations and employee records.",
    suggestions: "More digital workflows.", emp_handover_to: "MSI Demo HR Team Member", emp_client_informed: "Not applicable",
    emp_fwd_email: null, declared: true, ...overrides,
  });
  const demoCases = [
    { reference: "EXIT-2026-9001", pin: "11223344", status: "hr_verification", sections: {}, employee: baseEmployee({ employee_code: "DEMO-EXIT-001", employee_name: "Aarav Demo Sharma", email: "demo.hra.employee@msi.com.np" }) },
    { reference: "EXIT-2026-9002", pin: "22334455", status: "departmental", sections: { hrver: { verified: "yes", remarks: "Documents verified." }, mgr: { status: "cleared", pending_duties: "no", tasks_completed: "yes", handover_completed: "yes", remarks: "Handover completed." } }, employee: baseEmployee({ employee_code: "DEMO-EXIT-002", employee_name: "Meera Demo Karki", email: "demo.fin.employee@msi.com.np", department: "Finance", designation: "Accounts Executive", reporting_manager: "MSI Demo Finance Head" }) },
    { reference: "EXIT-2026-9003", pin: "33445566", status: "completed", sections: { hrver: { verified: "yes", remarks: "Verified." }, mgr: { status: "cleared", pending_duties: "no", tasks_completed: "yes", handover_completed: "yes", remarks: "Cleared." }, it: { status: "cleared", reviewed: "yes", remarks: "Access revoked." }, store: { status: "cleared", assets_returned: "yes", remarks: "Assets returned." }, fin: { status: "cleared", loan_cleared: "yes", advance_cleared: "yes", reimbursement_cleared: "yes", bank_informed: "yes", insurer_informed: "yes", remarks: "No dues." }, hr: { status: "cleared", remarks: "Letters issued." }, ap: { decision: "approved", final_status: "completed", remarks: "Approved." } }, employee: baseEmployee({ employee_code: "DEMO-EXIT-003", employee_name: "Rohan Demo Thapa", email: "demo.eng.employee@msi.com.np", department: "Engineering & Design", designation: "Design Engineer", reporting_manager: "MSI Demo Engineering & Design Head" }) },
  ];
  for (const item of demoCases) {
    const now = new Date().toISOString();
    await client.query(
      `insert into exit_cases(id,organization_id,reference,source,status,employee_code,employee_name,submitter_name,submitter_email,submitter_mobile,tracking_pin_salt,tracking_pin_hash,employee_data,sections,hold_status,action_reason,return_reason,resubmit_count,created_at,updated_at,completed_at)
       values($1,$2,$3,'demo_seed',$4,$5,$6,$6,$7,$8,'v2',$9,$10::json,$11::json,'','','',0,$12,$12,$13)
       on conflict(reference) do update set status=excluded.status,employee_data=excluded.employee_data,sections=excluded.sections,tracking_pin_hash=excluded.tracking_pin_hash,tracking_pin_salt='v2',updated_at=excluded.updated_at,completed_at=excluded.completed_at`,
      [randomUUID(), org.id, item.reference, item.status, item.employee.employee_code, item.employee.employee_name, item.employee.email, item.employee.mobile, pinHash(item.pin), JSON.stringify(item.employee), JSON.stringify(item.sections), now, item.status === "completed" ? now : null],
    );
  }
  await client.query("insert into exit_reference_counters(year,value) values(2026,9003) on conflict(year) do update set value=greatest(exit_reference_counters.value,9003)");
  console.log("Demo exit cases ready: PIN 11223344 (HR verification), 22334455 (Departmental clearance), 33445566 (Completed).");

  // 3. Demo DSA automation requests with workflow diagrams.
  const dsaDept = departments.find((dept) => dept.code === "DSA");
  const hraDept = departments.find((dept) => dept.code === "HRA");
  const finDept = departments.find((dept) => dept.code === "FIN");
  if (dsaDept && hraDept && finDept) {
    const demoRequests = [
      {
        reference: "DEMO-REQ-001", source: hraDept, requester: userIds.get("demo.hra.admin@msi.com.np"), title: "Google Drive onboarding document automation",
        request_type: "Digital automation", priority: "high", description: "Create employee onboarding folders in Google Drive, move signed documents automatically and email the joining checklist to the new employee.",
        expected_outcome: "Zero manual folder creation and automatic email confirmation for every new joiner.",
        options: { integrations: ["google_drive", "google_workspace", "email_notifications"], currentTools: "Google Drive, Gmail, Excel checklist", processSteps: "HR admin creates a Drive folder\nDocuments are uploaded manually\nChecklist email is sent by hand" },
        diagram: { title: "Google Drive onboarding document automation", summary: "HR & Administration wants DSA to automate onboarding folders, document filing and checklist emails using Google Drive and Gmail.", integrations: ["Google Drive", "Google Workspace", "Email notifications"], nodes: [
          { id: "trigger", label: "New joiner added by HR", type: "trigger", owner: "HR Admin", description: "HR admin submits new employee details" },
          { id: "review", label: "DSA intake review", type: "approval", owner: "DSA admin", description: "DSA admin reviews the request and diagram" },
          { id: "folder", label: "Create Drive folder structure", type: "integration", owner: "DSA team", description: "Google Drive API creates personal folder and shares it" },
          { id: "docs", label: "File signed documents", type: "task", owner: "HR team", description: "Uploaded documents are moved to the correct folder" },
          { id: "notify", label: "Send checklist email", type: "notification", owner: "DSA team", description: "Gmail sends joining checklist to employee and HR" },
          { id: "complete", label: "Publish & monitor", type: "complete", owner: "DSA + HRA", description: "Workflow goes live and failures are alerted" },
        ], edges: [{ from: "trigger", to: "review", label: "Submitted" }, { from: "review", to: "folder", label: "Approved" }, { from: "folder", to: "docs", label: "Folder ready" }, { from: "docs", to: "notify", label: "Filed" }, { from: "notify", to: "complete", label: "Sent" }], manualSteps: ["HR admin creates a Drive folder", "Documents are uploaded manually", "Checklist email is sent by hand"], risks: ["Confirm Drive sharing permissions", "Test with sample employee data"], generatedBy: "template" },
      },
      {
        reference: "DEMO-REQ-002", source: finDept, requester: userIds.get("demo.fin.admin@msi.com.np"), title: "Excel invoice register with email alerts",
        request_type: "Data or reporting", priority: "normal", description: "Maintain the invoice register in Excel / Google Sheets automatically and send weekly pending invoice reminders to the finance head.",
        expected_outcome: "Single updated invoice register and automatic weekly reminder email.",
        options: { integrations: ["excel_sheets", "email_notifications"], currentTools: "Excel files on shared drive, Outlook email", processSteps: "Invoices are entered in Excel\nPending list is checked manually\nReminder email is written by hand" },
        diagram: { title: "Excel invoice register with email alerts", summary: "Finance wants an automated invoice register in Excel / Google Sheets with weekly pending payment email reminders.", integrations: ["Excel / Google Sheets", "Email notifications"], nodes: [
          { id: "trigger", label: "Invoice received", type: "trigger", owner: "Finance team", description: "Invoice details are added to the intake form" },
          { id: "review", label: "DSA intake review", type: "approval", owner: "DSA admin", description: "DSA admin reviews the request and diagram" },
          { id: "sheet", label: "Update Excel / Sheets register", type: "integration", owner: "DSA team", description: "New invoice row is added and validated" },
          { id: "reminder", label: "Weekly pending reminder", type: "notification", owner: "DSA team", description: "Email alert lists pending invoices to Finance Head" },
          { id: "complete", label: "Publish & monitor", type: "complete", owner: "DSA + FIN", description: "Register and reminders run on schedule" },
        ], edges: [{ from: "trigger", to: "review", label: "Submitted" }, { from: "review", to: "sheet", label: "Approved" }, { from: "sheet", to: "reminder", label: "Weekly" }, { from: "reminder", to: "complete", label: "Done" }], manualSteps: ["Invoices are entered in Excel", "Pending list is checked manually", "Reminder email is written by hand"], risks: ["Verify sheet column mapping", "Confirm email recipients"], generatedBy: "template" },
      },
    ];
    for (const item of demoRequests) {
      const { rows: [existing] } = await client.query("select id from department_requests where organization_id=$1 and reference=$2", [org.id, item.reference]);
      if (existing) continue;
      const { rows: [created] } = await client.query(
        `insert into department_requests(organization_id,reference,source_department_id,target_department_id,requested_by,title,request_type,description,expected_outcome,priority,automation_options,diagram,diagram_source,diagram_generated_at)
         values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12::jsonb,'template',now()) returning id`,
        [org.id, item.reference, item.source.id, dsaDept.id, item.requester, item.title, item.request_type, item.description, item.expected_outcome, item.priority, JSON.stringify(item.options), JSON.stringify(item.diagram)],
      );
      await client.query("insert into department_request_events(request_id,actor_id,event_type,note) values($1,$2,'submitted',$3)", [created.id, item.requester, `${item.source.code} sent this demo request to DSA. Workflow diagram generated (template).`]);
      const { rows: dsaUsers } = await client.query("select distinct u.id from users u join user_roles ur on ur.user_id=u.id where ur.organization_id=$1 and ur.department_id=$2 and u.status='active'", [org.id, dsaDept.id]);
      for (const user of dsaUsers) {
        await client.query("insert into notifications(organization_id,recipient_id,event_type,subject,body) values($1,$2,'department_request.submitted',$3,$4)", [org.id, user.id, `${item.reference}: ${item.title}`, `${item.source.name} sent a demo automation request to DSA. Review it in DSA Request Inbox.`]);
      }
    }
    console.log("Demo DSA requests ready: DEMO-REQ-001 (HRA), DEMO-REQ-002 (FIN) with workflow diagrams.");
  }
  await client.query("commit");
  console.log("Demo seed complete.");
} catch (error) {
  await client.query("rollback").catch(() => undefined);
  throw error;
} finally {
  client.release();
  await pool.end();
}
