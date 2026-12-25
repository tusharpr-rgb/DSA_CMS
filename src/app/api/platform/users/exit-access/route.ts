import { requireUserManagement } from "@/lib/auth";
import { database } from "@/lib/db";

export const runtime = "nodejs";

const USER_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function mayManageExitAccess(access: Awaited<ReturnType<typeof requireUserManagement>>) {
  return Boolean(
    access.session?.permissions.includes("platform.manage")
    || access.session?.departmentCode.toUpperCase() === "HRA",
  );
}

export async function GET() {
  const access = await requireUserManagement();
  if (access.response) return access.response;
  if (!mayManageExitAccess(access)) {
    return Response.json({ error: "Only HRA department heads and DSA platform administrators can manage Exit Process access." }, { status: 403 });
  }

  try {
    const { rows } = await database().query(
      `select distinct u.id,u.name,u.email,u.status,
         exists (
           select 1 from user_exit_process_access e
           where e.organization_id=$1 and e.user_id=u.id
             and e.department_id=(select id from departments where organization_id=$1 and code='HRA')
         ) as has_exit_access
       from users u
       join user_roles ur on ur.user_id=u.id and ur.organization_id=$1
       where u.status='active'
       order by u.name limit 1000`,
      [access.session!.organizationId],
    );
    return Response.json(rows, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Exit Process access list failed", error);
    return Response.json({ error: "Company user access could not be loaded." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const access = await requireUserManagement();
  if (access.response) return access.response;
  if (!mayManageExitAccess(access)) {
    return Response.json({ error: "Only HRA department heads and DSA platform administrators can manage Exit Process access." }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const userId = body && typeof body.userId === "string" ? body.userId : "";
  const enabled = body && typeof body.enabled === "boolean" ? body.enabled : null;
  if (!USER_ID_PATTERN.test(userId) || enabled === null) {
    return Response.json({ error: "Choose a company user and whether Exit Process access should be enabled." }, { status: 400 });
  }
  if (userId === access.session!.userId) {
    return Response.json({ error: "You cannot change your own Exit Process access." }, { status: 400 });
  }

  const client = await database().connect();
  try {
    await client.query("begin");
    const { rows: [target] } = await client.query(
      `select u.id,u.name from users u
       where u.id=$1 and u.status='active'
         and exists (select 1 from user_roles ur where ur.user_id=u.id and ur.organization_id=$2)
       for update`,
      [userId, access.session!.organizationId],
    );
    if (!target) {
      await client.query("rollback");
      return Response.json({ error: "Active company user was not found." }, { status: 404 });
    }

    const { rows: [configuration] } = await client.query(
      `select d.id as department_id,r.id as employee_role_id
       from departments d join roles r on r.organization_id=d.organization_id and r.role_key='employee'
       where d.organization_id=$1 and d.code='HRA' and d.module_status in ('active','first_module')`,
      [access.session!.organizationId],
    );
    if (!configuration) {
      await client.query("rollback");
      return Response.json({ error: "HRA membership is not configured. Initialize the DSA database first." }, { status: 503 });
    }

    if (enabled) {
      const { rows: [existingGrant] } = await client.query(
        "select id from user_exit_process_access where organization_id=$1 and user_id=$2",
        [access.session!.organizationId, userId],
      );
      if (existingGrant) {
        await client.query("commit");
        return Response.json({ userId, enabled: true, changed: false });
      }

      const { rowCount: hasDepartmentMembership } = await client.query(
        "select 1 from user_roles where user_id=$1 and organization_id=$2 and department_id=$3 limit 1",
        [userId, access.session!.organizationId, configuration.department_id],
      );
      const membershipCreatedByGrant = !hasDepartmentMembership;
      if (membershipCreatedByGrant) {
        await client.query(
          `insert into user_roles(user_id,organization_id,role_id,department_id,assigned_by)
           values($1,$2,$3,$4,$5) on conflict do nothing`,
          [userId, access.session!.organizationId, configuration.employee_role_id, configuration.department_id, access.session!.userId],
        );
      }
      await client.query(
        `insert into user_exit_process_access(organization_id,user_id,department_id,granted_by,membership_created_by_grant)
         values($1,$2,$3,$4,$5)`,
        [access.session!.organizationId, userId, configuration.department_id, access.session!.userId, membershipCreatedByGrant],
      );
      await client.query(
        `insert into audit_events(organization_id,actor_id,department_id,action,entity_type,entity_id,details)
         values($1,$2,$3,'user.exit_process_access_granted','user',$4,$5)`,
        [access.session!.organizationId, access.session!.userId, configuration.department_id, userId, JSON.stringify({ name: target.name })],
      );
    } else {
      const { rows: [grant] } = await client.query(
        `delete from user_exit_process_access where organization_id=$1 and user_id=$2
         returning membership_created_by_grant`,
        [access.session!.organizationId, userId],
      );
      if (!grant) {
        await client.query("commit");
        return Response.json({ userId, enabled: false, changed: false });
      }
      if (grant.membership_created_by_grant) {
        await client.query(
          `delete from user_roles where user_id=$1 and organization_id=$2
             and department_id=$3 and role_id=$4`,
          [userId, access.session!.organizationId, configuration.department_id, configuration.employee_role_id],
        );
      }
      await client.query(
        `insert into audit_events(organization_id,actor_id,department_id,action,entity_type,entity_id,details)
         values($1,$2,$3,'user.exit_process_access_revoked','user',$4,$5)`,
        [access.session!.organizationId, access.session!.userId, configuration.department_id, userId, JSON.stringify({ name: target.name })],
      );
    }
    await client.query("commit");
    return Response.json({ userId, enabled, changed: true });
  } catch (error) {
    await client.query("rollback");
    console.error("Exit Process access update failed", error);
    return Response.json({ error: "Exit Process access could not be updated." }, { status: 503 });
  } finally {
    client.release();
  }
}
