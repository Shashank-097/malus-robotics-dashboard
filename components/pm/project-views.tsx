"use client";

// Project card, summary numbers and the detailed task list.
import { useState } from "react";
import Link from "next/link";
import { Pencil, Trash2 } from "lucide-react";
import { Avatar, StatusPill, normStatus, isOverdue, fmt, PRIORITY_COLOR } from "@/components/ui-kit";
import { ErrorBox, api, errorText } from "@/components/pm";
import { getAssignees, isProjectStage, samePerson, taskId, type Assignee, type Project, type Task } from "@/lib/pm";

export const VIEWS = ["Active", "Overdue", "On hold", "Completed", "All"] as const;
export type View = (typeof VIEWS)[number];

export function inView(t: Task, view: View) {
  const s = normStatus(t.status);
  if (view === "Active") return s === "Open" || s === "In Process";
  if (view === "Overdue") return isOverdue(t);
  if (view === "On hold") return s === "Hold";
  if (view === "Completed") return s === "Closed";
  return true;
}

const dueTime = (t: Task) => new Date(t.endDate || "").getTime() || Number.MAX_SAFE_INTEGER;
export const byDue = (a: Task, b: Task) => dueTime(a) - dueTime(b);

export const personKey = (a: Assignee) => a.id || a.name;

