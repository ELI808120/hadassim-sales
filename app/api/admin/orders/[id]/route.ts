import { NextRequest, NextResponse } from "next/server";
import { db, ensureSchema, isNeighborhood, logActivity, parseId } from "@/lib/db";
import { canManage, checkAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const access = await checkAdmin();
  if (!access.ok) return NextResponse.json({ error: access.reason }, { status: 403 });

  try {
    const id = parseId((await ctx.params).id);
    if (!id) return NextResponse.json({ error: "מזהה לא תקין" }, { status: 400 });

    const body = (await req.json()) as Record<string, unknown>;
    // A booth operator may only mark an order as taken / not taken.
    const onlyTaken = Object.keys(body).every((k) => k === "taken");
    if (!canManage(access) && !(onlyTaken && body.taken !== undefined)) {
      return NextResponse.json({ error: "אין הרשאה" }, { status: 403 });
    }

    const fields: string[] = [];
    const args: (string | number)[] = [];

    if (body.taken !== undefined) {
      fields.push("taken = ?");
      args.push(body.taken ? 1 : 0);
    }
    if (body.name !== undefined) {
      fields.push("name = ?");
      args.push(String(body.name).trim().slice(0, 80));
    }
    if (body.phone !== undefined) {
      fields.push("phone = ?");
      args.push(String(body.phone).trim());
    }
    if (body.neighborhood !== undefined) {
      const nb = String(body.neighborhood);
      if (!isNeighborhood(nb)) return NextResponse.json({ error: "שכונה לא תקינה" }, { status: 400 });
      fields.push("neighborhood = ?");
      args.push(nb);
    }
    if (body.quantity !== undefined) {
      const q = Number(body.quantity);
      if (!Number.isFinite(q) || q < 1) return NextResponse.json({ error: "כמות לא תקינה" }, { status: 400 });
      fields.push("quantity = ?");
      args.push(Math.round(q));
    }
    if (body.name_audio_url !== undefined) {
      fields.push("name_audio_url = ?");
      args.push(String(body.name_audio_url).trim().slice(0, 500));
    }
    if (body.notes !== undefined) {
      fields.push("notes = ?");
      args.push(String(body.notes).trim());
    }
    if (!fields.length) return NextResponse.json({ error: "nothing to update" }, { status: 400 });

    await ensureSchema();
    args.push(id);
    await db().execute({ sql: `UPDATE direct_orders SET ${fields.join(", ")} WHERE id = ?`, args });
    if (body.taken !== undefined && onlyTaken) await logActivity(access.email, "update", "order", id, body.taken ? "סומן כנאסף" : "בוטל סימון נאסף");
    else await logActivity(access.email, "update", "order", id, "ההזמנה עודכנה");
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "שגיאה בשמירה" }, { status: 500 });
  }
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const access = await checkAdmin();
  if (!access.ok) return NextResponse.json({ error: access.reason }, { status: 403 });
  if (!canManage(access)) return NextResponse.json({ error: "אין הרשאה" }, { status: 403 });

  try {
    const id = parseId((await ctx.params).id);
    if (!id) return NextResponse.json({ error: "מזהה לא תקין" }, { status: 400 });
    await ensureSchema();
    await db().execute({ sql: "UPDATE direct_orders SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL", args: [new Date().toISOString(), id] });
    await logActivity(access.email, "delete", "order", id, "הזמנה הועברה לארכיון");
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "שגיאה במחיקה" }, { status: 500 });
  }
}
