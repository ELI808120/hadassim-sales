import { NextRequest, NextResponse } from "next/server";
import { db, ensureSchema, logActivity } from "@/lib/db";
import { canManage, checkAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Adds an admin (or a booth operator) email. Only full admins may do this. */
export async function POST(req: NextRequest) {
  const access = await checkAdmin();
  if (!access.ok) return NextResponse.json({ error: access.reason }, { status: 403 });
  if (!canManage(access)) return NextResponse.json({ error: "אין הרשאה" }, { status: 403 });

  try {
    const body = (await req.json()) as { email?: unknown; role?: unknown };
    const email = String(body.email ?? "").trim().toLowerCase();
    const role = body.role === "operator" ? "operator" : "admin";
    if (!EMAIL_RE.test(email)) {
      return NextResponse.json({ error: "כתובת מייל לא תקינה" }, { status: 400 });
    }
    await ensureSchema();
    await db().execute({
      sql: `INSERT INTO hadassim_admins (email, role) VALUES (?, ?)
            ON CONFLICT(email) DO UPDATE SET role = excluded.role`,
      args: [email, role],
    });
    await logActivity(access.email, "create", "admin", email, `נוסף ${role === "operator" ? "מפעיל דוכן" : "מנהל"}: ${email}`);
    return NextResponse.json({ ok: true, email, role });
  } catch {
    return NextResponse.json({ error: "שגיאה בשמירה" }, { status: 500 });
  }
}
