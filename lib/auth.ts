import { auth, clerkClient } from "@clerk/nextjs/server";
import { db, ensureSchema } from "./db";

function list(name: string): string[] {
  return (process.env[name] ?? "")
    .split(",")
    .map((v) => v.trim().toLowerCase())
    .filter(Boolean);
}

export async function dbAdminEmails(): Promise<string[]> {
  await ensureSchema();
  const res = await db().execute("SELECT email FROM hadassim_admins ORDER BY email");
  return res.rows.map((r) => String(r.email).toLowerCase());
}

export type AdminCheck = { ok: true; userId: string; email: string } | { ok: false; reason: string };

/** Only emails / Clerk ids from ADMIN_EMAILS, ADMIN_CLERK_IDS or the admins table may use the admin. */
export async function checkAdmin(): Promise<AdminCheck> {
  const { userId } = await auth();
  if (!userId) return { ok: false, reason: "not-signed-in" };

  const envEmails = list("ADMIN_EMAILS");
  const ids = list("ADMIN_CLERK_IDS");
  const storedEmails = await dbAdminEmails();

  if (!envEmails.length && !ids.length && !storedEmails.length) {
    // No allowlist configured: any signed-in user is an admin (first-run setup).
    return { ok: true, userId, email: "" };
  }
  if (ids.includes(userId.toLowerCase())) return { ok: true, userId, email: "" };

  const client = await clerkClient();
  const user = await client.users.getUser(userId);
  const email = (
    user.primaryEmailAddress?.emailAddress ??
    user.emailAddresses[0]?.emailAddress ??
    ""
  ).toLowerCase();

  if (envEmails.includes(email) || storedEmails.includes(email)) return { ok: true, userId, email };
  return { ok: false, reason: `not-admin:${email}` };
}
