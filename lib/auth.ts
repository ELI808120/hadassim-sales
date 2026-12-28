import { auth, clerkClient } from "@clerk/nextjs/server";
import { db, ensureSchema } from "./db";
import { passwordSessionEmail } from "./password-auth";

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

/** Resolves role for an email using ADMIN_EMAILS and the stored admins table. */
export async function emailAccess(email: string): Promise<{ ok: true; email: string; role: Role } | { ok: false; reason: string }> {
  const normalized = email.trim().toLowerCase();
  const envEmails = list("ADMIN_EMAILS");
  const stored = await dbAdminRows();
  if (!envEmails.length && !stored.length) {
    return { ok: true, email: normalized, role: "admin" };
  }
  if (envEmails.includes(normalized)) return { ok: true, email: normalized, role: "admin" };
  const row = stored.find((r) => r.email === normalized);
  if (row) return { ok: true, email: normalized, role: row.role };
  return { ok: false, reason: `not-admin:${normalized}` };
}

/** Only emails / Clerk ids from ADMIN_EMAILS, ADMIN_CLERK_IDS or the admins table may use the admin. */
export async function checkAdmin(): Promise<AdminCheck> {
  // 1) Password login session (email + password in the app).
  const cookieEmail = await passwordSessionEmail();
  if (cookieEmail) {
    const access = await emailAccess(cookieEmail);
    if (access.ok) return { ok: true, userId: `password:${cookieEmail}`, email: cookieEmail, role: access.role };
    return { ok: false, reason: access.reason };
  }

  // 2) Clerk session (Google / GitHub).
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

  const access = await emailAccess(email);
  if (access.ok) return { ok: true, userId, email, role: access.role };
  return { ok: false, reason: access.reason };
}

/** True only for full admins (not booth operators). */
export function canManage(access: { ok: boolean; role?: Role }): boolean {
  return access.ok && access.role === "admin";
}
