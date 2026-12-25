import { NextResponse } from "next/server";
import { db, ensureSchema, getSettings } from "@/lib/db";
import { checkAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const access = await checkAdmin();
  if (!access.ok) return NextResponse.json({ error: access.reason }, { status: 403 });

  await ensureSchema();
  const settings = await getSettings();
  const agentsRes = await db().execute(
    "SELECT id, name, allocated, taken, paid, note FROM hadassim_agents ORDER BY id DESC"
  );
  const ordersRes = await db().execute(
    "SELECT id, name, phone, neighborhood, quantity, source, taken, created_at FROM hadassim_orders ORDER BY id DESC"
  );
  const deliveriesRes = await db().execute(
    "SELECT id, quantity, delivered_at, created_at FROM hadassim_deliveries ORDER BY delivered_at DESC, id DESC"
  );

  return NextResponse.json({
    settings,
    agents: agentsRes.rows,
    orders: ordersRes.rows,
    deliveries: deliveriesRes.rows,
  });
}
