"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Activity, Bell, BriefcaseBusiness, Building2, CalendarDays, ChevronDown, ChevronRight, CircleHelp, ClipboardCheck, FileText, FolderKanban, GitBranch, History, Home, LayoutDashboard, ListTodo, LogOut, Mail, Menu, Pin, Plus, Search, Send, Settings2, ShieldCheck, UserCog, Users, Workflow, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { departmentModules } from "@/modules/departments";
import type { DepartmentModule } from "@/modules/departments/types";
import type { WorkItem } from "@/lib/types";
import { DepartmentWorkspace } from "@/components/common/department-workspace";
import { UserAccessPanel } from "@/components/user-access-panel";
import { DepartmentRequests } from "@/components/department-requests";
import { ProfilePage } from "@/components/profile-page";
import { PageTransitionLoader } from "@/components/common/page-transition-loader";
import { ExitProcessWorkspace } from "@/components/exit-process-workspace";
import { useSystemTheme } from "@/lib/use-system-theme";
import { defaultWorkspaceTabs, filterWorkspaceTabsForRole, visibleWorkspaceTabs, workspacePath, type ExitView, type WorkspaceTab } from "@/lib/workspace-navigation";

type View = "overview" | "work" | "exit" | "requests" | "workflow" | "people" | "platform" | "profile" | "custom";
type Department = DepartmentModule & { module_status?: string };
type User = { id: string; name: string; email: string; role: string; permissions: string[] };

const statusMap: Record<string, WorkItem["status"]> = {
  not_started: "Not started",
  in_progress: "In progress",
  pending_review: "Pending review",
  on_hold: "On hold",
  completed: "Completed",
  cancelled: "On hold",
};

