import { DepartmentWorkspace, type DepartmentWorkspaceProps } from "@/components/common/department-workspace";
import { pmo } from "./index";
export function PmoWorkspace(props: Omit<DepartmentWorkspaceProps, "department">) { return <DepartmentWorkspace {...props} department={pmo}/>; }
