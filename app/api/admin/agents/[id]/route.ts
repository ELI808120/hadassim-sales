import { NextRequest, NextResponse } from "next/server";
import { db, ensureSchema, logActivity, parseId } from "@/lib/db";
import { canManage, checkAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const access = await checkAdmin();
  if (!access.ok) return NextResponse.json({ error: access.reason }, { status: 403 });
  if (!canManage(access)) return NextResponse.json({ error: "אין הרשאה" }, { status: 403 });

  try {
    const id = parseId((await ctx.params).id);
    if (!id) return NextResponse.json({ error: "מזהה לא תקין" }, { status: 400 });

    const body = (await req.json()) as Record<string, unknown>;
    const fields: string[] = [];
    const args: (string | number)[] = [];

    const numField = (key: "allocated" | "taken" | "paid") => {
      if (body[key] === undefined) return;
      const n = Number(body[key]);
      if (!Number.isFinite(n) || n < 0) return;
      fields.push(`${key} = ?`);
      args.push(key === "paid" ? n : Math.round(n));
    };
    numField("allocated");
    numField("taken");
    numField("paid");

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
    if (body.notes !== undefined) {
      fields.push("notes = ?");
      args.push(String(body.notes).trim());
    }
    if (!fields.length) return NextResponse.json({ error: "nothing to update" }, { status: 400 });

    await ensureSchema();
    args.push(id);
    await db().execute({ sql: `UPDATE hadassim_agents SET ${fields.join(", ")} WHERE id = ? AND deleted_at IS NULL`, args });
    await logActivity(access.email, "update", "agent", id, `עודכן סוכן`);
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
    const found = await db().execute({ sql: "SELECT name FROM hadassim_agents WHERE id = ? AND deleted_at IS NULL", args: [id] });
    if (!found.rows.length) return NextResponse.json({ error: "הסוכן לא נמצא" }, { status: 404 });
    const now = new Date().toISOString();
    // Soft delete: the agent and its transactions move to the archive and can be restored.
    await db().batch(
      [
        { sql: "UPDATE hadassim_agent_transactions SET deleted_at = ? WHERE agent_id = ? AND deleted_at IS NULL", args: [now, id] },
        { sql: "UPDATE hadassim_agents SET deleted_at = ? WHERE id = ?", args: [now, id] },
      ],
      "write"
    );
    await logActivity(access.email, "delete", "agent", id, `נמחק סוכן: ${String(found.rows[0].name)}`);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "שגיאה במחיקה" }, { status: 500 });
  }
}
