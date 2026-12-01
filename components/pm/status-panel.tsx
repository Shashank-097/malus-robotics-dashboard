"use client";

// Side panel for one project: today's update, current status and update history.
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { Trash2, X } from "lucide-react";
import { ErrorBox, api, errorText } from "@/components/pm";
import { PROJECT_STAGES } from "@/lib/pm";
import { DEPARTMENTS, REGISTER_PRIORITIES, REGISTER_STATUSES, showDate, today, type RegisterRow } from "@/lib/pm-status";

function formFrom(r: RegisterRow) {
  return {
    status: r.status, stage: r.project.stage, priority: r.priority, department: r.department,
    startDate: r.startDate, endDate: r.endDate, issues: r.issues, actionTaken: r.actionTaken, remark: r.remark,
  };
}
type Form = ReturnType<typeof formFrom>;

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label style={{ display: "block", minWidth: 0 }}><span className="lbl" style={{ display: "block" }}>{label}</span>{children}</label>;
}

function Choice({ label, value, options, onChange }: { label: string; value: string; options: string[]; onChange: (v: string) => void }) {
  return (
    <Field label={label}>
      <select className="inp" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Not set</option>
        {value && !options.includes(value) && <option>{value}</option>}
        {options.map((o) => <option key={o}>{o}</option>)}
      </select>
    </Field>
  );
}

// Older sheets sometimes hold text in date cells, so keep that editable as text.
function DateField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const [isDate] = useState(!value || /^\d{4}-\d{2}-\d{2}$/.test(value));
  return <Field label={label}><input className="inp" type={isDate ? "date" : "text"} value={value} onChange={(e) => onChange(e.target.value)} /></Field>;
}