// People come from tasks only; projects themselves have no assignees.
export function peopleOn(tasks: Task[]) {
  const out: Assignee[] = [];
  for (const t of tasks)
    for (const a of getAssignees(t))
      if (a.name && !out.some((x) => samePerson(x, a))) out.push(a);
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

export const hasPerson = (t: Task, person: Assignee) => getAssignees(t).some((a) => samePerson(a, person));

export function summarize(p: Project) {
  const count = (v: View) => p.tasks.filter((t) => inView(t, v)).length;
  const done = count("Completed");
  const total = p.tasks.filter((t) => normStatus(t.status) !== "N.A.").length;
  const active = count("Active"), overdue = count("Overdue"), hold = count("On hold");
  const health =
    !p.tasks.length ? { label: "No tasks yet", color: "#6b6d85" } :
    overdue ? { label: "Needs attention", color: "#c4222f" } :
    active ? { label: "In progress", color: "#4b44b3" } :
    hold ? { label: "On hold", color: "#8a6100" } :
    total && done === total ? { label: "Completed", color: "#14795f" } :
    { label: "No active tasks", color: "#6b6d85" };
  const next = p.tasks.filter((t) => (inView(t, "Active") || inView(t, "On hold")) && t.endDate).sort(byDue)[0];
  return { active, overdue, hold, done, total, pct: total ? Math.round((done / total) * 100) : 0, health, next };
}

export function Badge({ text, color }: { text: string; color: string }) {
  return <span style={{ fontSize: 12, fontWeight: 600, color, background: `${color}1a`, borderRadius: 99, padding: "3px 10px", whiteSpace: "nowrap" }}>{text}</span>;
}

export function Progress({ value, label }: { value: number; label: string }) {
  return (
    <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
      <span className="pb" style={{ flex: 1 }} role="progressbar" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${value}%` }} /></span>
      <strong style={{ fontSize: 13 }}>{value}%</strong>
    </div>
  );
}

export function ProjectCard({ project: p, href }: { project: Project; href: string }) {
  const s = summarize(p);
  const people = peopleOn(p.tasks);
  const stats: [string, number, string][] = [
    ["Active", s.active, "inherit"], ["Overdue", s.overdue, s.overdue ? "#c4222f" : "inherit"],
    ["On hold", s.hold, "inherit"], ["Done", s.done, "inherit"],
  ];
  return (
    <Link href={href} className="card" style={{ display: "flex", flexDirection: "column", gap: 14, color: "inherit", textDecoration: "none", minWidth: 0 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
        <span className="truncate" style={{ fontSize: 13, fontWeight: 700, color: "var(--primary)" }}>{p.code || "No code"}</span>
        <Badge text={s.health.label} color={s.health.color} />
      </div>
      <div style={{ minWidth: 0 }}>
        <h2 className="truncate" style={{ fontSize: 18 }} title={p.name}>{p.name}</h2>
        <div className="muted truncate" style={{ fontSize: 13 }}>{[p.customer, p.location].filter(Boolean).join(" · ") || "No customer or location"}</div>
        {isProjectStage(p.stage) && p.stage !== "N.A" && <div className="muted" style={{ fontSize: 13 }}>Stage: {p.stage}</div>}
      </div>
      <Progress value={s.pct} label={`${p.name} progress`} />
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", background: "var(--soft)", borderRadius: 10, padding: "10px 4px", textAlign: "center" }}>
        {stats.map(([label, n, color]) => (
          <div key={label}><div style={{ fontSize: 18, fontWeight: 700, color }}>{n}</div><div className="muted" style={{ fontSize: 11 }}>{label}</div></div>
        ))}
      </div>
      <div style={{ fontSize: 13, minWidth: 0 }}>
        <div className="muted">Next due</div>
        <div className="truncate" style={{ fontWeight: 600 }}>{s.next ? `${fmt(s.next.endDate)} · ${s.next.stage}` : "Nothing scheduled"}</div>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "auto", borderTop: "1px solid var(--line)", paddingTop: 12 }}>
        <span style={{ display: "flex", alignItems: "center" }} title={people.map((a) => a.name).join(", ")}>
          {people.slice(0, 4).map((a) => <span key={personKey(a)} style={{ marginRight: 4, display: "inline-flex" }}><Avatar name={a.name} size={26} /></span>)}
          {people.length > 4 && <span className="muted" style={{ fontSize: 12 }}>+{people.length - 4}</span>}
          {!people.length && <span className="muted" style={{ fontSize: 12 }}>No one on tasks yet</span>}
        </span>
        <span style={{ fontSize: 13, fontWeight: 600, color: "var(--primary)" }}>Open project →</span>
      </div>
    </Link>
  );
}

function Detail({ label, value, alert }: { label: string; value: string; alert?: boolean }) {
  return (
    <div style={{ minWidth: 0 }}>
      <div className="muted" style={{ fontSize: 11 }}>{label}</div>
      <div className="break-words" style={{ fontSize: 13, fontWeight: 600, color: alert ? "#c4222f" : "inherit" }}>{value}</div>
    </div>
  );
}

export function TaskCards({ tasks, onEdit, onChanged, emptyText }: {
  tasks: Task[]; onEdit: (t: Task) => void; onChanged: () => void; emptyText: string;
}) {
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState("");

  async function remove(t: Task) {
    if (!window.confirm(`Permanently delete "${t.stage || "Untitled record"}"? This cannot be undone.`)) return;
    setDeleting(taskId(t)); setError("");
    try { await api("/api/progress", "DELETE", { id: taskId(t) }); onChanged(); }
    catch (e) { setError(errorText(e)); }
    setDeleting("");
  }

  return (
    <>
      <ErrorBox message={error} />
      {!tasks.length && <div className="empty">{emptyText}</div>}
      <ul style={{ display: "grid", gap: 12 }}>
        {[...tasks].sort(byDue).map((t, i) => {
          const late = isOverdue(t);
          const people = getAssignees(t);
          const notes = [["Pending points", t.pendingPoints], ["Action taken", t.actionTaken], ["Remarks", t.remarks]].filter(([, v]) => v);
          return (
            <li key={taskId(t) || i} className="card" style={{ minWidth: 0 }}>
              <div style={{ display: "flex", gap: 12, justifyContent: "space-between", alignItems: "flex-start" }}>
                <div style={{ minWidth: 0 }}>
                  <h3 className="break-words" style={{ fontSize: 15, fontWeight: 700, marginBottom: 6 }}>{t.stage || "Untitled record"}</h3>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                    <StatusPill status={t.status} />
                    {t.priority && <Badge text={`${t.priority} priority`} color={PRIORITY_COLOR[t.priority] || "#6b6d85"} />}
                    {late && <Badge text="Overdue" color="#c4222f" />}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
                  <button className="btn ghost sm" onClick={() => onEdit(t)} disabled={!taskId(t)} aria-label={`Edit ${t.stage || "record"}`}><Pencil size={14} /> Edit</button>
                  <button className="btn ghost sm" onClick={() => remove(t)} disabled={!taskId(t) || deleting === taskId(t)} aria-label={`Delete ${t.stage || "record"}`}><Trash2 size={14} /></button>
                </div>
              </div>

              <div style={{ display: "flex", gap: 14, flexWrap: "wrap", margin: "14px 0", fontSize: 13 }}>
                {people.map((a) => <span key={personKey(a)} style={{ display: "inline-flex", gap: 6, alignItems: "center" }}><Avatar name={a.name || "?"} size={24} />{a.name}</span>)}
                {!people.length && <span className="muted">Unassigned</span>}
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(120px,1fr))", gap: 12 }}>
                <Detail label="Start" value={t.startDate ? fmt(t.startDate) : "Not set"} />
                <Detail label="Due" value={t.endDate ? fmt(t.endDate) : "Not set"} alert={late} />
                <Detail label="Department" value={t.department || "Not set"} />
                <Detail label="Assigned by" value={t.uploadedBy || "Not set"} />
              </div>

              {notes.length > 0 && (
                <dl style={{ marginTop: 14, borderTop: "1px solid var(--line)", paddingTop: 12, display: "grid", gap: 8 }}>
                  {notes.map(([label, value]) => (
                    <div key={label}>
                      <dt className="muted" style={{ fontSize: 11 }}>{label}</dt>
                      <dd className="break-words" style={{ fontSize: 13, whiteSpace: "pre-wrap", margin: 0 }}>{value}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}