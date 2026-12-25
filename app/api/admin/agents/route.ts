import { NextRequest, NextResponse } from "next/server";
import { db, ensureSchema } from "@/lib/db";
import { checkAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const access = await checkAdmin();
  if (!access.ok) return NextResponse.json({ error: access.reason }, { status: 403 });

  const body = (await req.json()) as {
    name?: unknown;
    allocated?: unknown;
    taken?: unknown;
    paid?: unknown;
    note?: unknown;
  };
  const name = String(body.name ?? "").trim();
  if (!name) return NextResponse.json({ error: "name is required" }, { status: 400 });

  const num = (v: unknown, fallback = 0) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? n : fallback;
  };

  await ensureSchema();
  const res = await db().execute({
    sql: `INSERT INTO hadassim_agents (name, allocated, taken, paid, note) VALUES (?, ?, ?, ?, ?)`,
    args: [name, Math.round(num(body.allocated)), Math.round(num(body.taken)), num(body.paid), String(body.note ?? "")],
  });
  return NextResponse.json({ ok: true, id: Number(res.lastInsertRowid) });
}