export function StatusPanel({ row, onClose, onSaved }: { row: RegisterRow; onClose: () => void; onSaved: () => Promise<void> }) {
  const textFor = (day: string) => row.updates.find((u) => u.date === day)?.text || "";
  const [base, setBase] = useState(() => formFrom(row));
  const [form, setForm] = useState(base);
  const [day, setDay] = useState(today);
  const [note, setNote] = useState(() => textFor(today()));
  const [savedNote, setSavedNote] = useState(note);
  const [by, setBy] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    try { setBy(JSON.parse(localStorage.getItem("currentUser") || "null")?.name || ""); } catch {}
  }, []);

  const set = (k: keyof Form, v: string) => { setForm((f) => ({ ...f, [k]: v })); setMessage(""); };
  const changed = (Object.keys(form) as (keyof Form)[]).filter((k) => form[k] !== base[k]);
  const noteChanged = note.trim() !== savedNote.trim();
  const dirty = changed.length > 0 || noteChanged;
  const close = () => { if (!dirty || window.confirm("Close without saving your changes?")) onClose(); };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function chooseDay(v: string) {
    if (noteChanged && !window.confirm("Discard the unsaved update text?")) return;
    setDay(v); setNote(textFor(v)); setSavedNote(textFor(v)); setMessage("");
  }

  const send = (extra: Record<string, unknown>) => {
    const p = row.project;
    return api("/api/pm-projects/status", "PATCH", {
      id: p.savedId,
      project: { code: p.code, name: p.name, customer: p.customer, location: p.location, stage: p.stage, description: p.description },
      ...extra,
    });
  };

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!dirty) return;
    if (noteChanged && !note.trim()) return setError("To remove an update, use the delete button in the history.");
    if (noteChanged && !day) return setError("Choose a date for the update.");
    setBusy(true); setError("");
    try {
      await send({
        changes: Object.fromEntries(changed.map((k) => [k, form[k]])),
        ...(noteChanged ? { update: { date: day, text: note, by } } : {}),
      });
      setBase(form); setSavedNote(note);
      await onSaved();
      setMessage("Saved.");
    } catch (err) { setError(errorText(err)); }
    setBusy(false);
  }

  async function removeUpdate(date: string) {
    if (!window.confirm(`Permanently delete the update for ${showDate(date)}?`)) return;
    setBusy(true); setError("");
    try {
      await send({ removeDate: date });
      if (date === day) { setNote(""); setSavedNote(""); }
      await onSaved();
    } catch (err) { setError(errorText(err)); }
    setBusy(false);
  }

  return (
    <div className="fixed inset-0 z-40 flex justify-end" role="dialog" aria-modal="true" aria-label={`Status of ${row.project.name}`}>
      <div className="absolute inset-0" style={{ background: "rgba(20,20,45,.4)" }} onClick={close} />
      <form onSubmit={save} className="relative w-full max-w-[560px] h-full flex flex-col" style={{ background: "#fff", color: "var(--ink)" }}>
        <header style={{ padding: "20px 24px", borderBottom: "1px solid var(--line)", display: "flex", gap: 12, justifyContent: "space-between" }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: "var(--primary)" }}>{row.project.code || "No project number"}</div>
            <h2 className="break-words" style={{ fontSize: 19 }}>{row.project.name}</h2>
            <div className="muted" style={{ fontSize: 13 }}>{[row.project.customer, row.project.location].filter(Boolean).join(" · ")}</div>
            <div className="muted" style={{ fontSize: 13 }}>Resource: {row.resource || "No one on tasks yet"}</div>
            <Link href={`/admin/projects/${row.project.slug}`} style={{ fontSize: 13, fontWeight: 600, color: "var(--primary)" }}>Open project and tasks →</Link>
          </div>
          <button type="button" className="btn ghost sm" style={{ alignSelf: "flex-start" }} onClick={close} aria-label="Close"><X size={16} /></button>
        </header>

        <div style={{ flex: 1, overflowY: "auto", padding: 24, display: "grid", gap: 24, alignContent: "start" }}>
          <section style={{ display: "grid", gap: 12 }}>
            <h3 style={{ fontWeight: 700 }}>Daily update</h3>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Date"><input type="date" className="inp" value={day} onChange={(e) => chooseDay(e.target.value)} /></Field>
              <Field label="Updated by"><input className="inp" value={by} onChange={(e) => setBy(e.target.value)} /></Field>
            </div>
            <Field label="What happened"><textarea className="inp" rows={3} value={note} onChange={(e) => { setNote(e.target.value); setMessage(""); }} /></Field>
          </section>

          <section style={{ display: "grid", gap: 12 }}>
            <h3 style={{ fontWeight: 700 }}>Current status</h3>
            <div className="grid grid-cols-2 gap-3">
              <Choice label="Status" value={form.status} options={REGISTER_STATUSES} onChange={(v) => set("status", v)} />
              <Choice label="Stage" value={form.stage} options={PROJECT_STAGES} onChange={(v) => set("stage", v)} />
              <Choice label="Priority" value={form.priority} options={REGISTER_PRIORITIES} onChange={(v) => set("priority", v)} />
              <Choice label="Responsible department" value={form.department} options={DEPARTMENTS} onChange={(v) => set("department", v)} />
              <DateField label="Start date" value={form.startDate} onChange={(v) => set("startDate", v)} />
              <DateField label="End date" value={form.endDate} onChange={(v) => set("endDate", v)} />
            </div>
            <Field label="Issues / pending points"><textarea className="inp" rows={3} value={form.issues} onChange={(e) => set("issues", e.target.value)} /></Field>
            <Field label="Action taken"><textarea className="inp" rows={3} value={form.actionTaken} onChange={(e) => set("actionTaken", e.target.value)} /></Field>
            <Field label="Remark"><textarea className="inp" rows={2} value={form.remark} onChange={(e) => set("remark", e.target.value)} /></Field>
          </section>

          <section>
            <h3 style={{ fontWeight: 700, marginBottom: 12 }}>Update history ({row.updates.length})</h3>
            {!row.updates.length && <div className="empty">No daily updates yet.</div>}
            <ol style={{ display: "grid", gap: 12 }}>
              {row.updates.map((u) => (
                <li key={u.date} style={{ borderLeft: "3px solid var(--primary)", paddingLeft: 12, display: "flex", gap: 8, justifyContent: "space-between" }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 700 }}>{showDate(u.date)}{u.by && <span className="muted" style={{ fontWeight: 400 }}> · {u.by}</span>}</div>
                    <div className="break-words" style={{ fontSize: 14, whiteSpace: "pre-wrap" }}>{u.text}</div>
                  </div>
                  <div style={{ display: "flex", gap: 6, alignSelf: "flex-start" }}>
                    <button type="button" className="btn ghost sm" onClick={() => chooseDay(u.date)}>Edit</button>
                    <button type="button" className="btn ghost sm" onClick={() => removeUpdate(u.date)} disabled={busy} aria-label={`Delete update ${showDate(u.date)}`}><Trash2 size={14} /></button>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <footer style={{ padding: "14px 24px", borderTop: "1px solid var(--line)" }}>
          <ErrorBox message={error} />
          {message && !dirty && <p role="status" style={{ color: "#14795f", fontSize: 13, marginBottom: 8 }}>{message}</p>}
          <button className="btn primary block" disabled={busy || !dirty}>{busy ? "Saving…" : "Save"}</button>
        </footer>
      </form>
    </div>
  );
}