import { NextRequest, NextResponse } from "next/server";
import { db, ensureSchema } from "@/lib/db";
import { checkAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const access = await checkAdmin();
  if (!access.ok) return NextResponse.json({ error: access.reason }, { status: 403 });

  const body = (await req.json()) as { quantity?: unknown; delivered_at?: unknown };
  const quantity = Number(body.quantity);
  if (!Number.isFinite(quantity) || quantity < 1) {
    return NextResponse.json({ error: "כמות לא תקינה" }, { status: 400 });
  }
  const rawDate = String(body.delivered_at ?? "").trim();
  const delivered_at = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
    ? rawDate
    : new Date().toISOString().slice(0, 10);

  await ensureSchema();
  const res = await db().execute({
    sql: "INSERT INTO hadassim_deliveries (quantity, delivered_at) VALUES (?, ?)",
    args: [Math.round(quantity), delivered_at],
  });
  return NextResponse.json({ ok: true, id: Number(res.lastInsertRowid) });
}

export async function DELETE(req: NextRequest) {
  const access = await checkAdmin();
  if (!access.ok) return NextResponse.json({ error: access.reason }, { status: 403 });

  const id = Number(req.nextUrl.searchParams.get("id"));
  if (!Number.isFinite(id)) return NextResponse.json({ error: "bad id" }, { status: 400 });
  await ensureSchema();
  await db().execute({ sql: "DELETE FROM hadassim_deliveries WHERE id = ?", args: [id] });
  return NextResponse.json({ ok: true });
}
