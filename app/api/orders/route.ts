import { NextRequest, NextResponse } from "next/server";
import { db, ensureSchema } from "@/lib/db";
import { isNeighborhood } from "@/lib/neighborhoods";

export const dynamic = "force-dynamic";

/** Public order form (same orders table as the phone system). */
export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }

  const name = String(body.name ?? "").trim();
  const phone = String(body.phone ?? "").trim();
  const neighborhood = String(body.neighborhood ?? "").trim();
  const quantity = Number(body.quantity);
  const notes = String(body.notes ?? "").trim().slice(0, 200);

  if (!name || name.length > 60) return NextResponse.json({ error: "נא להזין שם" }, { status: 400 });
  if (!isNeighborhood(neighborhood)) return NextResponse.json({ error: "שכונה לא תקינה" }, { status: 400 });
  if (!Number.isFinite(quantity) || quantity < 1 || quantity > 500) {
    return NextResponse.json({ error: "כמות לא תקינה" }, { status: 400 });
  }

  await ensureSchema();
  await db().execute({
    sql: `INSERT INTO hadassim_orders (name, phone, neighborhood, quantity, source, notes) VALUES (?, ?, ?, ?, 'web', ?)`,
    args: [name, phone, neighborhood, Math.round(quantity), notes],
  });
  return NextResponse.json({ ok: true });
}
