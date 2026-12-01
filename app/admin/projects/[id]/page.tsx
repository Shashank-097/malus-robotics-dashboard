"use client";

// One project: summary, details, people and its tasks.
import { useEffect, useState, type CSSProperties } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ChevronLeft, Pencil, Plus, Trash2 } from "lucide-react";
import { AppShell, Avatar } from "@/components/ui-kit";
import { ErrorBox, ProjectDrawer, TaskDrawer, api, errorText, usePmData } from "@/components/pm";
import { Badge, Progress, TaskCards, VIEWS, hasPerson, inView, peopleOn, personKey, summarize, type View } from "@/components/pm/project-views";
import { UNFILED, getAssignees, isProjectStage, type Task } from "@/lib/pm";

type Panel = { kind: "project" } | { kind: "task"; task?: Task } | null;

const TILE_COLOR: Record<View, string> = { Active: "#4b44b3", Overdue: "#c4222f", "On hold": "#d49a00", Completed: "#1fa88f", All: "#1b1b2f" };

const decode = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };

export default function ProjectPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { projects, unfiled, employees, loading, loadError, reload } = usePmData();
  const [panel, setPanel] = useState<Panel>(null);
  const [view, setView] = useState<View>("Active");
  const [person, setPerson] = useState("");
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");

  useEffect(() => { setPerson(new URLSearchParams(window.location.search).get("person") || ""); }, []);

  const isUnfiled = id === UNFILED;
  const project = projects.find((p) => p.slug === id || decode(p.slug) === decode(id));
  const close = () => setPanel(null);
  const edit = (task: Task) => setPanel({ kind: "task", task });

  async function removeProject() {
    if (!project) return;
    const extra = project.blank.length ? ` ${project.blank.length} older project record(s) will also be deleted.` : "";
    if (!window.confirm(`Delete project "${project.name}"?${extra}`)) return;
    try {
      await api("/api/pm-projects", "DELETE", { id: project.savedId, code: project.code, name: project.name });
      router.push("/admin");
    } catch (e) { setError(errorText(e)); }
  }

  const all = project ? project.tasks : unfiled;
  const people = peopleOn(all);
  const chosen = people.find((a) => personKey(a) === person);
  const mine = chosen ? all.filter((t) => hasPerson(t, chosen)) : all;
  const activeView: View = isUnfiled ? "All" : view;
  const q = query.trim().toLowerCase();
  const shown = mine.filter((t) => inView(t, activeView) &&
    `${t.stage} ${t.pendingPoints} ${t.remarks} ${getAssignees(t).map((a) => a.name).join(" ")}`.toLowerCase().includes(q));
  const s = project ? summarize(project) : null;

  const details: [string, string][] = project ? [
    ["Project code", project.code], ["Customer", project.customer], ["Location", project.location],
    ["Stage", isProjectStage(project.stage) ? project.stage : ""], ["Description", project.description],
  ] : [];

  return (
    <AppShell outside={panel?.kind === "task" ? (
      <TaskDrawer task={panel.task} project={project} projects={projects} employees={employees} onClose={close} onSaved={() => { close(); reload(); }} />
    ) : panel?.kind === "project" && project ? (
      <ProjectDrawer project={project} onClose={close} onSaved={(newId) => { close(); reload(); router.replace(`/admin/projects/${newId}`); }} />
    ) : null}>
      <nav aria-label="Breadcrumb" style={{ marginBottom: 16 }}>
        <Link href="/admin" className="btn ghost sm"><ChevronLeft size={15} /> Project repository</Link>
      </nav>
      <ErrorBox message={loadError} />
      <ErrorBox message={error} />

      {loading ? <p className="muted">Loading…</p> : !project && !isUnfiled ? (
        <div className="empty">Project not found.</div>
      ) : (
        <>
          <div className="head">
            <div style={{ minWidth: 0 }}>
              <h1 className="break-words">{project ? project.name : "Records without a project"}</h1>
              <p>{project ? project.code || "No code" : "Edit a record to move it into a project, or delete it."}</p>
            </div>
            {project && (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button className="btn ghost" onClick={() => setPanel({ kind: "project" })}><Pencil size={15} /> Edit project</button>
                <button className="btn ghost" onClick={removeProject} disabled={project.tasks.length > 0}
                  title={project.tasks.length ? "Delete or move all tasks first" : undefined}><Trash2 size={15} /> Delete</button>
                <button className="btn primary" onClick={() => setPanel({ kind: "task" })}><Plus size={16} /> Add task</button>
              </div>
            )}
          </div>

          {s && (
            <>
              <section className="card" aria-label="Overall progress" style={{ marginBottom: 16 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
                  <span style={{ fontSize: 14 }}><strong>{s.done} of {s.total}</strong> tasks completed</span>
                  <Badge text={s.health.label} color={s.health.color} />
                </div>
                <Progress value={s.pct} label="Project progress" />
              </section>

              {/* These numbers are also the task filters */}
              <div className="kpis">
                {VIEWS.map((v) => (
                  <button key={v} className={`kpi ${view === v ? "on" : ""}`} style={{ "--kc": TILE_COLOR[v] } as CSSProperties} aria-pressed={view === v} onClick={() => setView(v)}>
                    <span className="kl"><span className="kd" /> {v === "All" ? "All tasks" : v}</span>
                    <div className="kn">{mine.filter((t) => inView(t, v)).length}</div>
                  </button>
                ))}
              </div>
            </>
          )}

          <div className={project ? "cols" : ""}>
            <section aria-label="Tasks" style={{ minWidth: 0 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center", marginBottom: 14 }}>
                <h2 style={{ fontSize: 18 }}>{project ? (view === "All" ? "All tasks" : `${view} tasks`) : "Records"} ({shown.length}){chosen ? ` · ${chosen.name}` : ""}</h2>
                <input className="inp" style={{ maxWidth: 280 }} placeholder="Search tasks or people" aria-label="Search tasks" value={query} onChange={(e) => setQuery(e.target.value)} />
              </div>
              {chosen && <button className="chip on" style={{ marginBottom: 12 }} onClick={() => setPerson("")}>{chosen.name} × show everyone</button>}
              <TaskCards tasks={shown} onEdit={edit} onChanged={reload}
                emptyText={!all.length ? "No tasks yet. Use Add task to create the first one." : "No tasks match this view."} />

              {project && project.blank.length > 0 && (
                <details style={{ marginTop: 24 }}>
                  <summary className="muted">{project.blank.length} older project record(s)</summary>
                  <div style={{ marginTop: 12 }}>
                    <TaskCards tasks={project.blank} onEdit={edit} onChanged={reload} emptyText="No older records." />
                  </div>
                </details>
              )}
            </section>

            {project && (
              <aside className="stack">
                <section className="card">
                  <div className="card-h"><h2>Project details</h2></div>
                  <dl style={{ display: "grid", gap: 12 }}>
                    {details.map(([label, value]) => (
                      <div key={label}>
                        <dt className="muted" style={{ fontSize: 12 }}>{label}</dt>
                        <dd className="break-words" style={{ margin: 0, fontSize: 14, fontWeight: 600, whiteSpace: "pre-wrap" }}>{value || "Not set"}</dd>
                      </div>
                    ))}
                  </dl>
                </section>
                <section className="card">
                  <div className="card-h"><div><h2>People on tasks</h2><p className="sub">Click a name to see their tasks</p></div></div>
                  {!people.length ? <div className="empty">No one has a task here yet.</div> : (
                    <ul>
                      {people.map((a) => (
                        <li key={personKey(a)}>
                          <button className={`row ${person === personKey(a) ? "on" : ""}`} aria-pressed={person === personKey(a)}
                            onClick={() => setPerson(person === personKey(a) ? "" : personKey(a))}>
                            <Avatar name={a.name} size={32} />
                            <span className="truncate" style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 600, textAlign: "left" }}>{a.name}</span>
                            <span className="muted" style={{ fontSize: 12 }}>{project.tasks.filter((t) => inView(t, "Active") && hasPerson(t, a)).length} active</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </aside>
            )}
          </div>
        </>
      )}
    </AppShell>
  );
}