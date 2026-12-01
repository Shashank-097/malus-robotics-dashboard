// Status register logic, matching the "Project Status" Excel tab. No React here.
import { clean, getAssignees, type Project, type ProjectUpdate, type StatusFields, type Task } from "@/lib/pm";

export const REGISTER_STATUSES = ["Open", "In Process", "POC", "Hold", "Closed", "N.A."];
export const REGISTER_PRIORITIES = ["High", "Medium", "Low"];
export const DEPARTMENTS = ["Projects", "Mech Design", "Control Design", "Software Design", "Commissioning", "N.A."];
export const NOT_SET = "Not set";
const LIVE = ["Open", "In Process", "POC"];

export interface RegisterRow extends StatusFields {
  key: string; project: Project; resource: string;
  updates: ProjectUpdate[];   // newest first
}

const pick = (list: string[], v: string) => list.find((x) => clean(x) === clean(v)) || v.trim();

export function toRow(p: Project): RegisterRow {
  // Older project records fill any field that has not been saved in the register yet.
  const older = [...p.blank].sort((a, b) => String(b._id || "").localeCompare(String(a._id || "")));
  const from = (key: keyof Task) => String(older.find((t) => t[key])?.[key] || "");
  const value = (k: keyof StatusFields, fallback: string) => p.record?.[k] ?? fallback;

  const names = (list: Task[]) => Array.from(new Set(list.flatMap((t) => getAssignees(t).map((a) => a.name)).filter(Boolean)));
  const onTasks = names(p.tasks);

  return {
    key: clean(p.code) || clean(p.name),
    project: p,
    resource: (onTasks.length ? onTasks : names(older)).join(", "),
    priority: pick(REGISTER_PRIORITIES, value("priority", from("priority"))),
    status: pick(REGISTER_STATUSES, value("status", from("status"))),
    startDate: value("startDate", from("startDate")),
    endDate: value("endDate", from("endDate")),
    issues: value("issues", from("pendingPoints")),
    actionTaken: value("actionTaken", from("actionTaken")),
    department: pick(DEPARTMENTS, value("department", from("department"))),
    remark: value("remark", from("remarks")),
    updates: [...(p.record?.updates || [])].sort((a, b) => b.date.localeCompare(a.date)),
  };
}

// Local calendar date as YYYY-MM-DD.
export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export const needsUpdate = (r: RegisterRow, day: string) => LIVE.includes(r.status) && !r.updates.some((u) => u.date === day);

// YYYY-MM-DD becomes DD/MM/YYYY. Any other text is left as typed.
export function showDate(v: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v || "");
  return m ? `${m[3]}/${m[2]}/${m[1]}` : v || "";
}

export const updateDates = (rows: RegisterRow[]) =>
  Array.from(new Set(rows.flatMap((r) => r.updates.map((u) => u.date)))).sort();

export const EXCEL_COLUMNS = ["Project Number", "Priority", "Application", "Location / Address", "Customer Name / POC", "Stage",
  "Resource", "Start date", "End Date", "Issues/Pending points", "Status", "Action taken", "Responsible Department", "Remark"];

// Header row + one row per project, then one column per update date (oldest first).
export function excelTable(rows: RegisterRow[]): string[][] {
  const dates = updateDates(rows);
  return [
    [...EXCEL_COLUMNS, ...dates.map((d) => `Date ${showDate(d)}`)],
    ...rows.map((r) => [
      r.project.code, r.priority, r.project.name, r.project.location, r.project.customer, r.project.stage === "N.A" ? "N.A." : r.project.stage,
      r.resource, showDate(r.startDate), showDate(r.endDate), r.issues, r.status, r.actionTaken, r.department, r.remark,
      ...dates.map((d) => r.updates.find((u) => u.date === d)?.text || ""),
    ]),
  ];
}