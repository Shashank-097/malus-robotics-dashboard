// Shared by pages and API routes. No React, no database code here.

export const STATUSES = ["Open", "In Process", "Hold", "Closed", "N.A."] as const;
export const PRIORITIES = ["Low", "Medium", "High", "Critical"] as const;
export const MAX_ASSIGNEES = 3;
export const UNFILED = "unfiled";
// Same list as the "Status" tab of the Excel tracker.
export const PROJECT_STAGES = ["Pre-Sales", "Technical Proposal", "Commercial Proposal", "Negotiation", "Waiting for PO",
  "Design & Drafting", "Testing on Shopfloor", "Testing on Site", "Production Support", "N.A"];

export interface Employee { employeeId: string; name: string; department?: string }
export interface Assignee { id: string; name: string }

export interface Task {
  _id?: string; id?: string; ownerId?: string; owner?: string; assignees?: Assignee[];
  projectId?: string; projectName?: string;
  stage?: string; status?: string; priority?: string; startDate?: string; endDate?: string;
  location?: string; customer?: string; department?: string; uploadedBy?: string;
  actionTaken?: string; pendingPoints?: string; remarks?: string;
}

// A project has NO assignees. People are attached to tasks only.
export interface ProjectFields { code: string; name: string; customer: string; location: string; stage: string; description: string }
// Status register fields. Saved only through /api/pm-projects/status.
export interface StatusFields {
  priority: string; status: string; startDate: string; endDate: string;
  issues: string; actionTaken: string; department: string; remark: string;
}
export interface ProjectUpdate { date: string; text: string; by: string }
export interface SavedProject extends ProjectFields, Partial<StatusFields> { _id: string; updates?: ProjectUpdate[] }

export interface Project extends ProjectFields {
  slug: string;
  savedId: string;   // "" = known only from older rows
  tasks: Task[];     // rows with a task title
  blank: Task[];     // older rows with no task title
  record?: SavedProject;
}

export const clean = (s?: string) => (s || "").trim().toLowerCase();
export const taskId = (t: Task) => String(t._id || t.id || "");

// Older project records kept the PROJECT stage in `stage`; tasks keep their title there.
// Spelling differences are ignored: "Pre Sales" = "Pre-Sales", "N.A." = "N.A".
const letters = (s?: string) => clean(s).replace(/[^a-z]/g, "").replace("neogiation", "negotiation");
export const stageName = (s?: string) => PROJECT_STAGES.find((x) => letters(x) === letters(s)) || (s || "").trim();
export const isProjectStage = (s?: string) => !!letters(s) && PROJECT_STAGES.some((x) => letters(x) === letters(s));
export const isRealTask = (t: Task) => !!clean(t.stage) && !isProjectStage(t.stage);

export function getAssignees(t: Task): Assignee[] {
  if (t.assignees?.length) return t.assignees;
  return t.owner?.trim() || t.ownerId ? [{ id: t.ownerId || "", name: (t.owner || "").trim() }] : [];
}

export const samePerson = (a: Assignee, b: Assignee) =>
  a.id && b.id ? clean(a.id) === clean(b.id) : !!a.name && clean(a.name) === clean(b.name);

// Codes decide when both sides have one; otherwise names are compared.
export function belongsToProject(t: Task, p: { code?: string; name?: string }): boolean {
  if (clean(t.projectId) && clean(p.code)) return clean(t.projectId) === clean(p.code);
  if (clean(t.projectName)) return clean(t.projectName) === clean(p.name);
  return false;
}

export function buildLibrary(saved: SavedProject[], rows: Task[]) {
  const projects: Project[] = saved.map((s) => ({
    code: s.code || "", name: s.name || "", customer: s.customer || "", location: s.location || "",
    stage: stageName(s.stage), description: s.description || "", slug: s._id, savedId: s._id, tasks: [], blank: [], record: s,
  }));
  const unfiled: Task[] = [];
  // Rows with a code go first, so name-only rows can join them.
  const ordered = [...rows].sort((a, b) => Number(!clean(a.projectId)) - Number(!clean(b.projectId)));

  for (const t of ordered) {
    const code = (t.projectId || "").trim();
    const name = (t.projectName || "").trim();
    if (!code && !name) { unfiled.push(t); continue; }
    let p = projects.find((x) => belongsToProject(t, x)) ||
      (!name ? projects.find((x) => clean(x.name) === clean(code)) : undefined);
    if (!p) {
      p = {
        code, name: name || code, customer: t.customer || "", location: t.location || "", stage: "", description: "",
        slug: "k~" + encodeURIComponent(clean(code || name)), savedId: "", tasks: [], blank: [],
      };
      projects.push(p);
    }
    if (!p.savedId && !p.stage && isProjectStage(t.stage)) p.stage = stageName(t.stage);
    (isRealTask(t) ? p.tasks : p.blank).push(t);
  }
  projects.sort((a, b) => a.name.localeCompare(b.name));
  return { projects, unfiled };
}