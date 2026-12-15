import { DepartmentWorkspace, type DepartmentWorkspaceProps } from "@/components/common/department-workspace";
import { eng } from "./index";
export function EngWorkspace(props: Omit<DepartmentWorkspaceProps, "department">) { return <DepartmentWorkspace {...props} department={eng}/>; }
