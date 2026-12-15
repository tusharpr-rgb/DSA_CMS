import type { Priority, TaskStatus } from "@/lib/types";

const statusStyle: Record<TaskStatus, string> = {
  "Not started": "bg-slate-100 text-slate-700 ring-slate-200",
  "In progress": "bg-blue-50 text-blue-700 ring-blue-200",
  "Pending review": "bg-amber-50 text-amber-800 ring-amber-200",
  "On hold": "bg-violet-50 text-violet-700 ring-violet-200",
  Completed: "bg-emerald-50 text-emerald-700 ring-emerald-200",
};
const priorityStyle: Record<Priority, string> = { Low: "text-slate-500", Normal: "text-slate-600", High: "text-amber-700", Critical: "text-rose-700" };

export function StatusBadge({ value }: { value: TaskStatus }) {
  return <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-medium ring-1 ring-inset ${statusStyle[value]}`}>{value}</span>;
}
export function PriorityLabel({ value }: { value: Priority }) {
  return <span className={`text-xs font-medium ${priorityStyle[value]}`}>{value}</span>;
}
