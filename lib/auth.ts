import { auth, clerkClient } from "@clerk/nextjs/server";
import { db, ensureSchema } from "./db";

export type Role = "admin" | "operator";

function list(name: string): string[] {
  return (process.env[name] ?? "")
    .split(",")
    .map((v) => v.trim().toLowerCase())
    .filter(Boolean);
}

export async function dbAdminRows(): Promise<{ email: string; role: Role }[]> {
  await ensureSchema();
  const res = await db().execute("SELECT email, role FROM hadassim_admins ORDER BY email");
  return res.rows.map((r) => ({
    email: String(r.email).toLowerCase(),
    role: String(r.role) === "operator" ? "operator" : "admin",
  }));
}

export async function dbAdminEmails(): Promise<string[]> {
  return (await dbAdminRows()).map((r) => r.email);
}

export type AdminCheck =
  | { ok: true; userId: string; email: string; role: Role }
  | { ok: false; reason: string };

/** Only emails / Clerk ids from ADMIN_EMAILS, ADMIN_CLERK_IDS or the admins table may use the admin. */
export async function checkAdmin(): Promise<AdminCheck> {
  const { userId } = await auth();
  if (!userId) return { ok: false, reason: "not-signed-in" };

  const envEmails = list("ADMIN_EMAILS");
  const ids = list("ADMIN_CLERK_IDS");
  const stored = await dbAdminRows();

  if (!envEmails.length && !ids.length && !stored.length) {
    // No allowlist configured: any signed-in user is an admin (first-run setup).
    return { ok: true, userId, email: "", role: "admin" };
  }
  if (ids.includes(userId.toLowerCase())) return { ok: true, userId, email: "", role: "admin" };

  const client = await clerkClient();
  const user = await client.users.getUser(userId);
  const email = (
    user.primaryEmailAddress?.emailAddress ??
    user.emailAddresses[0]?.emailAddress ??
    ""
  ).toLowerCase();

  if (envEmails.includes(email)) return { ok: true, userId, email, role: "admin" };
  const row = stored.find((r) => r.email === email);
  if (row) return { ok: true, userId, email, role: row.role };
  return { ok: false, reason: `not-admin:${email}` };
}

/** True only for full admins (not booth operators). */
export function canManage(access: { ok: boolean; role?: Role }): boolean {
  return access.ok && access.role === "admin";
}
