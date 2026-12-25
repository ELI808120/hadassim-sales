import { NextRequest, NextResponse } from "next/server";
import { db, ensureSchema } from "@/lib/db";
import { isNeighborhood } from "@/lib/neighborhoods";
import { checkAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Manual order added by the admin. */
export async function POST(req: NextRequest) {
  const access = await checkAdmin();
  if (!access.ok) return NextResponse.json({ error: access.reason }, { status: 403 });

  const body = (await req.json()) as Record<string, unknown>;
  const name = String(body.name ?? "").trim();
  const phone = String(body.phone ?? "").trim();
  const neighborhood = String(body.neighborhood ?? "").trim();
  const quantity = Number(body.quantity);

  if (!name) return NextResponse.json({ error: "נא להזין שם" }, { status: 400 });
  if (!isNeighborhood(neighborhood)) return NextResponse.json({ error: "שכונה לא תקינה" }, { status: 400 });
  if (!Number.isFinite(quantity) || quantity < 1) return NextResponse.json({ error: "כמות לא תקינה" }, { status: 400 });

  await ensureSchema();
  await db().execute({
    sql: `INSERT INTO hadassim_orders (name, phone, neighborhood, quantity, source) VALUES (?, ?, ?, ?, 'manual')`,
    args: [name, phone, neighborhood, Math.round(quantity)],
  });
  return NextResponse.json({ ok: true });
}
