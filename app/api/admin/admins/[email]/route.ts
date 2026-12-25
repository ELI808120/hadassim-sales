import { NextRequest, NextResponse } from "next/server";
import { db, ensureSchema, logActivity } from "@/lib/db";
import { canManage, checkAdmin, dbAdminEmails } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Changes the role of an admin added in the app. */
export async function PATCH(req: NextRequest, ctx: { params: Promise<{ email: string }> }) {
  const access = await checkAdmin();
  if (!access.ok) return NextResponse.json({ error: access.reason }, { status: 403 });
  if (!canManage(access)) return NextResponse.json({ error: "אין הרשאה" }, { status: 403 });

  try {
    const email = decodeURIComponent((await ctx.params).email).trim().toLowerCase();
    const body = (await req.json()) as { role?: unknown };
    const role = body.role === "operator" ? "operator" : "admin";
    await ensureSchema();
    const stored = await dbAdminEmails();
    if (!stored.includes(email)) {
      return NextResponse.json({ error: "אפשר לשנות תפקיד רק למשתמש שנוסף באפליקציה" }, { status: 400 });
    }
    await db().execute({ sql: "UPDATE hadassim_admins SET role = ? WHERE email = ?", args: [role, email] });
    await logActivity(access.email, "update", "admin", email, `תפקיד עודכן ל${role === "operator" ? "מפעיל דוכן" : "מנהל"}`);
    return NextResponse.json({ ok: true, role });
  } catch {
    return NextResponse.json({ error: "שגיאה בשמירה" }, { status: 500 });
  }
}

/** Removes an admin that was added in the app. Env-listed admins cannot be removed here. */
export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ email: string }> }) {
  const access = await checkAdmin();
  if (!access.ok) return NextResponse.json({ error: access.reason }, { status: 403 });
  if (!canManage(access)) return NextResponse.json({ error: "אין הרשאה" }, { status: 403 });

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
    await logActivity(access.email, "delete", "admin", email, `הוסר משתמש: ${email}`);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "שגיאה במחיקה" }, { status: 500 });
  }
}
