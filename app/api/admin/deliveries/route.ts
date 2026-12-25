import { NextRequest, NextResponse } from "next/server";
import { db, ensureSchema, logActivity, parseId } from "@/lib/db";
import { canManage, checkAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";

function cleanDate(raw: unknown): string {
  const s = String(raw ?? "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : new Date().toISOString().slice(0, 10);
}

export async function POST(req: NextRequest) {
  const access = await checkAdmin();
  if (!access.ok) return NextResponse.json({ error: access.reason }, { status: 403 });
  if (!canManage(access)) return NextResponse.json({ error: "אין הרשאה" }, { status: 403 });

  try {
    const body = (await req.json()) as { quantity?: unknown; delivered_at?: unknown; notes?: unknown };
    const quantity = Number(body.quantity);
    if (!Number.isFinite(quantity) || quantity < 1) {
      return NextResponse.json({ error: "כמות לא תקינה" }, { status: 400 });
    }
    await ensureSchema();
    const res = await db().execute({
      sql: "INSERT INTO hadassim_deliveries (quantity, delivered_at, notes) VALUES (?, ?, ?)",
      args: [Math.round(quantity), cleanDate(body.delivered_at), String(body.notes ?? "").trim()],
    });
    await logActivity(access.email, "create", "delivery", Number(res.lastInsertRowid), `משלוח חדש: ${Math.round(quantity)}`);
    return NextResponse.json({ ok: true, id: Number(res.lastInsertRowid) });
  } catch {
    return NextResponse.json({ error: "שגיאה בשמירה" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const access = await checkAdmin();
  if (!access.ok) return NextResponse.json({ error: access.reason }, { status: 403 });
  if (!canManage(access)) return NextResponse.json({ error: "אין הרשאה" }, { status: 403 });

  try {
    const id = parseId(req.nextUrl.searchParams.get("id") ?? "");
    if (!id) return NextResponse.json({ error: "מזהה לא תקין" }, { status: 400 });
    const body = (await req.json()) as { quantity?: unknown; delivered_at?: unknown; notes?: unknown };
    const fields: string[] = [];
    const args: (string | number)[] = [];

    if (body.quantity !== undefined) {
      const q = Number(body.quantity);
      if (!Number.isFinite(q) || q < 1) return NextResponse.json({ error: "כמות לא תקינה" }, { status: 400 });
      fields.push("quantity = ?");
      args.push(Math.round(q));
    }
    if (body.delivered_at !== undefined) {
      fields.push("delivered_at = ?");
      args.push(cleanDate(body.delivered_at));
    }
    if (body.notes !== undefined) {
      fields.push("notes = ?");
      args.push(String(body.notes).trim());
    }
    if (!fields.length) return NextResponse.json({ error: "nothing to update" }, { status: 400 });

    await ensureSchema();
    args.push(id);
    await db().execute({ sql: `UPDATE hadassim_deliveries SET ${fields.join(", ")} WHERE id = ?`, args });
    await logActivity(access.email, "update", "delivery", id, "עודכן משלוח");
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "שגיאה בשמירה" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const access = await checkAdmin();
  if (!access.ok) return NextResponse.json({ error: access.reason }, { status: 403 });
  if (!canManage(access)) return NextResponse.json({ error: "אין הרשאה" }, { status: 403 });

  try {
    const id = parseId(req.nextUrl.searchParams.get("id") ?? "");
    if (!id) return NextResponse.json({ error: "מזהה לא תקין" }, { status: 400 });
    await ensureSchema();
    await db().execute({ sql: "UPDATE hadassim_deliveries SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL", args: [new Date().toISOString(), id] });
    await logActivity(access.email, "delete", "delivery", id, "משלוח הועבר לארכיון");
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "שגיאה במחיקה" }, { status: 500 });
  }
}
