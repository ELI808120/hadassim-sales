import { auth, clerkClient } from "@clerk/nextjs/server";

function list(name: string): string[] {
  return (process.env[name] ?? "")
    .split(",")
    .map((v) => v.trim().toLowerCase())
    .filter(Boolean);
}

export type AdminCheck = { ok: true; userId: string; email: string } | { ok: false; reason: string };

/** Only emails / Clerk ids from ADMIN_EMAILS / ADMIN_CLERK_IDS may use the admin. */
export async function checkAdmin(): Promise<AdminCheck> {
  const { userId } = await auth();
  if (!userId) return { ok: false, reason: "not-signed-in" };

  const emails = list("ADMIN_EMAILS");
  const ids = list("ADMIN_CLERK_IDS");
  if (!emails.length && !ids.length) {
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

  if (emails.includes(email)) return { ok: true, userId, email };
  return { ok: false, reason: `not-admin:${email}` };
}
