import bcrypt from "bcryptjs";
import demoUsers from "@/data/demo-users.json";

const defaultOrgId = "org-msi-0001";
const defaultPasswordHash = process.env.INITIAL_ADMIN_PASSWORD
  ? bcrypt.hashSync(process.env.INITIAL_ADMIN_PASSWORD, 10)
  : null;
const demoUserPasswordHash = process.env.DEMO_USER_PASSWORD
  ? bcrypt.hashSync(process.env.DEMO_USER_PASSWORD, 10)
  : null;

const departmentMap: Record<string, { id: string; name: string; business_area: string }> = {
  BDC: { id: "dept-bdc", name: "Business Development & Commercial", business_area: "Commercial" },
  ENG: { id: "dept-eng", name: "Engineering & Design", business_area: "Engineering" },
  PMO: { id: "dept-pmo", name: "PMO", business_area: "Delivery" },
  PRJ: { id: "dept-prj", name: "Projects (Execution)", business_area: "Delivery" },
  SVC: { id: "dept-svc", name: "Service, O&M & AMC", business_area: "Operations" },
  SCM: { id: "dept-scm", name: "Supply Chain", business_area: "Operations" },
  FIN: { id: "dept-fin", name: "Finance", business_area: "Corporate" },
  HRA: { id: "dept-hra", name: "HR & Administration", business_area: "Corporate" },
  LEG: { id: "dept-leg", name: "Legal & Contracts", business_area: "Corporate" },
  DSA: { id: "dept-dsa", name: "Digital Systems & Automation", business_area: "Corporate" },
};

const mockWorkItems: Record<string, any[]> = {
  HRA: [
    { id: "work-1", reference: "HRA-26-0001", title: "Quarterly Performance Reviews Coordination", description: "Coordinate quarterly performance reviews for all department heads.", category: "HR Operations", priority: "normal", status: "In progress", due_date: "2026-12-30", progress: 45, review_required: true, department: "HR & Administration", owner: "Demo HR User" },
    { id: "work-2", reference: "HRA-26-0002", title: "Employee Health Insurance Renewal", description: "Renew corporate health insurance policy with partner provider.", category: "Benefits", priority: "high", status: "Pending review", due_date: "2026-12-20", progress: 80, review_required: true, department: "HR & Administration", owner: "Demo HR User" }
  ],
  FIN: [
    { id: "work-3", reference: "FIN-26-0001", title: "Annual Financial Audit Preparation", description: "Prepare ledger and balance sheets for external audit.", category: "Accounting", priority: "high", status: "In progress", due_date: "2027-01-15", progress: 60, review_required: true, department: "Finance", owner: "Demo Finance User" }
  ],
  ENG: [
    { id: "work-4", reference: "ENG-26-0001", title: "System Architecture Review for CMS", description: "Review microservices and database clustering architecture.", category: "Architecture", priority: "critical", status: "In progress", due_date: "2026-12-28", progress: 30, review_required: false, department: "Engineering & Design", owner: "Demo Engineering User" }
  ]
};

const mockRequests: any[] = [
  {
    id: "req-1",
    reference: "REQ-20261215-AB1234",
    title: "Automation pipeline integration for Finance reports",
    request_type: "Digital change",
    description: "Requesting automated data sync between Finance ledger and DSA dashboard.",
    expected_outcome: "Real-time sync of financial metrics.",
    priority: "high",
    status: "submitted",
    response_note: null,
    target_date: "2027-01-10",
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    source_code: "FIN",
    source_name: "Finance",
    target_code: "DSA",
    target_name: "Digital Systems & Automation",
    requester_name: "Demo Finance User",
    history: [],
    documents: []
  }
];

