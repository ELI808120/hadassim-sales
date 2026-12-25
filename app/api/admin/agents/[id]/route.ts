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
    if (name) {
      fields.push("name = ?");
      args.push(name);
    }
  }
  if (body.note !== undefined) {
    fields.push("note = ?");
    args.push(String(body.note));
  }
  if (!fields.length) return NextResponse.json({ error: "nothing to update" }, { status: 400 });

  await ensureSchema();
  args.push(Number(id));
  await db().execute({ sql: `UPDATE hadassim_agents SET ${fields.join(", ")} WHERE id = ?`, args });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const access = await checkAdmin();
  if (!access.ok) return NextResponse.json({ error: access.reason }, { status: 403 });

  const { id } = await ctx.params;
  await ensureSchema();
  await db().execute({ sql: "DELETE FROM hadassim_agents WHERE id = ?", args: [Number(id)] });
  return NextResponse.json({ ok: true });
}
