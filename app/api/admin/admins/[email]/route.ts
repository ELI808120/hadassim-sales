import { NextRequest, NextResponse } from "next/server";
import { db, ensureSchema } from "@/lib/db";
import { checkAdmin, dbAdminEmails } from "@/lib/auth";

export const dynamic = "force-dynamic";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Adds an admin email to the admins table. Any current admin may do this. */
export async function POST(req: NextRequest) {
  const access = await checkAdmin();
  if (!access.ok) return NextResponse.json({ error: access.reason }, { status: 403 });

  try {
    const body = (await req.json()) as { email?: unknown };
    const email = String(body.email ?? "").trim().toLowerCase();
    if (!EMAIL_RE.test(email)) {
      return NextResponse.json({ error: "כתובת מייל לא תקינה" }, { status: 400 });
    }
    await ensureSchema();
    await db().execute({
      sql: "INSERT OR IGNORE INTO hadassim_admins (email) VALUES (?)",
      args: [email],
    });
    return NextResponse.json({ ok: true, email });
  } catch {
    return NextResponse.json({ error: "שגיאה בשמירה" }, { status: 500 });
  }
}

/** Removes an admin that was added in the app. Env-listed admins cannot be removed here. */
export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ email: string }> }) {
  const access = await checkAdmin();
  if (!access.ok) return NextResponse.json({ error: access.reason }, { status: 403 });

  try {
    const email = decodeURIComponent((await ctx.params).email).trim().toLowerCase();
    const envAdmins = (process.env.ADMIN_EMAILS ?? "")
      .split(",")
      .map((v) => v.trim().toLowerCase())
      .filter(Boolean);
    if (envAdmins.includes(email)) {
      return NextResponse.json({ error: "מנהל זה מוגדר בהגדרות המערכת ואי אפשר להסיר אותו מכאן" }, { status: 400 });
    }
    await ensureSchema();
    const stored = await dbAdminEmails();
    if (!stored.includes(email)) {
      return NextResponse.json({ error: "המנהל לא נמצא" }, { status: 404 });
    }
    if (stored.length <= 1 && envAdmins.length === 0) {
      return NextResponse.json({ error: "חייב להישאר לפחות מנהל אחד" }, { status: 400 });
    }
    await db().execute({ sql: "DELETE FROM hadassim_admins WHERE email = ?", args: [email] });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "שגיאה במחיקה" }, { status: 500 });
  }
}
