import { NextRequest, NextResponse } from "next/server";
import { db, ensureSchema, parseId } from "@/lib/db";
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
    await db().execute({ sql: `UPDATE hadassim_agents SET ${fields.join(", ")} WHERE id = ?`, args });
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
    // Deleting an agent also deletes its transactions (the confirm dialog warns about this).
    await db().batch(
      [
        { sql: "DELETE FROM hadassim_agent_transactions WHERE agent_id = ?", args: [id] },
        { sql: "DELETE FROM hadassim_agents WHERE id = ?", args: [id] },
      ],
      "write"
    );
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "שגיאה במחיקה" }, { status: 500 });
  }
}
