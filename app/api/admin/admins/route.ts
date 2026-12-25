import { NextRequest, NextResponse } from "next/server";
import { db, ensureSchema } from "@/lib/db";
import { checkAdmin } from "@/lib/auth";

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
