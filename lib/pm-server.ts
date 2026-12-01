// Server only. Uses the official MongoDB driver.
import { MongoClient, ObjectId } from "mongodb";

// >>> CHECK 1: must match the collection your /api/progress route writes to.
// A Mongoose model called "Progress" uses "progresses".
export const TASKS = process.env.TASKS_COLLECTION || "progresses";
export const PROJECTS = "pm_projects";       // new collection
export const TRASH = "pm_deleted_records";   // copy of old records removed with a project

const g = globalThis as unknown as { pmMongo?: Promise<MongoClient> };

export async function getDb() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not set");
  if (!g.pmMongo) {
    g.pmMongo = new MongoClient(uri).connect().catch((e) => { g.pmMongo = undefined; throw e; });
  }
  return (await g.pmMongo).db(process.env.MONGODB_DB || undefined);
}

// >>> CHECK 2: replace with your real admin session check (the one your middleware uses).
// Until you do, these routes work in local dev and are BLOCKED in production.
export async function isAdmin(_req: Request): Promise<boolean> {
  return process.env.NODE_ENV !== "production";
}

export const fail = (message: string, status = 400) => Response.json({ success: false, message }, { status });
export const toObjectId = (v: unknown) =>
  typeof v === "string" && /^[a-f\d]{24}$/i.test(v) ? new ObjectId(v) : null;
export const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

export async function guard(req: Request, run: () => Promise<Response>) {
  if (!(await isAdmin(req))) return fail("Not authorised. Connect isAdmin() in src/lib/pm-server.ts.", 401);
  try { return await run(); }
  catch (e) { console.error(e); return fail("Server error. Check the server log.", 500); }
}