export type TaskStatus = "Not started" | "In progress" | "Pending review" | "On hold" | "Completed";
export type Priority = "Low" | "Normal" | "High" | "Critical";

export type WorkItem = {
  id: string;
  reference: string;
  title: string;
  department: string;
  category: string;
  description?: string;
  owner: string;
  ownerInitials: string;
  dueDate: string;
  status: TaskStatus;
  priority: Priority;
  progress: number;
  reviewRequired: boolean;
  pendingReason?: string;
  nextAction?: string;
};

export type Department = {
  code: string;
  name: string;
  area: string;
  state: "First module" | "Available on request";
};

export type ActivityItem = { initials: string; person: string; action: string; target: string; time: string; tone: string };
