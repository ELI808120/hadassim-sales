import { NextRequest, NextResponse } from "next/server";
import { db, ensureSchema } from "@/lib/db";
import { checkAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const access = await checkAdmin();
  if (!access.ok) return NextResponse.json({ error: access.reason }, { status: 403 });

  const { id } = await ctx.params;
  const body = (await req.json()) as Record<string, unknown>;
  const fields: string[] = [];
  const args: (string | number)[] = [];

  if (body.taken !== undefined) {
    fields.push("taken = ?");
    args.push(body.taken ? 1 : 0);
  }
  if (body.name !== undefined && String(body.name).trim()) {
    fields.push("name = ?");
    args.push(String(body.name).trim());
  }
  if (body.quantity !== undefined) {
    const q = Number(body.quantity);
    if (Number.isFinite(q) && q > 0) {
      fields.push("quantity = ?");
      args.push(Math.round(q));
    }
  }
  if (!fields.length) return NextResponse.json({ error: "nothing to update" }, { status: 400 });

  await ensureSchema();
  args.push(Number(id));
  await db().execute({ sql: `UPDATE hadassim_orders SET ${fields.join(", ")} WHERE id = ?`, args });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const access = await checkAdmin();
  if (!access.ok) return NextResponse.json({ error: access.reason }, { status: 403 });

  const { id } = await ctx.params;
  await ensureSchema();
  await db().execute({ sql: "DELETE FROM hadassim_orders WHERE id = ?", args: [Number(id)] });
  return NextResponse.json({ ok: true });
}
