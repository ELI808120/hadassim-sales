import { NextRequest, NextResponse } from "next/server";
import { db, ensureSchema, isNeighborhood, parseId } from "@/lib/db";
import { checkAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const access = await checkAdmin();
  if (!access.ok) return NextResponse.json({ error: access.reason }, { status: 403 });

  try {
    const id = parseId((await ctx.params).id);
    if (!id) return NextResponse.json({ error: "מזהה לא תקין" }, { status: 400 });

    const body = (await req.json()) as Record<string, unknown>;
    const fields: string[] = [];
    const args: (string | number)[] = [];

    if (body.taken !== undefined) {
      fields.push("taken = ?");
      args.push(body.taken ? 1 : 0);
    }
    if (body.name !== undefined) {
      const name = String(body.name).trim();
      if (!name) return NextResponse.json({ error: "נא להזין שם" }, { status: 400 });
      fields.push("name = ?");
      args.push(name);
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
    if (body.notes !== undefined) {
      fields.push("notes = ?");
      args.push(String(body.notes).trim());
    }
    if (!fields.length) return NextResponse.json({ error: "nothing to update" }, { status: 400 });

    await ensureSchema();
    args.push(id);
    await db().execute({ sql: `UPDATE hadassim_orders SET ${fields.join(", ")} WHERE id = ?`, args });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "שגיאה בשמירה" }, { status: 500 });
  }
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const access = await checkAdmin();
  if (!access.ok) return NextResponse.json({ error: access.reason }, { status: 403 });

  try {
    const id = parseId((await ctx.params).id);
    if (!id) return NextResponse.json({ error: "מזהה לא תקין" }, { status: 400 });
    await ensureSchema();
    await db().execute({ sql: "DELETE FROM hadassim_orders WHERE id = ?", args: [id] });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "שגיאה במחיקה" }, { status: 500 });
  }
}
