"use client";

// Project status register: the "Project Status" Excel tab, one row per project.
import { useMemo, useState } from "react";
import Link from "next/link";
import * as XLSX from "xlsx";
import { Download } from "lucide-react";
import { AppShell } from "@/components/ui-kit";
import { ErrorBox, usePmData } from "@/components/pm";
import { StatusPanel } from "@/components/pm/status-panel";
import { PROJECT_STAGES, UNFILED } from "@/lib/pm";
import {
  DEPARTMENTS, NOT_SET, REGISTER_PRIORITIES, REGISTER_STATUSES,
  excelTable, needsUpdate, showDate, toRow, today, updateDates, type RegisterRow,
} from "@/lib/pm-status";

// [text, background]
const TONE: Record<string, [string, string]> = {
  Open: ["#1d4ed8", "#e6edff"], "In Process": ["#9a4a00", "#fff0dd"], POC: ["#6b21a8", "#f3e8ff"],
  Hold: ["#7a5b00", "#fff6c7"], Closed: ["#14664f", "#def5ea"], "N.A.": ["#4b4d63", "#eef0f5"],
  High: ["#b42318", "#fdecec"], Medium: ["#8a5300", "#fff3dc"], Low: ["#4b4d63", "#eef0f5"],
};
const PRIORITY_RANK: Record<string, number> = { High: 0, Medium: 1, Low: 2 };

function Tag({ value }: { value: string }) {
  const [color, background] = TONE[value] || ["#4b4d63", "#eef0f5"];
  return <span style={{ color, background, borderRadius: 99, padding: "3px 10px", fontSize: 12, fontWeight: 600, whiteSpace: "nowrap" }}>{value || NOT_SET}</span>;
}

const css = `
.reg-wrap{overflow:auto;max-height:68vh;border:1px solid var(--line);border-radius:14px;background:#fff}
.reg{width:100%;border-collapse:separate;border-spacing:0;font-size:13px}
.reg th,.reg td{padding:12px;text-align:left;vertical-align:top;border-bottom:1px solid var(--line)}
.reg th{position:sticky;top:0;z-index:2;background:#f4f5fa;font-size:12px;white-space:nowrap}
.reg th:first-child,.reg td:first-child{position:sticky;left:0;border-right:1px solid var(--line)}
.reg td:first-child{background:#fff;z-index:1}
.reg th:first-child{z-index:3}
.reg tbody tr{cursor:pointer}
.reg tbody tr:hover td{background:#f8f9fd}
.reg .clamp{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;white-space:pre-line;overflow-wrap:anywhere}
.reg .open{border:0;background:none;padding:0;font:inherit;font-weight:700;color:var(--primary);cursor:pointer;white-space:nowrap}
`;

