import type { DepartmentModule } from "./types";
import { bdc } from "./bdc";
import { eng } from "./eng";
import { pmo } from "./pmo";
import { prj } from "./prj";
import { svc } from "./svc";
import { scm } from "./scm";
import { fin } from "./fin";
import { hra } from "./hra";
import { leg } from "./leg";
import { dsa } from "./dsa";
import { BdcWorkspace } from "./bdc/workspace";
import { EngWorkspace } from "./eng/workspace";
import { PmoWorkspace } from "./pmo/workspace";
import { PrjWorkspace } from "./prj/workspace";
import { SvcWorkspace } from "./svc/workspace";
import { ScmWorkspace } from "./scm/workspace";
import { FinWorkspace } from "./fin/workspace";
import { HraWorkspace } from "./hra/workspace";
import { LegWorkspace } from "./leg/workspace";
import { DsaWorkspace } from "./dsa/workspace";
import type { DepartmentWorkspaceProps } from "@/components/common/department-workspace";

export const departmentModules: DepartmentModule[] = [bdc, eng, pmo, prj, svc, scm, fin, hra, leg, dsa];
export const departmentModuleByCode = Object.fromEntries(departmentModules.map((item) => [item.code, item])) as Record<string, DepartmentModule>;
export const departmentWorkspaceByCode: Record<string, React.ComponentType<Omit<DepartmentWorkspaceProps, "department">>> = {
  BDC: BdcWorkspace, ENG: EngWorkspace, PMO: PmoWorkspace, PRJ: PrjWorkspace, SVC: SvcWorkspace,
  SCM: ScmWorkspace, FIN: FinWorkspace, HRA: HraWorkspace, LEG: LegWorkspace, DSA: DsaWorkspace,
};
