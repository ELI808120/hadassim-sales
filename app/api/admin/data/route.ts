import { NextResponse } from "next/server";
import { db, ensureSchema, getSettings } from "@/lib/db";
import { checkAdmin, dbAdminEmails } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const access = await checkAdmin();
  if (!access.ok) return NextResponse.json({ error: access.reason }, { status: 403 });

  await ensureSchema();
  const settings = await getSettings();
  const agentsRes = await db().execute(
    "SELECT id, name, phone, allocated, taken, paid, notes FROM hadassim_agents ORDER BY id DESC"
  );
  const ordersRes = await db().execute(
    "SELECT id, name, phone, neighborhood, quantity, source, taken, notes, created_at FROM hadassim_orders ORDER BY id DESC"
  );
  const deliveriesRes = await db().execute(
    "SELECT id, quantity, delivered_at, notes, created_at FROM hadassim_deliveries ORDER BY delivered_at DESC, id DESC"
  );
  const txRes = await db().execute(
    "SELECT id, agent_id, kind, amount, notes, created_at FROM hadassim_agent_transactions ORDER BY id DESC"
  );
  const storedAdmins = await dbAdminEmails();
  const envAdmins = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((v) => v.trim().toLowerCase())
    .filter(Boolean);

  return NextResponse.json({
    settings,
    agents: agentsRes.rows,
    orders: ordersRes.rows,
    deliveries: deliveriesRes.rows,
    transactions: txRes.rows,
    admins: [
      ...new Set([...envAdmins, ...storedAdmins]),
    ].map((email) => ({ email, fixed: envAdmins.includes(email) })),
    me: access.email,
  });
}
