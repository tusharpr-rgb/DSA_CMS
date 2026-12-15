import { DepartmentWorkspace, type DepartmentWorkspaceProps } from "@/components/common/department-workspace";
import { hra } from "./index";
export function HraWorkspace(props: Omit<DepartmentWorkspaceProps, "department">) { return <DepartmentWorkspace {...props} department={hra}/>; }
