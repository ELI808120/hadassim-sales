import { NextRequest, NextResponse } from "next/server";
import { canManage, checkAdmin } from "@/lib/auth";
import { logActivity } from "@/lib/db";
import { removeAdminPassword, setAdminPassword } from "@/lib/password-auth";

export const dynamic = "force-dynamic";

/** Sets a password for an admin email so they can sign in without Google. */
export async function POST(req: NextRequest, ctx: { params: Promise<{ email: string }> }) {
  const access = await checkAdmin();
  if (!access.ok) return NextResponse.json({ error: access.reason }, { status: 403 });
  if (!canManage(access)) return NextResponse.json({ error: "אין הרשאה" }, { status: 403 });

  try {
    const email = decodeURIComponent((await ctx.params).email).trim().toLowerCase();
    const body = (await req.json()) as { password?: unknown };
    const password = String(body.password ?? "");
    if (password.length < 6) {
      return NextResponse.json({ error: "הסיסמה חייבת להכיל לפחות 6 תווים" }, { status: 400 });
    }
    await setAdminPassword(email, password);
    await logActivity(access.email || access.userId, "update", "admin", email, `הוגדרה סיסמה עבור ${email}`);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "שגיאה בשמירת הסיסמה" }, { status: 500 });
  }
}

/** Removes the password of an admin email (they will need Google again). */
export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ email: string }> }) {
  const access = await checkAdmin();
  if (!access.ok) return NextResponse.json({ error: access.reason }, { status: 403 });
  if (!canManage(access)) return NextResponse.json({ error: "אין הרשאה" }, { status: 403 });

  try {
    const email = decodeURIComponent((await ctx.params).email).trim().toLowerCase();
    await removeAdminPassword(email);
    await logActivity(access.email || access.userId, "delete", "admin", email, `הוסרה סיסמה עבור ${email}`);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "שגיאה במחיקת הסיסמה" }, { status: 500 });
  }
}