export async function executeJsonQuery(text: string, params: any[] = []): Promise<{ rows: any[]; rowCount: number }> {
  const lower = text.toLowerCase();

  // 1. User Login Query
  if (lower.includes("from users u") && lower.includes("join user_roles ur") && lower.includes("where lower(u.email)")) {
    const email = (params[0] || "").toLowerCase();
    const demo = demoUsers.find((u) => u.email.toLowerCase() === email);
    if (!demo) return { rows: [], rowCount: 0 };
    const isSuperAdmin = demo.role.includes("Super Admin");
    const passwordHash = isSuperAdmin ? defaultPasswordHash : demoUserPasswordHash;
    if (!passwordHash) return { rows: [], rowCount: 0 };
    const deptCode = isSuperAdmin ? "HRA" : demo.department === "Finance" ? "FIN" : demo.department === "Engineering & Design" ? "ENG" : demo.department === "Projects (Execution)" ? "PRJ" : "HRA";
    const dept = departmentMap[deptCode] || departmentMap["HRA"];
    const roleKey = isSuperAdmin ? "super_admin" : demo.role.includes("Administrator") ? "department_admin" : demo.role.includes("Head") ? "department_head" : "employee";

    const userRow = {
      id: `user-${demo.employeeCode.toLowerCase()}`,
      name: demo.name,
      email: demo.email,
      password_hash: passwordHash,
      role_key: roleKey,
      permissions: isSuperAdmin ? ["platform.manage", "departments.read", "departments.manage", "users.manage", "department.tasks.read", "department.tasks.create", "department.tasks.update", "department.review", "department.requests.manage", "department.requests.create", "hr.tasks.read", "hr.tasks.create", "hr.tasks.update", "hr.review", "people.read", "audit.read"] : ["department.tasks.read", "department.tasks.create", "department.tasks.update", "department.review", "department.requests.manage", "department.requests.create", "people.read"],
      organization_id: defaultOrgId,
      department_id: dept.id,
      department_code: deptCode,
    };
    return { rows: [userRow], rowCount: 1 };
  }

  // 2. MFA query
  if (lower.includes("from user_department_mfa")) {
    return { rows: [{ secret_ciphertext: "mock-encrypted-secret", enabled_at: new Date(), last_used_step: 0, failed_attempts: 0, locked_until: null }], rowCount: 1 };
  }

  // 3. Platform Users List
  if (lower.includes("from users u") && lower.includes("join user_roles ur")) {
    const users = demoUsers.map((demo, idx) => {
      const isSuperAdmin = idx === 0;
      const deptCode = isSuperAdmin ? "DSA" : demo.department.includes("HR") ? "HRA" : demo.department.includes("Finance") ? "FIN" : demo.department.includes("Engineering") ? "ENG" : "PRJ";
      const dept = departmentMap[deptCode] || departmentMap["DSA"];
      return {
        id: `user-demo-${idx}`,
        name: demo.name,
        email: demo.email,
        status: demo.status.toLowerCase(),
        role_key: isSuperAdmin ? "super_admin" : "department_head",
        role_name: demo.role,
        department_code: deptCode,
        department: dept.name
      };
    });
    return { rows: users, rowCount: users.length };
  }

  // 4. Department Work items query
  if (lower.includes("from work_items w")) {
    const codeParam = (params[1] || "HRA").toUpperCase();
    const items = mockWorkItems[codeParam] || mockWorkItems["HRA"] || [];
    return { rows: items, rowCount: items.length };
  }

  // 5. Department requests query
  if (lower.includes("from department_requests r")) {
    return { rows: mockRequests, rowCount: mockRequests.length };
  }

  // 6. Platform departments query
  if (lower.includes("from departments")) {
    const depts = Object.entries(departmentMap).map(([code, d]) => ({
      id: d.id,
      code,
      name: d.name,
      business_area: d.business_area,
      module_status: "active"
    }));
    return { rows: depts, rowCount: depts.length };
  }

  // 7. Generic inserts / updates / default success
  if (lower.startsWith("insert") || lower.startsWith("update") || lower.startsWith("delete")) {
    return { rows: [{ id: "mock-inserted-id", reference: "REQ-26-0001" }], rowCount: 1 };
  }

  // Default fallback
  return { rows: [], rowCount: 0 };
}
