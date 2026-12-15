import { DepartmentWorkspace, type DepartmentWorkspaceProps } from "@/components/common/department-workspace";
import { scm } from "./index";
export function ScmWorkspace(props: Omit<DepartmentWorkspaceProps, "department">) { return <DepartmentWorkspace {...props} department={scm}/>; }
