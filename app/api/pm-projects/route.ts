import { belongsToProject, clean, isRealTask, type ProjectFields, type Task } from "@/lib/pm";
import { PROJECTS, TASKS, TRASH, fail, getDb, guard, str, toObjectId } from "@/lib/pm-server";

export const dynamic = "force-dynamic";

const readFields = (b: Record<string, unknown>): ProjectFields => ({
  code: str(b.code), name: str(b.name), customer: str(b.customer),
  location: str(b.location), stage: str(b.stage), description: str(b.description),
});

type Db = Awaited<ReturnType<typeof getDb>>;

async function linkedRows(db: Db, p: { code: string; name: string }) {
  const rows = await db.collection(TASKS).find({}).toArray();
  return rows.filter((r) => belongsToProject(r as unknown as Task, p));
}

async function isDuplicate(db: Db, f: ProjectFields, ownId?: string) {
  const all = await db.collection(PROJECTS).find({}).toArray();
  return all.some((p) => String(p._id) !== ownId &&
    (clean(p.name) === clean(f.name) || (!!f.code && clean(p.code) === clean(f.code))));
}

export async function GET(req: Request) {
  return guard(req, async () => {
    const db = await getDb();
    const projects = await db.collection(PROJECTS).find({}).toArray();
    return Response.json({ success: true, projects: projects.map((p) => ({ ...p, _id: String(p._id) })) });
  });
}

export async function POST(req: Request) {
  return guard(req, async () => {
    const f = readFields(await req.json());
    if (!f.name) return fail("Project name is required.");
    const db = await getDb();
    if (await isDuplicate(db, f)) return fail("A project with this name or code already exists.", 409);
    const r = await db.collection(PROJECTS).insertOne({ ...f, createdAt: new Date() });
    return Response.json({ success: true, id: String(r.insertedId) });
  });
}

// Edit. Also renames the project on its tasks, so every screen stays in step.
export async function PUT(req: Request) {
  return guard(req, async () => {
    const body = await req.json();
    const f = readFields(body);
    if (!f.name) return fail("Project name is required.");
    const db = await getDb();
    const oid = toObjectId(body.id);
    const existing = oid ? await db.collection(PROJECTS).findOne({ _id: oid }) : null;
    if (body.id && !existing) return fail("Project not found.", 404);
    if (await isDuplicate(db, f, existing ? String(existing._id) : undefined))
      return fail("A project with this name or code already exists.", 409);

    const before = existing
      ? { code: str(existing.code), name: str(existing.name) }
      : { code: str(body.previous?.code), name: str(body.previous?.name) };
    const rows = await linkedRows(db, before);

    let id = existing ? String(existing._id) : "";
    if (existing) await db.collection(PROJECTS).updateOne({ _id: existing._id }, { $set: f });
    else id = String((await db.collection(PROJECTS).insertOne({ ...f, createdAt: new Date() })).insertedId);

    if (rows.length) {
      await db.collection(TASKS).updateMany(
        { _id: { $in: rows.map((r) => r._id) } },
        { $set: { projectId: f.code, projectName: f.name } });
    }
    return Response.json({ success: true, id });
  });
}

// Delete. Refused while the project still has tasks.
export async function DELETE(req: Request) {
  return guard(req, async () => {
    const body = await req.json();
    const db = await getDb();
    const oid = toObjectId(body.id);
    const existing = oid ? await db.collection(PROJECTS).findOne({ _id: oid }) : null;
    if (body.id && !existing) return fail("Project not found.", 404);
    const target = existing
      ? { code: str(existing.code), name: str(existing.name) }
      : { code: str(body.code), name: str(body.name) };

    const rows = await linkedRows(db, target);
    if (rows.some((r) => isRealTask(r as unknown as Task)))
      return fail("This project still has tasks. Delete or move them first.", 409);

    if (rows.length) {
      await db.collection(TRASH).insertMany(rows.map(({ _id, ...r }) => ({ ...r, originalId: String(_id), deletedAt: new Date() })));
      await db.collection(TASKS).deleteMany({ _id: { $in: rows.map((r) => r._id) } });
    }
    if (existing) await db.collection(PROJECTS).deleteOne({ _id: existing._id });
    return Response.json({ success: true });
  });
}