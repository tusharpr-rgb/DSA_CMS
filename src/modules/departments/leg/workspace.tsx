import { DepartmentWorkspace, type DepartmentWorkspaceProps } from "@/components/common/department-workspace";
import { leg } from "./index";
export function LegWorkspace(props: Omit<DepartmentWorkspaceProps, "department">) { return <DepartmentWorkspace {...props} department={leg}/>; }
