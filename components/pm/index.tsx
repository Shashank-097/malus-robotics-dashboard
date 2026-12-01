"use client";

// Shared UI: data loading, drawers, and ONE task list used by every task screen.
import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { Pencil, Trash2, X } from "lucide-react";
import { Avatar, StatusPill, normStatus, isOverdue, fmt, PENDING, PRIORITY_COLOR } from "@/components/ui-kit";
import {
  MAX_ASSIGNEES, PRIORITIES, PROJECT_STAGES, STATUSES, buildLibrary, getAssignees, isProjectStage, isRealTask, samePerson, taskId,
  type Assignee, type Employee, type Project, type ProjectFields, type SavedProject, type Task,
} from "@/lib/pm";

/* ---------------- data ---------------- */

export async function api(url: string, method = "GET", body?: unknown) {
  const res = await fetch(url, {
    method, cache: "no-store",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data || data.success === false) throw new Error(data?.message || `Request failed (${res.status})`);
  return data;
}

export const errorText = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");

export function usePmData() {
  const [rows, setRows] = useState<Task[]>([]);
  const [saved, setSaved] = useState<SavedProject[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const reload = useCallback(async () => {
    const problems: string[] = [];
    await Promise.all([
      api("/api/progress").then((d) => setRows(Array.isArray(d) ? d : d.progress || [])).catch((e) => problems.push("Tasks: " + errorText(e))),
      api("/api/pm-projects").then((d) => setSaved(d.projects || [])).catch((e) => problems.push("Projects: " + errorText(e))),
      api("/api/employees").then((d) => setEmployees(d.employees || [])).catch((e) => problems.push("Employees: " + errorText(e))),
    ]);
    setLoadError(problems.join(" · "));
    setLoading(false);
  }, []);

  useEffect(() => {
    reload();
    const id = setInterval(reload, 30000);
    return () => clearInterval(id);
  }, [reload]);

  const library = useMemo(() => buildLibrary(saved, rows), [saved, rows]);
  return { ...library, employees, loading, loadError, reload };
}

/* ---------------- small pieces ---------------- */

export function ErrorBox({ message }: { message: string }) {
  if (!message) return null;
  return <div role="alert" style={{ background: "#fdecec", color: "#b42318", border: "1px solid #f7cfcf", borderRadius: 11, padding: "10px 13px", fontSize: 14, marginBottom: 12 }}>{message}</div>;
}

export function Drawer({ title, onClose, onSubmit, children }: {
  title: string; onClose: () => void; onSubmit: (e: FormEvent) => void; children: ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-40 flex justify-end" role="dialog" aria-modal="true" aria-label={title}>
      <div className="scrim absolute inset-0" style={{ background: "rgba(20,20,45,.4)" }} onClick={onClose} />
      <form onSubmit={onSubmit} className="drawer relative w-full max-w-[480px] h-full overflow-y-auto p-7" style={{ background: "#fff", color: "var(--ink)", borderLeft: "1px solid var(--line)" }}>
        <div className="card-h" style={{ marginBottom: 20 }}>
          <h2 style={{ fontSize: 22 }}>{title}</h2>
          <button type="button" className="btn ghost sm" onClick={onClose} aria-label="Close"><X size={16} /></button>
        </div>
        <div className="grid gap-4">{children}</div>
      </form>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label style={{ display: "block" }}><span className="lbl" style={{ display: "block" }}>{label}</span>{children}</label>;
}

/* ---------------- project form (no assignees) ---------------- */

export function ProjectDrawer({ project, onClose, onSaved }: {
  project?: Project; onClose: () => void; onSaved: (id: string) => void;
}) {
  const [f, setF] = useState<ProjectFields>({
    code: project?.code || "", name: project?.name || "", customer: project?.customer || "",
    location: project?.location || "", stage: project?.stage || "", description: project?.description || "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k: keyof ProjectFields, v: string) => setF((p) => ({ ...p, [k]: v }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!f.name.trim()) return setError("Project name is required.");
    setBusy(true); setError("");
    try {
      const d = project
        ? await api("/api/pm-projects", "PUT", { ...f, id: project.savedId, previous: { code: project.code, name: project.name } })
        : await api("/api/pm-projects", "POST", f);
      onSaved(d.id);
    } catch (err) { setError(errorText(err)); setBusy(false); }
  }

  return (
    <Drawer title={project ? "Edit project" : "New project"} onClose={onClose} onSubmit={submit}>
      <Field label="Project name"><input className="inp" autoFocus value={f.name} onChange={(e) => set("name", e.target.value)} /></Field>
      <Field label="Project code"><input className="inp" value={f.code} onChange={(e) => set("code", e.target.value)} /></Field>
      <Field label="Customer"><input className="inp" value={f.customer} onChange={(e) => set("customer", e.target.value)} /></Field>
      <Field label="Location"><input className="inp" value={f.location} onChange={(e) => set("location", e.target.value)} /></Field>
      <Field label="Stage">
        <select className="inp" value={f.stage} onChange={(e) => set("stage", e.target.value)}>
          <option value="">Not set</option>
          {PROJECT_STAGES.map((s) => <option key={s}>{s}</option>)}
        </select>
      </Field>
      <Field label="Description"><textarea className="inp" rows={3} value={f.description} onChange={(e) => set("description", e.target.value)} /></Field>
      <ErrorBox message={error} />
      <button className="btn primary block" disabled={busy}>{busy ? "Saving…" : project ? "Save changes" : "Create project"}</button>
    </Drawer>
  );
}

/* ---------------- task form (add + edit) ---------------- */

const dateValue = (v?: string) => (/^\d{4}-\d{2}-\d{2}/.test(v || "") ? v!.slice(0, 10) : "");

function initialTask(t?: Task) {
  return {
    stage: t && isRealTask(t) ? t.stage || "" : "", status: t ? normStatus(t.status) : "Open", priority: t ? t.priority || "" : "Medium",
    startDate: dateValue(t?.startDate), endDate: dateValue(t?.endDate), department: t?.department || "",
    uploadedBy: t?.uploadedBy || "", actionTaken: t?.actionTaken || "", pendingPoints: t?.pendingPoints || "", remarks: t?.remarks || "",
  };
}

export function TaskDrawer({ task, project, projects, employees, onClose, onSaved }: {
  task?: Task; project?: Project; projects: Project[]; employees: Employee[];
  onClose: () => void; onSaved: () => void;
}) {
  const [start] = useState(() => initialTask(task));
  const [f, setF] = useState(start);
  const [slug, setSlug] = useState(project?.slug || "");
  const [startSlug] = useState(slug);
  const [people, setPeople] = useState<Assignee[]>(task ? getAssignees(task) : []);
  const [peopleChanged, setPeopleChanged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k: keyof typeof start, v: string) => setF((p) => ({ ...p, [k]: v }));
  const changePeople = (next: Assignee[]) => { setPeople(next); setPeopleChanged(true); };

  async function submit(e: FormEvent) {
    e.preventDefault();
    const target = projects.find((p) => p.slug === slug);
    if (!task && !target) return setError("Choose a project.");
    if (!f.stage.trim()) return setError("Describe the task.");
    if ((!task || peopleChanged) && !people.length) return setError("Assign at least one person.");
    setBusy(true); setError("");
    try {
      if (task) {
        // Send only what changed, so older values are never overwritten by blank inputs.
        const changes: Record<string, unknown> = {};
        for (const k of Object.keys(start) as (keyof typeof start)[]) if (f[k] !== start[k]) changes[k] = f[k];
        if (peopleChanged) {
          changes.assignees = people;
          changes.ownerId = people[0].id;
          changes.owner = people[0].name;
          changes.seenByOwner = false;
        }
        if (target && target.slug !== startSlug) { changes.projectId = target.code; changes.projectName = target.name; }
        // Your existing PATCH takes { id, ...fields }. The whole record is sent so nothing gets blanked.
        if (Object.keys(changes).length) await api("/api/progress", "PATCH", { ...task, ...changes, id: taskId(task) });
      } else if (target) {
        const dept = employees.find((x) => x.employeeId === people[0].id)?.department || "";
        await api("/api/progress", "POST", {
          ...f, department: f.department || dept,
          projectId: target.code, projectName: target.name, customer: target.customer, location: target.location,
          assignees: people, ownerId: people[0].id, owner: people[0].name,
          seenByOwner: false, date: new Date().toISOString().slice(0, 10),
        });
      }
      onSaved();
    } catch (err) { setError(errorText(err)); setBusy(false); }
  }

  const available = employees.filter((emp) => !people.some((a) => samePerson(a, { id: emp.employeeId, name: emp.name })));

  return (
    <Drawer title={task ? "Edit task" : "New task"} onClose={onClose} onSubmit={submit}>
      {(task || !project) && (
        <Field label="Project">
          <select className="inp" value={slug} onChange={(e) => setSlug(e.target.value)}>
            <option value="" disabled={!!project}>Select project</option>
            {projects.map((p) => <option key={p.slug} value={p.slug}>{p.code ? `${p.code} · ` : ""}{p.name}</option>)}
          </select>
        </Field>
      )}
      <Field label="Task"><textarea className="inp" rows={3} value={f.stage} onChange={(e) => set("stage", e.target.value)} /></Field>
      <div>
        <span className="lbl" style={{ display: "block" }}>Assignees ({people.length}/{MAX_ASSIGNEES})</span>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: people.length ? 8 : 0 }}>
          {people.map((a) => (
            <button key={a.id || a.name} type="button" className="chip on" aria-label={`Remove ${a.name}`}
              onClick={() => changePeople(people.filter((x) => x !== a))}>{a.name} ×</button>
          ))}
        </div>
        {people.length < MAX_ASSIGNEES && (
          <select className="inp" aria-label="Add assignee" value="" onChange={(e) => {
            const emp = employees.find((x) => x.employeeId === e.target.value);
            if (emp) changePeople([...people, { id: emp.employeeId, name: emp.name }]);
          }}>
            <option value="">+ Add person</option>
            {available.map((emp) => <option key={emp.employeeId} value={emp.employeeId}>{emp.name} ({emp.employeeId})</option>)}
          </select>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Status"><select className="inp" value={f.status} onChange={(e) => set("status", e.target.value)}>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select></Field>
        <Field label="Priority"><select className="inp" value={f.priority} onChange={(e) => set("priority", e.target.value)}>{!start.priority && <option value="">Not set</option>}{start.priority && !(PRIORITIES as readonly string[]).includes(start.priority) && <option>{start.priority}</option>}{PRIORITIES.map((s) => <option key={s}>{s}</option>)}</select></Field>
        <Field label="Start"><input type="date" className="inp" value={f.startDate} onChange={(e) => set("startDate", e.target.value)} /></Field>
        <Field label="Due"><input type="date" className="inp" value={f.endDate} onChange={(e) => set("endDate", e.target.value)} /></Field>
      </div>
      <Field label="Pending points"><textarea className="inp" rows={2} value={f.pendingPoints} onChange={(e) => set("pendingPoints", e.target.value)} /></Field>
      {task && <Field label="Action taken"><textarea className="inp" rows={2} value={f.actionTaken} onChange={(e) => set("actionTaken", e.target.value)} /></Field>}
      <Field label="Remarks"><textarea className="inp" rows={2} value={f.remarks} onChange={(e) => set("remarks", e.target.value)} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Department"><input className="inp" placeholder="From first assignee" value={f.department} onChange={(e) => set("department", e.target.value)} /></Field>
        <Field label="Assigned by"><input className="inp" value={f.uploadedBy} onChange={(e) => set("uploadedBy", e.target.value)} /></Field>
      </div>
      <ErrorBox message={error} />
      <button className="btn primary block" disabled={busy}>{busy ? "Saving…" : task ? "Save changes" : "Add task"}</button>
    </Drawer>
  );
}

/* ---------------- task list ---------------- */

const TABS = ["Pending", "Completed", "All"] as const;

// `rows` = tasks to show. The drawer is rendered by the page through AppShell's `outside`.
export function TaskList({ rows, projects, onEdit, onChanged, showProject = false }: {
  rows: Task[]; projects: Project[]; onEdit: (t: Task) => void; onChanged: () => void; showProject?: boolean;
}) {
  const [tab, setTab] = useState<(typeof TABS)[number]>("Pending");
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState("");

  const match = (t: Task, k: (typeof TABS)[number]) =>
    k === "All" || (k === "Completed" ? normStatus(t.status) === "Closed" : PENDING.includes(normStatus(t.status)));
  const due = (t: Task) => new Date(t.endDate || "").getTime() || Infinity;
  const q = query.trim().toLowerCase();
  const shown = rows
    .filter((t) => match(t, tab) && `${t.stage} ${t.projectName} ${getAssignees(t).map((a) => a.name).join(" ")}`.toLowerCase().includes(q))
    .sort((a, b) => (due(a) === due(b) ? 0 : due(a) < due(b) ? -1 : 1));

  async function remove(t: Task) {
    if (!window.confirm(`Permanently delete "${t.stage || "Untitled record"}"? This cannot be undone.`)) return;
    setDeleting(taskId(t)); setError("");
    try { await api("/api/progress", "DELETE", { id: taskId(t) }); onChanged(); }
    catch (e) { setError(errorText(e)); }
    setDeleting("");
  }

  return (
    <section aria-label="Tasks">
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14, alignItems: "center" }}>
        {TABS.map((k) => (
          <button key={k} className={`chip ${tab === k ? "on" : ""}`} onClick={() => setTab(k)}>{k} ({rows.filter((t) => match(t, k)).length})</button>
        ))}
        <input className="inp" style={{ maxWidth: 280, marginLeft: "auto" }} placeholder="Search tasks or people" aria-label="Search tasks" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      <ErrorBox message={error} />
      {!shown.length && <div className="empty">{rows.length ? "No tasks match this view." : "No tasks yet."}</div>}
      <ul className="grid gap-3">
        {shown.map((t, i) => {
          const late = isOverdue(t);
          const people = getAssignees(t);
          const project = showProject ? projects.find((p) => p.tasks.includes(t)) : undefined;
          return (
            <li key={taskId(t) || i} className="card grid gap-3 sm:grid-cols-[1fr_auto] items-center">
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600 }} className="break-words">{t.stage || "Untitled record"}</div>
                {project && <div className="muted" style={{ fontSize: 13 }}>{project.name}</div>}
                {t.pendingPoints && <div style={{ fontSize: 13, marginTop: 4 }}><span className="muted">Pending: </span>{t.pendingPoints}</div>}
                {t.actionTaken && <div style={{ fontSize: 13, marginTop: 4 }}><span className="muted">Action taken: </span>{t.actionTaken}</div>}
                <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 8, fontSize: 13, alignItems: "center" }}>
                  {people.map((a) => <span key={a.id || a.name} style={{ display: "inline-flex", gap: 5, alignItems: "center" }}><Avatar name={a.name || "?"} size={22} />{a.name}</span>)}
                  {!people.length && <span className="muted">Unassigned</span>}
                </div>
              </div>
              <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                {t.priority && <span style={{ fontSize: 12, fontWeight: 600, color: PRIORITY_COLOR[t.priority] || "var(--muted)" }}>{t.priority}</span>}
                <span style={{ fontSize: 13, color: late ? "#d92d3a" : "var(--muted)" }}>Due {fmt(t.endDate)}{late ? " · overdue" : ""}</span>
                <StatusPill status={t.status} />
                <button className="btn ghost sm" onClick={() => onEdit(t)} disabled={!taskId(t)} aria-label={`Edit ${t.stage || "record"}`}><Pencil size={14} /></button>
                <button className="btn ghost sm" onClick={() => remove(t)} disabled={!taskId(t) || deleting === taskId(t)} aria-label={`Delete ${t.stage || "record"}`}><Trash2 size={14} /></button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}