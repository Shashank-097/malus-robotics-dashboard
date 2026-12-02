// Server only. Uses the official MongoDB driver.
import { MongoClient, ObjectId } from "mongodb";
import { createHmac, timingSafeEqual } from "crypto";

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

// Verifies the signed admin_session cookie set by /api/admin/login.
export async function isAdmin(req: Request): Promise<boolean> {
  const secret = process.env.SESSION_SECRET;
  const adminId = process.env.ADMIN_EMPLOYEE_ID;
  if (!secret || !adminId) return false;

  const raw = (req.headers.get("cookie") ?? "")
    .split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith("admin_session="))
    ?.slice("admin_session=".length);
  if (!raw) return false;

  let token: string;
  try {
    token = decodeURIComponent(raw);
  } catch {
    return false;
  }

  // Format: adminId.expires.signature
  const cut = token.lastIndexOf(".");
  if (cut < 0) return false;
  const payload = token.slice(0, cut);
  const signature = Buffer.from(token.slice(cut + 1));
  const expected = Buffer.from(
    createHmac("sha256", secret).update(payload).digest("hex")
  );
  if (signature.length !== expected.length || !timingSafeEqual(signature, expected)) {
    return false;
  }

  const split = payload.lastIndexOf(".");
  const id = payload.slice(0, split);
  const expires = Number(payload.slice(split + 1));
  return id === adminId && Number.isFinite(expires) && Date.now() < expires;
}

export const fail = (message: string, status = 400) => Response.json({ success: false, message }, { status });
export const toObjectId = (v: unknown) =>
  typeof v === "string" && /^[a-f\d]{24}$/i.test(v) ? new ObjectId(v) : null;
export const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

export async function guard(req: Request, run: () => Promise<Response>) {
  if (!(await isAdmin(req))) return fail("Not authorised. Please log in again.", 401);
  try { return await run(); }
  catch (e) { console.error(e); return fail("Server error. Check the server log.", 500); }
}