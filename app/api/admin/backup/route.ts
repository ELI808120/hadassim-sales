import { NextRequest, NextResponse } from "next/server";
import { db, ensureSchema } from "@/lib/db";
import { createBackup } from "@/lib/backup";
import { canManage, checkAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** ?id=... downloads one backup as a JSON file. Without id, returns the backup list. */
export async function GET(req: NextRequest) {
  const access = await checkAdmin();
  if (!access.ok) return NextResponse.json({ error: access.reason }, { status: 403 });
  if (!canManage(access)) return NextResponse.json({ error: "אין הרשאה" }, { status: 403 });

  await ensureSchema();
  const idRaw = req.nextUrl.searchParams.get("id");
  if (!idRaw) {
    const res = await db().execute("SELECT id, created_at, length(data) AS size FROM hadassim_backups ORDER BY id DESC LIMIT 30");
    return NextResponse.json({ backups: res.rows });
  }
  const id = Number(idRaw);
  if (!Number.isInteger(id) || id < 1) return NextResponse.json({ error: "מזהה לא תקין" }, { status: 400 });
  const res = await db().execute({ sql: "SELECT data FROM hadassim_backups WHERE id = ?", args: [id] });
  if (!res.rows.length) return NextResponse.json({ error: "הגיבוי לא נמצא" }, { status: 404 });
  const stamp = new Date().toISOString().slice(0, 10);
  return new NextResponse(String(res.rows[0].data), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="hadassim-backup-${stamp}.json"`,
    },
  });
}

export async function POST() {
  const access = await checkAdmin();
  if (!access.ok) return NextResponse.json({ error: access.reason }, { status: 403 });
  if (!canManage(access)) return NextResponse.json({ error: "אין הרשאה" }, { status: 403 });

  try {
    const id = await createBackup();
    return NextResponse.json({ ok: true, id });
  } catch {
    return NextResponse.json({ error: "שגיאה ביצירת גיבוי" }, { status: 500 });
  }
}