export function AppShell({ user, initialDepartmentCode = "HRA", assignedOnly = false, initialTab = null, activeTabId = "", reservedView = null, navigationTabs = [] }: { user: User; initialDepartmentCode?: string; assignedOnly?: boolean; initialTab?: WorkspaceTab | null; activeTabId?: string; reservedView?: "requests" | "people" | "profile" | "platform" | null; navigationTabs?: WorkspaceTab[] }) {
  const router = useRouter();
  const isAdmin = user.permissions.includes("platform.manage");
  const initialDepartment = initialDepartmentCode.toUpperCase();
  const theme = useSystemTheme();
  const [view, setView] = useState<View>("overview");
  const [exitView, setExitView] = useState<ExitView>("cases");
  const [department, setDepartment] = useState<Department>(departmentModules.find((x) => x.code === initialDepartment) || departmentModules.find((x) => x.code === "HRA")!);
  const canAccessExit = department.code === "HRA" || (isAdmin && department.code === "DSA");
  const [departments, setDepartments] = useState<Department[]>(departmentModules);
  const [tasks, setTasks] = useState<WorkItem[]>([]);
  const [requests, setRequests] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [mobile, setMobile] = useState(false);
  const [create, setCreate] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All work");
  const [profileOpen, setProfileOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [workspaceTabs, setWorkspaceTabs] = useState<WorkspaceTab[]>(navigationTabs);
  const [customTab, setCustomTab] = useState<WorkspaceTab | null>(null);
  const [hoveredWorkspaceId, setHoveredWorkspaceId] = useState<string | null>(null);
  const [workspaceFlyoutPosition, setWorkspaceFlyoutPosition] = useState({ left: 84, top: 100 });
  const hoverCloseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [collapsed, setCollapsed] = useState(true);
  const [pinMode, setPinMode] = useState<"auto" | "compact" | "expanded">("auto");
  const [pinReady, setPinReady] = useState(false);

  useEffect(() => {
    const saved = localStorage.getItem("msi-sidebar-mode");
    const legacy = localStorage.getItem("msi-sidebar-pinned") === "true";
    const mode = saved === "compact" || saved === "expanded" || saved === "auto" ? saved : legacy ? "expanded" : "auto";
    setPinMode(mode);
    setCollapsed(mode !== "expanded");
    setPinReady(true);
  }, []);

  useEffect(() => {
    if (pinReady) localStorage.setItem("msi-sidebar-mode", pinMode);
  }, [pinReady, pinMode]);

  useEffect(() => {
    if (!isAdmin && (exitView === "workflow" || exitView === "control")) setExitView("cases");
  }, [isAdmin, exitView]);

  useEffect(() => {
    const code = initialDepartmentCode.toUpperCase();
    setDepartment((current) => {
      const next = departments.find((item) => item.code === code) || departmentModules.find((item) => item.code === code);
      return next && next.code !== current.code ? next : current;
    });
  }, [initialDepartmentCode, departments]);

  useEffect(() => {
    if (reservedView) {
      setView(reservedView);
      setCustomTab(null);
      return;
    }
    if (!initialTab) return;
    setCustomTab(initialTab.target === "custom" ? initialTab : null);
    if (initialTab.target === "exit" && initialTab.exitView) setExitView(initialTab.exitView);
    if (initialTab.target === "work") {
      const filters: Record<string, string> = { "All Tasks": "All work", "Due Soon": "Due soon", "Needs Review": "Needs review", Overdue: "Overdue", Completed: "Completed" };
      setFilter(filters[initialTab.label] || "All work");
    }
    setView(initialTab.target);
  }, [initialTab, reservedView]);

  useEffect(() => {
    let cancelled = false;
    const hideAdminTabs = (tabs: WorkspaceTab[]) => isAdmin ? tabs : tabs.filter((tab) => tab.exitView !== "workflow" && tab.exitView !== "control");
    const seeded = hideAdminTabs(visibleWorkspaceTabs(navigationTabs.length ? navigationTabs : defaultWorkspaceTabs(department.code, department.name), user.role, department.code, { isPlatformAdmin: isAdmin }));
    setWorkspaceTabs(seeded);
    fetch(`/api/workspace-navigation?department=${encodeURIComponent(department.code)}`, { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok || cancelled) return;
        const tabs = await response.json() as WorkspaceTab[];
        if (!cancelled && Array.isArray(tabs) && tabs.length) setWorkspaceTabs(hideAdminTabs(tabs));
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [department.code, department.name, isAdmin, navigationTabs, user.role]);

  useEffect(() => {
    void fetch("/api/platform/departments")
      .then(async (r) => {
        if (r.ok) {
          const rows = await r.json();
          setDepartments(rows.map((row: any) => ({ ...departmentModules.find((x) => x.code === row.code), ...row, area: row.business_area || "Corporate" })));
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    void loadWork();
    void loadRequests();
  }, [view, department.code]);

  async function loadWork() {
    const r = await fetch(assignedOnly ? "/api/work/my-tasks" : `/api/departments/${department.code}/work`);
    if (!r.ok) return;
    const data = await r.json();
    if (Array.isArray(data)) {
      setTasks(
        data.map((x: any) => ({
          id: x.id,
          reference: x.reference,
          title: x.title,
          description: x.description,
          department: x.department,
          category: x.category,
          owner: x.owner,
          ownerInitials: "",
          dueDate: x.due_date ? String(x.due_date).slice(0, 10) : "",
          status: statusMap[x.status] || "Not started",
          priority: x.priority.replace(/^./, (a: string) => a.toUpperCase()),
          progress: Number(x.progress),
          reviewRequired: Boolean(x.review_required),
          pendingReason: x.pending_reason,
          nextAction: x.next_action,
        })),
      );
    }
  }

  async function loadRequests() {
    const r = await fetch("/api/department-requests");
    if (r.ok) setRequests((await r.json()).slice(0, 8));
  }

  async function createTask(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const d = new FormData(e.currentTarget);
    try {
      const r = await fetch(`/api/departments/${department.code}/work`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: d.get("title"),
          description: d.get("description"),
          category: d.get("category"),
          priority: d.get("priority"),
          dueDate: d.get("dueDate"),
        }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || "Could not create work item.");
      setCreate(false);
      await loadWork();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create work item.");
    } finally {
      setBusy(false);
    }
  }

  const visible = useMemo(
    () =>
      tasks.filter(
        (t) =>
          `${t.reference} ${t.title} ${t.category} ${t.owner}`.toLowerCase().includes(query.toLowerCase()) &&
          (filter === "All work" || (filter === "Completed" ? t.status === "Completed" : filter === "Needs review" ? t.status === "Pending review" : true)),
      ),
    [tasks, query, filter],
  );

  const nav = [
    { key: "requests" as View, label: "Department requests", icon: Workflow },
    ...(isAdmin || user.permissions.includes("department.users.manage") || user.permissions.includes("people.read") ? [{ key: "people" as View, label: "People & roles", icon: Users }] : []),
    ...(isAdmin ? [{ key: "platform" as View, label: "Platform setup", icon: Settings2 }] : []),
  ];

  const allowedWorkspaceTabs = filterWorkspaceTabsForRole(workspaceTabs, user.role).filter((tab) => tab.target !== "exit" || canAccessExit);
  const workspaceMainTabs = allowedWorkspaceTabs.filter((tab) => tab.kind === "main");
  const workspaceIcons: Record<string, LucideIcon> = {
    LayoutDashboard,
    ListTodo,
    Workflow,
    LogOut,
    BriefcaseBusiness,
    FileText,
    History,
    Mail,
    Send,
    ClipboardCheck,
    CalendarDays,
    FolderKanban,
    GitBranch,
    ShieldCheck,
    Activity,
    Building2,
    Users,
    Settings2,
    CircleHelp,
  };

  function showWorkspaceFlyout(id: string, event: React.SyntheticEvent<HTMLElement>) {
    if (window.innerWidth < 1024) return;
    if (hoverCloseTimer.current) clearTimeout(hoverCloseTimer.current);
    setHoveredWorkspaceId(id);
    const rect = event.currentTarget.getBoundingClientRect();
    setWorkspaceFlyoutPosition({ left: Math.max(8, Math.min(rect.right + 5, window.innerWidth - 240)), top: Math.max(8, Math.min(rect.top, window.innerHeight - 230)) });
  }

  function scheduleWorkspaceFlyoutClose() {
    if (window.innerWidth < 1024) return;
    if (hoverCloseTimer.current) clearTimeout(hoverCloseTimer.current);
    hoverCloseTimer.current = setTimeout(() => setHoveredWorkspaceId(null), 320);
  }

  function keepWorkspaceFlyoutOpen(id: string) {
    if (window.innerWidth < 1024) return;
    if (hoverCloseTimer.current) clearTimeout(hoverCloseTimer.current);
    setHoveredWorkspaceId(id);
  }

  function openWorkspaceTab(tab: WorkspaceTab) {
    if (tab.target === "exit" && !canAccessExit) return;
    setMobile(false);
    setHoveredWorkspaceId(null);
    router.push(workspacePath(department.code, tab.id));
  }

  function openReserved(key: "requests" | "people" | "profile" | "platform") {
    setMobile(false);
    setHoveredWorkspaceId(null);
    router.push(workspacePath(department.code, key));
  }

  const canCreate = isAdmin || user.permissions.includes("department.tasks.create") || user.permissions.includes("hr.tasks.create");

  function renderSecondaryTab(tab: WorkspaceTab) {
    const ItemIcon = workspaceIcons[tab.icon || ""] || CircleHelp;
    return (
      <button
        role="menuitem"
        key={tab.id}
        title={tab.description}
        onClick={() => openWorkspaceTab(tab)}
        className={`flex h-9 w-full items-center gap-2 rounded-md px-2 text-left text-[10px] ${
          activeTabId === tab.id
            ? "bg-rose-50 font-semibold text-[#c41a22]"
            : "text-slate-600 hover:bg-slate-50"
        }`}
      >
        <ItemIcon size={14} />
        <span className="truncate">{tab.label}</span>
      </button>
    );
  }

  const accountRoleLabel = user.role.replaceAll("_", " ");

  return (
    <div data-theme={theme} className="min-h-screen bg-msi-canvas text-msi-ink">
      <PageTransitionLoader key={view} />

      {/* Sidebar */}
      <aside
        onMouseEnter={() => {
          if (pinMode === "auto") setCollapsed(false);
        }}
        onMouseLeave={() => {
          if (pinMode !== "expanded") setCollapsed(true);
        }}
        className={`fixed inset-y-0 left-0 z-40 flex flex-col border-r border-slate-200 bg-white transition-[width,transform] duration-200 ${collapsed ? "w-[72px]" : "w-[258px]"} ${
          mobile ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        }`}
      >
        <div className={`flex h-[74px] shrink-0 items-center overflow-hidden bg-white ${collapsed ? "justify-center px-2" : "px-3"}`}>
          <img
            src={collapsed ? (theme === "dark" ? "/brand/variation-2b.png" : "/brand/mark.png") : theme === "dark" ? "/brand/variation-2b.png" : "/brand/variation-2a.png"}
            alt="Mahavir Shree International"
            className={collapsed ? `h-10 w-10 shrink-0 ${theme === "dark" ? "object-cover object-left" : "object-contain"}` : "h-auto max-h-14 w-[205px] shrink-0 object-contain"}
          />
          <button onClick={() => setMobile(false)} className="ml-auto lg:hidden">
            <X size={18} />
          </button>
        </div>

        <nav className={`min-h-0 flex-1 overflow-y-auto ${collapsed ? "px-2" : "px-3"} pt-5`}>
          {!collapsed && <div className="px-2 pb-2 text-[10px] font-semibold uppercase tracking-[.14em] text-slate-400">{isAdmin ? "Company Platform" : `${department.name}`}</div>}
          {workspaceMainTabs.map((mainTab) => {
            const secondaryTabs = allowedWorkspaceTabs.filter((tab) => tab.kind === "secondary" && tab.parentId === mainTab.id);
            const Icon = workspaceIcons[mainTab.icon || ""] || LayoutDashboard;
            const menuOpen = hoveredWorkspaceId === mainTab.id;
            return (
              <div
                key={mainTab.id}
                className="group relative mb-1"
                onMouseEnter={(event) => secondaryTabs.length && showWorkspaceFlyout(mainTab.id, event)}
                onMouseLeave={scheduleWorkspaceFlyoutClose}
                onFocus={(event) => secondaryTabs.length && showWorkspaceFlyout(mainTab.id, event)}
              >
                <button
                  onClick={() => {
                    if (window.innerWidth < 1024 && secondaryTabs.length) {
                      setHoveredWorkspaceId(menuOpen ? null : mainTab.id);
                    } else openWorkspaceTab(mainTab);
                  }}
                  title={collapsed ? mainTab.label : undefined}
                  aria-haspopup={secondaryTabs.length ? "menu" : undefined}
                  aria-expanded={secondaryTabs.length ? menuOpen : undefined}
                  className={`flex h-10 w-full items-center gap-3 text-left text-xs ${collapsed ? "justify-center px-0" : "px-3"} ${
                    activeTabId === mainTab.id || secondaryTabs.some((tab) => tab.id === activeTabId) ? "bg-rose-50 font-semibold text-[#c41a22]" : "text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  <Icon size={16} />
                  {!collapsed && (
                    <>
                      <span className="min-w-0 flex-1 truncate">{mainTab.label}</span>
                      {secondaryTabs.length > 0 && <ChevronRight size={13} className="text-slate-400" />}
                    </>
                  )}
                </button>
                {secondaryTabs.length > 0 && menuOpen && (
                  <section
                    role="menu"
                    aria-label={`${mainTab.label} tabs`}
                    className="hidden lg:block fixed z-[55] w-56 rounded-lg border border-slate-200 bg-white p-2 shadow-xl"
                    style={workspaceFlyoutPosition}
                    onMouseEnter={() => keepWorkspaceFlyoutOpen(mainTab.id)}
                    onMouseLeave={scheduleWorkspaceFlyoutClose}
                  >
                    <header className="border-b border-slate-100 px-2 pb-2">
                      <span className="text-[9px] font-semibold uppercase tracking-wider text-slate-400">{mainTab.label}</span>
                      <p className="mt-0.5 text-[9px] text-slate-500">Choose a workspace view</p>
                    </header>
                    <div className="pt-1">{secondaryTabs.map(renderSecondaryTab)}</div>
                  </section>
                )}
                {secondaryTabs.length > 0 && menuOpen && <section className="ml-3 mt-1 border-l border-slate-200 pl-2 lg:hidden">{secondaryTabs.map(renderSecondaryTab)}</section>}
              </div>
            );
          })}
          {nav.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              onClick={() => { if (key === "requests" || key === "people" || key === "platform") openReserved(key); }}
              title={collapsed ? label : undefined}
              className={`mb-1 flex h-10 w-full items-center gap-3 text-left text-xs ${collapsed ? "justify-center px-0" : "px-3"} ${
                reservedView === key ? "bg-slate-100 font-semibold text-slate-900" : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              <Icon size={16} />
              {!collapsed && label}
            </button>
          ))}
        </nav>

        <div className={`mt-auto shrink-0 border-t border-slate-200 ${collapsed ? "flex flex-col items-center gap-2 p-2" : "p-3"}`}>
          <button
            title={pinMode === "compact" ? "Unpin compact sidebar" : pinMode === "expanded" ? "Unpin expanded sidebar" : collapsed ? "Pin sidebar compact" : "Pin sidebar open"}
            aria-label="Pin sidebar"
            aria-pressed={pinMode !== "auto"}
            onClick={() => {
              if (pinMode === "auto") {
                setPinMode("compact");
                setCollapsed(true);
              } else {
                setPinMode("auto");
                if (pinMode === "expanded") setCollapsed(true);
              }
            }}
            className={`hidden h-8 items-center gap-2 text-slate-500 hover:bg-slate-50 lg:flex ${collapsed ? "w-8 justify-center" : "w-full px-2"}`}
          >
            <Pin size={14} className={pinMode !== "auto" ? "fill-current text-[#d71920]" : ""} />
            {!collapsed && <span className="text-[10px]">{pinMode === "compact" ? "Pinned compact" : pinMode === "expanded" ? "Pinned open" : "Pin sidebar"}</span>}
          </button>
          {collapsed ? (
            <span title="System operational" className="h-2 w-2 rounded-full bg-emerald-500" />
          ) : (
            <div className="flex items-center gap-2 px-2 py-1.5">
              <span className="relative h-2 w-2 rounded-full bg-emerald-500 after:absolute after:inset-0 after:animate-ping after:rounded-full after:bg-emerald-400 after:opacity-30" />
              <span className="text-[10px] text-slate-500">All systems operational</span>
              <span className="ml-auto text-[9px] text-slate-400">v1.0</span>
            </div>
          )}
        </div>
      </aside>

      {mobile && <button aria-label="Close navigation" onClick={() => setMobile(false)} className="fixed inset-0 z-30 bg-black/30 lg:hidden" />}

      {/* Main Content Area */}
      <div className={`min-h-screen transition-[padding] ${collapsed ? "lg:pl-[72px]" : "lg:pl-[258px]"}`}>
        {/* Header - 100% Matching Super Admin DsaAdminPanel */}
        <header className="sticky top-0 z-20 flex min-h-[62px] items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 backdrop-blur sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button onClick={() => { setCollapsed(false); setMobile(true); }} className="grid h-8 w-8 place-items-center text-slate-500 lg:hidden">
              <Menu size={17} />
            </button>
            <div className="hidden items-center gap-2 text-[10px] text-slate-400 sm:flex">
              <Home size={13} />
              <ChevronRight size={12} />
              <span className="max-w-60 truncate font-medium text-slate-700">
                {view === "overview"
                  ? isAdmin ? "Company Dashboard" : `${department.name} Dashboard`
                  : view === "work" ? `${department.name} Workspace`
                  : view === "exit" ? "Exit Process"
                  : view === "workflow" ? "Workflows"
                  : view === "requests" ? "Department Requests"
                  : view === "people" ? "People & Roles"
                  : view === "profile" ? "My Profile"
                  : customTab?.label || "Workspace Module"}
              </span>
            </div>

            {/* Global Search Bar */}
            <div className="relative ml-1 hidden w-[min(31vw,320px)] md:block">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search tasks, requests, users…"
                className="h-8 w-full border border-slate-200 bg-slate-50 pl-9 pr-12 text-[10px] outline-none focus:border-slate-400 focus:bg-white"
              />
              <kbd className="absolute right-2 top-1/2 -translate-y-1/2 border border-slate-200 bg-white px-1.5 py-0.5 text-[8px] text-slate-400">⌘ K</kbd>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {/* Notification Bell Dropdown */}
            <div className="relative">
              <button
                aria-label="Notifications"
                onClick={() => {
                  setNotificationsOpen(!notificationsOpen);
                  setProfileOpen(false);
                }}
                className="relative grid h-8 w-8 place-items-center rounded text-slate-500 hover:bg-slate-50"
              >
                <Bell size={16} />
                <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[#d71920]" />
              </button>

              {notificationsOpen && (
                <div className="absolute right-0 top-10 z-50 w-[310px] border border-slate-200 bg-white shadow-xl">
                  <div className="flex items-center justify-between border-b p-3">
                    <b className="text-xs font-semibold text-slate-900">Notifications</b>
                    <button className="text-[9px] font-medium text-[#d71920] hover:underline" onClick={() => setNotificationsOpen(false)}>
                      Mark all read
                    </button>
                  </div>
                  {requests.slice(0, 4).map((req: any) => (
                    <button
                      key={req.id}
                      onClick={() => {
                        setNotificationsOpen(false);
                        openReserved("requests");
                      }}
                      className="flex w-full gap-3 border-b border-slate-100 p-3 text-left hover:bg-slate-50"
                    >
                      <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[#d71920]" />
                      <span>
                        <b className="block text-[10px] font-medium text-slate-800">{req.title}</b>
                        <small className="text-[9px] text-slate-500">{req.source_name || req.department || "System"} · {req.reference}</small>
                      </span>
                    </button>
                  ))}
                  {!requests.length && <p className="p-4 text-center text-xs text-slate-400">No new notifications</p>}
                </div>
              )}
            </div>

            {/* User Profile Dropdown */}
            <div className="relative">
              <button
                aria-label="Open profile menu"
                onClick={() => {
                  setProfileOpen(!profileOpen);
                  setNotificationsOpen(false);
                }}
                className="ml-1 flex h-9 items-center gap-2 px-2 text-left hover:opacity-80"
              >
                <span className="grid h-8 w-8 place-items-center rounded-full bg-[#101a2f] text-[9px] font-semibold text-white">
                  {user.name
                    .split(/\s+/)
                    .map((part) => part[0])
                    .slice(0, 2)
                    .join("")
                    .toUpperCase()}
                </span>
                <span className="hidden sm:block">
                  <b className="block max-w-28 truncate text-[10px]">{user.name}</b>
                  <small className="block text-[8px] text-slate-500 capitalize">{accountRoleLabel}</small>
                </span>
                <ChevronDown size={12} className="text-slate-400" />
              </button>

              {profileOpen && (
                <div className="absolute right-0 top-10 z-50 w-56 border border-slate-200 bg-white p-3 shadow-lg">
                  <div className="border-b border-slate-100 pb-3">
                    <b className="block text-xs text-slate-900">{user.name}</b>
                    <span className="mt-1 block break-all text-[9px] text-slate-500">{user.email}</span>
                    <span className="mt-1.5 inline-block border border-rose-200 bg-rose-50 px-2 py-0.5 text-[9px] font-semibold text-[#d71920] capitalize">
                      {accountRoleLabel}
                    </span>
                  </div>
                  <button
                    onClick={() => {
                      openReserved("profile");
                      setProfileOpen(false);
                    }}
                    className="mt-2 flex w-full items-center gap-2 p-2 text-left text-[10px] text-slate-600 hover:bg-slate-50"
                  >
                    <UserCog size={13} />
                    My profile & access
                  </button>
                  <form action="/api/auth/logout" method="post">
                    <button className="flex w-full items-center gap-2 p-2 text-left text-[10px] text-slate-600 hover:bg-slate-50">
                      <LogOut size={13} />
                      Sign out
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Workspace Body */}
        <main className="mx-auto max-w-[1500px] px-4 py-6 sm:px-7">
          {error && <p role="alert" className="mb-4 border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">{error}</p>}

          {view === "overview" && (
            <>
              <div className="mb-5">
                <p className="text-[10px] font-semibold uppercase tracking-widest text-msi-red">{isAdmin ? "Company operations" : `${department.code} · ${department.area}`}</p>
                <h1 className="mt-1 text-2xl font-semibold">{isAdmin ? "Company dashboard" : `${department.name} dashboard`}</h1>
                <p className="mt-1 text-sm text-slate-500">{isAdmin ? "Platform administration and requests across MSI." : `Your ${department.name} work and department requests.`}</p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <article className="surface p-4">
                  <Building2 />
                  <b className="mt-3 block text-2xl">{isAdmin ? departments.length : tasks.length}</b>
                  <span className="text-xs text-slate-500">{isAdmin ? "Departments" : "Department work items"}</span>
                </article>
                <article className="surface p-4">
                  <Workflow />
                  <b className="mt-3 block text-2xl">{requests.length}</b>
                  <span className="text-xs text-slate-500">Recent requests</span>
                </article>
                <article className="surface p-4">
                  <Users />
                  <b className="mt-3 block text-2xl capitalize">{accountRoleLabel}</b>
                  <span className="text-xs text-slate-500">Assigned role</span>
                </article>
                <article className="surface p-4">
                  <ShieldIcon />
                  <b className="mt-3 block text-2xl">{isAdmin ? "All" : "Scoped"}</b>
                  <span className="text-xs text-slate-500">Workspace access</span>
                </article>
              </div>

              <section className="surface mt-5">
                <div className="border-b border-slate-100 p-4">
                  <h2 className="text-sm font-semibold text-slate-900">{department.name} activity at a glance</h2>
                  <p className="mt-1 text-[11px] text-slate-500">Current work status and recent department requests.</p>
                </div>
                <div className="grid gap-4 p-4 lg:grid-cols-2">
                  <div>
                    <h3 className="mb-2 text-xs font-semibold text-slate-800">Task status</h3>
                    <div className="grid grid-cols-2 gap-2">
                      {(["Not started", "In progress", "Pending review", "On hold", "Completed"] as const).map((status) => (
                        <div key={status} className="border border-slate-100 p-3">
                          <b className="block text-lg text-slate-900">{tasks.filter((task) => task.status === status).length}</b>
                          <span className="text-[10px] text-slate-500">{status}</span>
                        </div>
                      ))}
                    </div>
                    <button onClick={() => { const work = workspaceTabs.find((tab) => tab.target === "work"); if (work) openWorkspaceTab(work); }} className="btn-secondary mt-3">
                      Open task management
                    </button>
                  </div>
                  <div>
                    <h3 className="mb-2 text-xs font-semibold text-slate-800">Recent department requests</h3>
                    {requests
                      .filter((request: any) => request.source_code === department.code || request.target_code === department.code || request.source_name === department.name || request.target_name === department.name)
                      .slice(0, 4)
                      .map((request: any) => (
                        <button key={request.id} onClick={() => openReserved("requests")} className="flex w-full items-center justify-between gap-3 border-b border-slate-100 py-2 text-left">
                          <span className="min-w-0">
                            <b className="block truncate text-[10px] text-slate-800">{request.title}</b>
                            <small className="text-[9px] text-slate-500">{request.reference}</small>
                          </span>
                          <span className="shrink-0 text-[9px] font-medium text-slate-500">{String(request.status).replaceAll("_", " ")}</span>
                        </button>
                      ))}
                    {!requests.some((request: any) => request.source_code === department.code || request.target_code === department.code || request.source_name === department.name || request.target_name === department.name) && (
                      <p className="py-5 text-center text-[10px] text-slate-400">No recent department requests.</p>
                    )}
                    <button onClick={() => openReserved("requests")} className="btn-secondary mt-3">
                      Open department requests
                    </button>
                  </div>
                </div>
              </section>
            </>
          )}

          {view === "work" && (
            <DepartmentWorkspace
              department={department}
              assignedOnly={assignedOnly}
              canCreate={canCreate}
              tasks={visible}
              filter={filter}
              query={query}
              onFilter={setFilter}
              onQuery={setQuery}
              onNew={() => setCreate(true)}
              onOpenTask={() => {}}
            />
          )}

          {view === "custom" && customTab && (
            <section className="surface min-h-72 p-6">
              <p className="text-[10px] font-semibold uppercase tracking-widest text-msi-red">{department.name} · {customTab.kind} screen</p>
              <h1 className="mt-2 text-xl font-semibold">{customTab.label}</h1>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">{customTab.description || "This department screen is configured by the DSA Super Admin. Its workflow can be connected in a later implementation phase."}</p>
              <div className="mt-5 grid gap-3 sm:grid-cols-3">
                <div className="surface p-4">
                  <b className="block text-lg">{requests.filter((item: any) => item.target_code === department.code || item.target_name === department.name).length}</b>
                  <span className="text-xs text-slate-500">Department requests</span>
                </div>
                <div className="surface p-4">
                  <b className="block text-lg">{tasks.filter((item) => item.status !== "Completed").length}</b>
                  <span className="text-xs text-slate-500">Open work items</span>
                </div>
                <div className="surface p-4">
                  <b className="block text-lg">{workspaceTabs.length}</b>
                  <span className="text-xs text-slate-500">Configured workspace tabs</span>
                </div>
              </div>
            </section>
          )}

          {view === "exit" && canAccessExit && <ExitProcessWorkspace panel={exitView} onPanelChange={setExitView} />}

          {view === "requests" && (
            <DepartmentRequests
              departments={departments.map(({ code, name }) => ({ code, name }))}
              currentDepartmentCode={department.code}
              isPlatformAdmin={isAdmin}
              canCreate={isAdmin || user.permissions.includes("department.requests.create") || canCreate}
            />
          )}

          {view === "people" && (
            <>
              <h1 className="mb-1 text-2xl font-semibold">People & access</h1>
              <p className="mb-5 text-sm text-slate-500">Department roles and user accounts</p>
              {isAdmin || user.permissions.includes("department.users.manage") ? (
                <UserAccessPanel
                  isDemo={false}
                  departments={(isAdmin ? departments : [department]).map(({ code, name }) => ({ code, name }))}
                  isPlatformAdmin={isAdmin}
                  canManageDepartmentUsers={user.permissions.includes("department.users.manage")}
                  currentDepartmentCode={department.code}
                  currentUserId={user.id}
                />
              ) : (
                <section className="surface p-5">Your account has {accountRoleLabel} access in {department.name}. Contact the department head to request a role change.</section>
              )}
            </>
          )}

          {view === "platform" && (
            <>
              <h1 className="text-2xl font-semibold">Platform setup</h1>
              <p className="mt-1 mb-5 text-sm text-slate-500">Company departments and central workspace configuration.</p>
              <section className="surface divide-y">
                {departments.map((d) => (
                  <div key={d.code} className="flex justify-between p-4 text-sm">
                    <span>{d.name}</span>
                    <span className="text-xs text-slate-400">{d.code} · {d.module_status || "available"}</span>
                  </div>
                ))}
              </section>
            </>
          )}

          {view === "profile" && <ProfilePage user={user} department={department} isPlatformAdmin={isAdmin} onBack={() => { const home = workspaceTabs.find((tab) => tab.kind === "main") || workspaceTabs[0]; if (home) openWorkspaceTab(home); }} />}

          {create && (
            <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/40 p-4">
              <form onSubmit={createTask} className="surface w-full max-w-lg p-5">
                <div className="flex justify-between">
                  <h2 className="font-semibold">New {department.name} work item</h2>
                  <button type="button" onClick={() => setCreate(false)}>
                    <X size={16} />
                  </button>
                </div>
                <label className="field-label mt-4">Title</label>
                <input name="title" required className="field" />
                <label className="field-label mt-3">Description</label>
                <textarea name="description" className="field min-h-20" />
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="field-label mt-3">Category</label>
                    <input name="category" className="field" defaultValue="General" />
                  </div>
                  <div>
                    <label className="field-label mt-3">Priority</label>
                    <select name="priority" className="field">
                      <option>normal</option>
                      <option>low</option>
                      <option>high</option>
                      <option>critical</option>
                    </select>
                  </div>
                </div>
                <label className="field-label mt-3">Due date</label>
                <input name="dueDate" type="date" className="field" />
                <button disabled={busy} className="btn-primary mt-4 w-full">
                  {busy ? "Saving…" : "Create work item"}
                </button>
              </form>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

function ShieldIcon() {
  return <span className="text-lg">⌑</span>;
}
