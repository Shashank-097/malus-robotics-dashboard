"use client";

// Project repository: one clickable card per project.
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Search } from "lucide-react";
import { AppShell } from "@/components/ui-kit";
import { ErrorBox, ProjectDrawer, api, errorText, usePmData } from "@/components/pm";
import { ProjectCard, hasPerson, peopleOn, personKey, summarize } from "@/components/pm/project-views";
import { UNFILED } from "@/lib/pm";

const SORTS = ["Needs attention", "Name", "Most active"] as const;

export default function ProjectLibraryPage() {
  const router = useRouter();
  const { projects, unfiled, loading, loadError, reload } = usePmData();
  const [query, setQuery] = useState("");
  const [person, setPerson] = useState("");
  const [sort, setSort] = useState<(typeof SORTS)[number]>("Needs attention");
  const [creating, setCreating] = useState(false);
  const [sheet, setSheet] = useState({ busy: false, message: "" });

  useEffect(() => { if (new URLSearchParams(window.location.search).has("new")) setCreating(true); }, []);

  async function saveSheet() {
    setSheet({ busy: true, message: "" });
    try {
      let user: { employeeId?: string } | null = null;
      try { user = JSON.parse(localStorage.getItem("currentUser") || "null"); } catch {}
      const d = await api("/api/save-daily-progress", "POST", { savedBy: user?.employeeId || "Admin" });
      setSheet({ busy: false, message: d.message || "Today's sheet saved." });
    } catch (e) { setSheet({ busy: false, message: errorText(e) }); }
  }

  const people = peopleOn(projects.flatMap((p) => p.tasks));
  const chosen = people.find((a) => personKey(a) === person);
  const q = query.trim().toLowerCase();
  const shown = projects
    .filter((p) => `${p.name} ${p.code} ${p.customer} ${p.location}`.toLowerCase().includes(q))
    .filter((p) => !chosen || p.tasks.some((t) => hasPerson(t, chosen)))
    .sort((a, b) => {
      const x = summarize(a), y = summarize(b);
      if (sort === "Needs attention") return y.overdue - x.overdue || y.active - x.active || a.name.localeCompare(b.name);
      if (sort === "Most active") return y.active - x.active || a.name.localeCompare(b.name);
      return a.name.localeCompare(b.name);
    });

  return (
    <AppShell outside={creating && (
      <ProjectDrawer onClose={() => setCreating(false)} onSaved={(id) => { setCreating(false); reload(); router.push(`/admin/projects/${id}`); }} />
    )}>
      <div className="head">
        <div><h1>Project repository</h1><p>{shown.length} of {projects.length} projects · open a project to see its tasks</p></div>
        <button className="btn primary" onClick={() => setCreating(true)}><Plus size={16} /> New project</button>
      </div>

      <ErrorBox message={loadError} />

      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-start", marginBottom: 20 }}>
        <div style={{ position: "relative", flex: "1 1 240px", maxWidth: 360 }}>
          <Search size={15} className="muted" style={{ position: "absolute", left: 12, top: 13 }} />
          <input className="inp" style={{ paddingLeft: 36 }} placeholder="Search project, code, customer" aria-label="Search projects" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <select className="inp" style={{ width: "auto" }} aria-label="Filter by person" value={person} onChange={(e) => setPerson(e.target.value)}>
          <option value="">Everyone</option>
          {people.map((a) => <option key={personKey(a)} value={personKey(a)}>{a.name}</option>)}
        </select>
        <select className="inp" style={{ width: "auto" }} aria-label="Sort projects" value={sort} onChange={(e) => setSort(e.target.value as (typeof SORTS)[number])}>
          {SORTS.map((s) => <option key={s} value={s}>Sort: {s}</option>)}
        </select>
        <details style={{ marginLeft: "auto" }}>
          <summary className="btn ghost">Reports and sheets</summary>
          <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
            <button className="btn ghost sm" onClick={saveSheet} disabled={sheet.busy}>{sheet.busy ? "Saving…" : "Save today's sheet"}</button>
            <Link href="/upload" className="btn ghost sm">Upload Excel sheet</Link>
            <Link href="/submit-report" className="btn ghost sm">Submit report</Link>
            <Link href="/admin/daily-reports" className="btn ghost sm">Previous reports</Link>
            {sheet.message && <p role="status" className="muted" style={{ fontSize: 13 }}>{sheet.message}</p>}
          </div>
        </details>
      </div>

      {loading ? <p className="muted">Loading projects…</p> : !shown.length ? (
        <div className="empty">{projects.length ? "No project matches your search or filter." : "No projects yet. Create your first project."}</div>
      ) : (
        <div style={{ display: "grid", gap: 18, gridTemplateColumns: "repeat(auto-fill,minmax(min(100%,300px),1fr))" }}>
          {shown.map((p) => (
            <ProjectCard key={p.slug} project={p}
              href={`/admin/projects/${p.slug}${chosen ? `?person=${encodeURIComponent(person)}` : ""}`} />
          ))}
        </div>
      )}

      {unfiled.length > 0 && (
        <p style={{ marginTop: 20, fontSize: 14 }}>
          <Link href={`/admin/projects/${UNFILED}`}>{unfiled.length} older {unfiled.length === 1 ? "record has" : "records have"} no project. Review</Link>
        </p>
      )}
    </AppShell>
  );
}