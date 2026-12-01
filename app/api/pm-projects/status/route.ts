// Updates register fields and dated updates only. Never touches tasks.
import { clean, type StatusFields } from "@/lib/pm";
import { PROJECTS, fail, getDb, guard, str, toObjectId } from "@/lib/pm-server";

export const dynamic = "force-dynamic";

const KEYS: (keyof StatusFields | "stage")[] =
  ["priority", "status", "startDate", "endDate", "issues", "actionTaken", "department", "remark", "stage"];
const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);

export async function PATCH(req: Request) {
  return guard(req, async () => {
    const body = await req.json();
    const projects = (await getDb()).collection(PROJECTS);

    const changes: Record<string, string> = {};
    for (const k of KEYS) if (typeof body.changes?.[k] === "string") changes[k] = body.changes[k].trim();

    const date = str(body.update?.date), text = str(body.update?.text), by = str(body.update?.by);
    if (body.update && (!isDay(date) || !text)) return fail("An update needs a date and some text.");
    const removeDate = str(body.removeDate);
    if (!Object.keys(changes).length && !body.update && !isDay(removeDate)) return fail("Nothing to save.");

    let oid = toObjectId(body.id);
    if (body.id && !(oid && (await projects.findOne({ _id: oid })))) return fail("Project not found.", 404);

    if (!oid) {
      // Project known only from older rows: create its library record once.
      const f = {
        code: str(body.project?.code), name: str(body.project?.name), customer: str(body.project?.customer),
        location: str(body.project?.location), stage: str(body.project?.stage), description: str(body.project?.description),
      };
      if (!f.name) return fail("Project name is required.");
      const found = (await projects.find({}).toArray()).find((p) =>
        f.code && str(p.code) ? clean(str(p.code)) === clean(f.code) : clean(str(p.name)) === clean(f.name));
      oid = found ? found._id : (await projects.insertOne({ ...f, createdAt: new Date() })).insertedId;
    }

    const _id = oid!;
    if (Object.keys(changes).length) await projects.updateOne({ _id }, { $set: { ...changes, updatedAt: new Date() } });

    // One entry per date, like one cell per date column in Excel.
    const drop = body.update ? date : removeDate;
    if (drop) await projects.updateOne({ _id }, { $pull: { updates: { date: drop } } as never });
    if (body.update) await projects.updateOne({ _id }, { $push: { updates: { date, text, by, savedAt: new Date() } } as never });

    return Response.json({ success: true, id: String(_id) });
  });
}