export default function ProjectStatusPage() {
  const { projects, unfiled, loading, loadError, reload } = usePmData();
  const [status, setStatus] = useState("All");
  const [query, setQuery] = useState("");
  const [priority, setPriority] = useState("");
  const [stage, setStage] = useState("");
  const [department, setDepartment] = useState("");
  const [pendingOnly, setPendingOnly] = useState(false);
  const [view, setView] = useState<"register" | "daily">("register");
  const [openKey, setOpenKey] = useState("");

  const day = today();
  const rows = useMemo(
    () => projects.map(toRow).sort((a, b) => (a.project.code || "~").localeCompare(b.project.code || "~", undefined, { numeric: true }) || a.project.name.localeCompare(b.project.name)),
    [projects]);

  const q = query.trim().toLowerCase();
  // All filters except status, so the status counts match what a click will show.
  const base = rows.filter((r) =>
    (!priority || r.priority === priority) && (!stage || r.project.stage === stage) &&
    (!department || r.department === department) && (!pendingOnly || needsUpdate(r, day)) &&
    [r.project.code, r.project.name, r.project.customer, r.project.location, r.resource, r.issues, r.actionTaken, r.remark, r.updates[0]?.text]
      .join(" ").toLowerCase().includes(q));
  const inStatus = (r: RegisterRow, s: string) => s === "All" || (s === NOT_SET ? !REGISTER_STATUSES.includes(r.status) : r.status === s);
  const shown = base.filter((r) => inStatus(r, status))
    .sort((a, b) => view === "daily" ? (PRIORITY_RANK[a.priority] ?? 3) - (PRIORITY_RANK[b.priority] ?? 3) : 0);

  const tabs = ["All", ...REGISTER_STATUSES, ...(rows.some((r) => inStatus(r, NOT_SET)) ? [NOT_SET] : [])];
  const dates = updateDates(shown).slice(-5);
  const waiting = rows.filter((r) => needsUpdate(r, day)).length;
  const selected = rows.find((r) => r.key === openKey);
  const filtering = status !== "All" || q || priority || stage || department || pendingOnly;

  function clearFilters() {
    setStatus("All"); setQuery(""); setPriority(""); setStage(""); setDepartment(""); setPendingOnly(false);
  }

  function download() {
    const table = excelTable(shown);
    const sheet = XLSX.utils.aoa_to_sheet(table);
    sheet["!cols"] = table[0].map((_, i) => ({ wch: [16, 10, 40, 30, 26, 20, 20, 12, 12, 36, 12, 32, 20, 28][i] ?? 26 }));
    sheet["!autofilter"] = { ref: sheet["!ref"] as string };
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, "Project Status");
    XLSX.writeFile(book, `Project_Status_${day}.xlsx`);
  }

  const filter = (label: string, value: string, set: (v: string) => void, options: string[]) => (
    <select className="inp" style={{ width: "auto" }} aria-label={label} value={value} onChange={(e) => set(e.target.value)}>
      <option value="">{label}: All</option>
      {options.map((o) => <option key={o}>{o}</option>)}
    </select>
  );

  const identity = (r: RegisterRow) => (
    <td style={{ minWidth: 118 }}>
      <button type="button" className="open" aria-label={`Open status of ${r.project.name}`}>{r.project.code || "No number"}</button>
    </td>
  );
  const application = (r: RegisterRow) => (
    <td style={{ minWidth: 240, maxWidth: 300 }}>
      <div className="clamp" style={{ fontWeight: 600 }}>{r.project.name}</div>
      <div className="muted" style={{ fontSize: 12 }}>{[r.project.customer, r.project.location].filter(Boolean).join(" · ")}</div>
    </td>
  );

  return (
    <AppShell outside={selected && <StatusPanel key={selected.key} row={selected} onClose={() => setOpenKey("")} onSaved={reload} />}>
      <style>{css}</style>
      <div className="head">
        <div>
          <h1>Project status</h1>
          <p>{shown.length} of {rows.length} projects · click a row to update it</p>
        </div>
        <button className="btn primary" onClick={download} disabled={!shown.length}><Download size={16} /> Download Excel</button>
      </div>

      <ErrorBox message={loadError} />

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }} aria-label="Filter by status">
        {tabs.map((s) => (
          <button key={s} className={`chip ${status === s ? "on" : ""}`} aria-pressed={status === s} onClick={() => setStatus(s)}>
            {s} ({base.filter((r) => inStatus(r, s)).length})
          </button>
        ))}
      </div>

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: 14 }}>
        <input className="inp" style={{ flex: "1 1 220px", maxWidth: 320 }} placeholder="Search number, project, customer, resource" aria-label="Search" value={query} onChange={(e) => setQuery(e.target.value)} />
        {filter("Priority", priority, setPriority, REGISTER_PRIORITIES)}
        {filter("Stage", stage, setStage, PROJECT_STAGES)}
        {filter("Department", department, setDepartment, DEPARTMENTS)}
        <button className={`chip ${pendingOnly ? "on" : ""}`} aria-pressed={pendingOnly} onClick={() => setPendingOnly(!pendingOnly)}>No update today ({waiting})</button>
        {filtering && <button className="btn ghost sm" onClick={clearFilters}>Clear filters</button>}
        <div style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
          <button className={`chip ${view === "register" ? "on" : ""}`} onClick={() => setView("register")}>Register</button>
          <button className={`chip ${view === "daily" ? "on" : ""}`} onClick={() => setView("daily")}>Daily updates</button>
        </div>
      </div>

      {loading ? <p className="muted">Loading project status…</p> : !shown.length ? (
        <div className="empty">{rows.length ? "No project matches these filters." : <>No projects yet. <Link href="/admin?new=1">Create the first one.</Link></>}</div>
      ) : (
        <div className="reg-wrap">
          <table className="reg">
            {view === "register" ? (
              <>
                <thead><tr>{["Project no.", "Application / customer", "Priority", "Status", "Stage", "Resource", "Schedule", "Issues / pending points", "Action taken", "Remark", "Latest update"].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
                <tbody>
                  {shown.map((r) => (
                    <tr key={r.key} onClick={() => setOpenKey(r.key)}>
                      {identity(r)}
                      {application(r)}
                      <td><Tag value={r.priority} /></td>
                      <td><Tag value={r.status} /></td>
                      <td style={{ minWidth: 130 }}>{r.project.stage || "-"}</td>
                      <td style={{ minWidth: 130 }}>{r.resource || "-"}<div className="muted" style={{ fontSize: 12 }}>{r.department}</div></td>
                      <td style={{ whiteSpace: "nowrap" }}>
                        <div><span className="muted">Start </span>{showDate(r.startDate) || "-"}</div>
                        <div><span className="muted">End </span>{showDate(r.endDate) || "-"}</div>
                      </td>
                      <td style={{ minWidth: 220 }}><div className="clamp">{r.issues || "-"}</div></td>
                      <td style={{ minWidth: 200 }}><div className="clamp">{r.actionTaken || "-"}</div></td>
                      <td style={{ minWidth: 170 }}><div className="clamp">{r.remark || "-"}</div></td>
                      <td style={{ minWidth: 220 }}>
                        {r.updates[0] ? <><div style={{ fontWeight: 700, fontSize: 12 }}>{showDate(r.updates[0].date)}</div><div className="clamp">{r.updates[0].text}</div></> : <span className="muted">No update yet</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </>
            ) : (
              <>
                <thead><tr>
                  <th scope="col">Project no.</th><th scope="col">Application / customer</th><th scope="col">Status</th>
                  {dates.map((d) => <th key={d} scope="col">{showDate(d)}</th>)}
                  {!dates.length && <th scope="col">Updates</th>}
                </tr></thead>
                <tbody>
                  {shown.map((r) => (
                    <tr key={r.key} onClick={() => setOpenKey(r.key)}>
                      {identity(r)}
                      {application(r)}
                      <td><Tag value={r.status} /></td>
                      {dates.map((d) => <td key={d} style={{ minWidth: 170 }}><div className="clamp">{r.updates.find((u) => u.date === d)?.text || "-"}</div></td>)}
                      {!dates.length && <td className="muted">No daily updates yet</td>}
                    </tr>
                  ))}
                </tbody>
              </>
            )}
          </table>
        </div>
      )}

      {view === "daily" && <p className="muted" style={{ fontSize: 13, marginTop: 8 }}>Shows the latest 5 update dates. Open a project for its full history. The Excel download includes every date.</p>}
      {unfiled.length > 0 && (
        <p style={{ marginTop: 12, fontSize: 13 }}><Link href={`/admin/projects/${UNFILED}`}>{unfiled.length} record(s) without a project are not in this register. Review</Link></p>
      )}
    </AppShell>
  );
}