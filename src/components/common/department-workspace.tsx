import { CheckCircle2, Clock3, FileBarChart2, FolderOpen, Plus, Search, ShieldAlert } from "lucide-react";
import type { DepartmentModule } from "@/modules/departments/types";
import type { WorkItem } from "@/lib/types";
import { PriorityLabel, StatusBadge } from "@/components/common/status-badge";

export type DepartmentWorkspaceProps = {
  department: DepartmentModule;
  assignedOnly: boolean;
  canCreate: boolean;
  tasks: WorkItem[];
  filter: string;
  query: string;
  onFilter: (value: string) => void;
  onQuery: (value: string) => void;
  onNew: () => void;
  onOpenTask: (task: WorkItem) => void;
};

function Heading({ eyebrow, title, subtitle, action }: { eyebrow: string; title: string; subtitle: string; action?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
      <div>
        <p className="mb-1 text-[10px] font-semibold uppercase tracking-[.14em] text-msi-red">{eyebrow}</p>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">{title}</h1>
        <p className="mt-1 text-sm text-slate-500">{subtitle}</p>
      </div>
      {action}
    </div>
  );
}

function Avatar({ name }: { name: string }) {
  return (
    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-slate-100 text-[9px] font-semibold text-slate-700">
      {name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "—"}
    </span>
  );
}

const today = () => new Date().toISOString().slice(0, 10);

export function DepartmentWorkspace({
  department,
  assignedOnly,
  canCreate,
  tasks,
  filter,
  query,
  onFilter,
  onQuery,
  onNew,
  onOpenTask,
}: DepartmentWorkspaceProps) {
  const dueSoon = tasks.filter((task) => task.dueDate && task.dueDate >= today() && task.status !== "Completed").length;
  const needsReview = tasks.filter((task) => task.status === "Pending review" || task.reviewRequired).length;
  const completed = tasks.filter((task) => task.status === "Completed").length;
  const open = tasks.filter((task) => !["Completed", "On hold"].includes(task.status)).length;
  const filters = ["All work", "Due soon", "Needs review", "Overdue", "Completed"];
  const kpis = [
    { label: "Open", value: open, icon: FolderOpen, tone: "bg-slate-100 text-slate-700" },
    { label: "Due soon", value: dueSoon, icon: Clock3, tone: "bg-blue-50 text-blue-700" },
    { label: "Needs review", value: needsReview, icon: ShieldAlert, tone: "bg-amber-50 text-amber-700" },
    { label: "Completed", value: completed, icon: CheckCircle2, tone: "bg-emerald-50 text-emerald-700" },
  ];

  return (
    <div className="anim-fade-up">
      <Heading
        eyebrow={assignedOnly ? "Personal work queue" : `${department.code} · ${department.area}`}
        title={assignedOnly ? "My assigned work" : `${department.name} workspace`}
        subtitle={assignedOnly ? "Work assigned to your account in this verified department." : department.summary}
        action={canCreate ? <button className="btn-primary" onClick={onNew}><Plus size={15} />New work item</button> : undefined}
      />

      <div className="anim-stagger mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {kpis.map(({ label, value, icon: Icon, tone }) => (
          <div key={label} className="surface flex items-start justify-between px-4 py-3.5 transition hover:-translate-y-0.5 hover:shadow-md">
            <div>
              <div className="text-2xl font-semibold leading-none text-slate-900">{value}</div>
              <div className="mt-1.5 text-[11px] font-medium text-slate-500">{label}</div>
            </div>
            <span className={`grid h-8 w-8 shrink-0 place-items-center ${tone}`}><Icon size={15} /></span>
          </div>
        ))}
      </div>

      <section className="surface overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">{assignedOnly ? "Assigned to me" : `${department.name} queue`}</h2>
            <p className="mt-0.5 text-[11px] text-slate-500">One searchable queue; department-specific categories and approval paths are configured with this module.</p>
          </div>
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              aria-label="Search work items"
              value={query}
              onChange={(event) => onQuery(event.target.value)}
              placeholder="Find a work item"
              className="field h-9 w-full pl-8 text-xs sm:w-56"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1 border-b border-slate-100 px-3 py-2">
          {filters.map((item) => (
            <button
              key={item}
              onClick={() => onFilter(item)}
              className={`px-3 py-1.5 text-[11px] font-medium transition ${
                filter === item
                  ? "bg-rose-50 text-[#c41a22] ring-1 ring-inset ring-rose-200"
                  : "text-slate-500 hover:bg-slate-50 hover:text-slate-800"
              }`}
            >
              {item}
            </button>
          ))}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[740px] text-left">
            <thead>
              <tr className="bg-slate-50/80 text-[10px] font-medium uppercase tracking-wide text-slate-400">
                <th className="px-5 py-3">Work item</th>
                <th className="px-3 py-3">Owner</th>
                <th className="px-3 py-3">Priority</th>
                <th className="px-3 py-3">Due date</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3">Progress</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {tasks.map((task) => (
                <tr key={task.id} onClick={() => onOpenTask(task)} className="cursor-pointer transition-colors hover:bg-slate-50/70">
                  <td className="px-5 py-3">
                    <div className="text-[10px] text-slate-400">{task.reference} · {task.category}</div>
                    <button type="button" onClick={(event) => { event.stopPropagation(); onOpenTask(task); }} className="mt-0.5 text-left text-xs font-medium text-slate-800 hover:text-msi-red">{task.title}</button>
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex items-center gap-2">
                      <Avatar name={task.owner} />
                      <span className="text-[11px] text-slate-600">{task.owner}</span>
                    </div>
                  </td>
                  <td className="px-3 py-3"><PriorityLabel value={task.priority} /></td>
                  <td className="px-3 py-3 text-[11px] text-slate-600">{task.dueDate || "—"}</td>
                  <td className="px-3 py-3"><StatusBadge value={task.status} /></td>
                  <td className="px-3 py-3">
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 w-16 overflow-hidden bg-slate-100">
                        <div className="h-full bg-msi-red transition-all duration-300" style={{ width: `${task.progress}%` }} />
                      </div>
                      <span className="text-[10px] tabular-nums text-slate-500">{task.progress}%</span>
                    </div>
                  </td>
                </tr>
              ))}
              {!tasks.length && (
                <tr>
                  <td colSpan={6} className="px-5 py-14 text-center">
                    <div className="mx-auto grid h-10 w-10 place-items-center bg-slate-100 text-slate-500"><FileBarChart2 size={17} /></div>
                    <div className="mt-3 text-sm font-medium text-slate-700">No work items in this view</div>
                    <div className="mt-1 text-xs text-slate-400">Create the first item or try another filter.</div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap justify-between gap-2 border-t border-slate-100 px-4 py-3 text-[10px] text-slate-400 sm:px-5">
          <span>{tasks.length} record{tasks.length === 1 ? "" : "s"}</span>
          <span>{assignedOnly ? "Department-scoped assigned work" : department.categories.join(" · ")}</span>
        </div>
      </section>

      {!assignedOnly && department.workflows.length > 0 && (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {department.workflows.map((item) => (
            <div key={item} className="surface flex items-center gap-2.5 p-3 text-[11px] text-slate-600 transition hover:border-slate-300">
              <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-emerald-50 text-[10px] font-bold text-emerald-700">✓</span>
              <span>{item}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
