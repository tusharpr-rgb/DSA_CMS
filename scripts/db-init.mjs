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
  } catch { /* Environment variables may be supplied by the shell. */ }
}

await loadLocalEnv();
if (!process.env.DATABASE_URL) throw new Error("Set DATABASE_URL in .env.local before initializing PostgreSQL.");
const password = process.env.INITIAL_ADMIN_PASSWORD || "";
if (password.length < 12 || password.startsWith("replace-with")) throw new Error("Set INITIAL_ADMIN_PASSWORD to a private value of at least 12 characters.");
if ((process.env.SESSION_SECRET || "").length < 32 || process.env.SESSION_SECRET.startsWith("replace-with")) throw new Error("Set SESSION_SECRET to a private random value of at least 32 characters.");

const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.PGSSLMODE === "require" ? { rejectUnauthorized: true } : undefined });
const client = await pool.connect();
try {
  await client.query(await readFile(resolve(process.cwd(), "db/schema.sql"), "utf8"));
  await client.query("begin");
  const { rows: [org] } = await client.query(
    `insert into organizations(name, slug) values ($1, 'msi') on conflict(slug) do update set name = excluded.name returning id`,
    [process.env.ORGANIZATION_NAME || "Mahavir Shree International"],
  );
  const depts = [
    ["BDC", "Business Development & Commercial", "Commercial", "active"],
    ["ENG", "Engineering & Design", "Engineering", "active"],
    ["PMO", "PMO", "Delivery", "active"],
    ["PRJ", "Projects (Execution)", "Delivery", "active"],
    ["SVC", "Service, O&M & AMC", "Operations", "active"],
    ["SCM", "Supply Chain", "Operations", "active"],
    ["FIN", "Finance", "Corporate", "active"],
    ["HRA", "HR & Administration", "Corporate", "active"],
    ["LEG", "Legal & Contracts", "Corporate", "active"],
    ["DSA", "Digital Systems & Automation", "Corporate", "active"],
  ];
  for (const [code, name, area, moduleStatus] of depts) {
    await client.query(
      `insert into departments(organization_id, code, name, business_area, module_status) values ($1,$2,$3,$4,$5)
       on conflict(organization_id, code) do update set name=excluded.name, business_area=excluded.business_area, module_status=excluded.module_status`,
      [org.id, code, name, area, moduleStatus],
    );
  }
  const roleDefinitions = [
    ["super_admin", "Super Admin", ["platform.manage", "departments.read", "departments.manage", "users.manage", "department.tasks.read", "department.tasks.create", "department.tasks.update", "department.review", "department.requests.manage", "department.requests.create", "hr.tasks.read", "hr.tasks.create", "hr.tasks.update", "hr.review", "people.read", "audit.read"]],
    ["director", "Director", ["platform.manage", "departments.read", "departments.manage", "users.manage", "department.tasks.read", "department.tasks.create", "department.tasks.update", "department.review", "department.requests.manage", "department.requests.create", "hr.tasks.read", "hr.tasks.create", "hr.tasks.update", "hr.review", "people.read", "audit.read"]],
    ["department_head", "Department Head", ["department.tasks.read", "department.tasks.create", "department.tasks.update", "department.review", "department.requests.manage", "department.requests.create", "department.users.manage", "people.read"]],
    ["department_admin", "Department Administrator", ["department.tasks.read", "department.tasks.create", "department.tasks.update", "department.review", "department.requests.manage", "department.requests.create", "people.read"]],
    ["employee", "Employee", ["assigned.tasks.read", "assigned.tasks.update"]],
    ["management_reviewer", "Management Reviewer", ["department.tasks.read", "department.review", "audit.read"]],
  ];
  const roleIds = new Map();
  for (const [key, name, permissions] of roleDefinitions) {
    const { rows: [role] } = await client.query(
      `insert into roles(organization_id, role_key, name, permissions) values ($1,$2,$3,$4)
       on conflict(organization_id, role_key) do update set name=excluded.name, permissions=excluded.permissions returning id`,
      [org.id, key, name, permissions],
    );
    roleIds.set(key, role.id);
  }
  const email = (process.env.INITIAL_ADMIN_EMAIL || "").trim().toLowerCase();
  const name = (process.env.INITIAL_ADMIN_NAME || "MSI Platform Administrator").trim();
  if (!email) throw new Error("Set INITIAL_ADMIN_EMAIL before initializing the first Super Admin.");
  const passwordHash = await bcrypt.hash(password, 12);
  const { rows: [admin] } = await client.query(
    `insert into users(name, email, password_hash) values ($1,$2,$3)
     on conflict(email) do update set name=excluded.name, password_hash=excluded.password_hash, status='active' returning id`,
    [name, email, passwordHash],
  );
  await client.query(
    `insert into user_roles(user_id, organization_id, role_id, department_id)
     values($1,$2,$3,null) on conflict do nothing`,
    [admin.id, org.id, roleIds.get("super_admin")],
  );
  await client.query("delete from user_roles where user_id=$1 and organization_id=$2 and role_id=$3 and department_id is not null", [admin.id, org.id, roleIds.get("super_admin")]);
  if (process.env.DEMO_USERS === "true") {
    const demoPassword = process.env.DEMO_USER_PASSWORD || "";
    if (demoPassword.length < 12) throw new Error("Set DEMO_USER_PASSWORD (at least 12 characters) to seed demo accounts.");
    const demoHash = await bcrypt.hash(demoPassword, 12);
    const demoAccounts = depts.flatMap(([code, name]) => { const prefix = code.toLowerCase(); return [[`MSI Demo ${name} Head`, `demo.${prefix}.head@msi.com.np`, code, "department_head"], [`MSI Demo ${name} Admin`, `demo.${prefix}.admin@msi.com.np`, code, "department_admin"], [`MSI Demo ${name} Team Member`, `demo.${prefix}.employee@msi.com.np`, code, "employee"]]; });
    for (const [demoName, demoEmail, code, roleKey] of demoAccounts) {
      const { rows: [dept] } = await client.query("select id from departments where organization_id=$1 and code=$2", [org.id, code]);
      const { rows: [demoUser] } = await client.query("insert into users(name,email,password_hash) values($1,$2,$3) on conflict(email) do update set name=excluded.name,password_hash=excluded.password_hash,status='active' returning id", [demoName, demoEmail, demoHash]);
      await client.query("insert into user_roles(user_id,organization_id,role_id,department_id) values($1,$2,$3,$4) on conflict do nothing", [demoUser.id, org.id, roleIds.get(roleKey), dept.id]);
    }
  }
  await client.query("commit");
  console.log(`MSI-CMAS schema and departments are ready. Super Admin: ${email}`);
} catch (error) {
  await client.query("rollback").catch(() => undefined);
  throw error;
} finally {
  client.release();
  await pool.end();
}
