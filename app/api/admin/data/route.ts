import { NextResponse } from "next/server";
import { db, ensureSchema, getSettings } from "@/lib/db";
import { checkAdmin, dbAdminRows } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const access = await checkAdmin();
  if (!access.ok) return NextResponse.json({ error: access.reason }, { status: 403 });

  await ensureSchema();
  const settings = await getSettings();
  const agentsRes = await db().execute(
    "SELECT id, name, phone, allocated, taken, paid, notes FROM hadassim_agents WHERE deleted_at IS NULL ORDER BY id DESC"
  );
  const ordersRes = await db().execute(
    "SELECT id, name, phone, neighborhood, quantity, source, name_audio_url, taken, notes, created_at FROM direct_orders WHERE deleted_at IS NULL ORDER BY id DESC"
  );
  const deliveriesRes = await db().execute(
    "SELECT id, quantity, delivered_at, notes, created_at FROM hadassim_deliveries WHERE deleted_at IS NULL ORDER BY delivered_at DESC, id DESC"
  );
  const txRes = await db().execute(
    "SELECT id, agent_id, kind, amount, notes, created_at FROM hadassim_agent_transactions WHERE deleted_at IS NULL ORDER BY id DESC"
  );
  const activityRes = await db().execute(
    "SELECT id, at, actor, action, entity, entity_id, summary FROM hadassim_activity ORDER BY id DESC LIMIT 60"
  );
  const backupsRes = await db().execute(
    "SELECT id, created_at, length(data) AS size FROM hadassim_backups ORDER BY id DESC LIMIT 10"
  );
  const storedAdmins = await dbAdminRows();
  const envAdmins = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((v) => v.trim().toLowerCase())
    .filter(Boolean);
  const merged = [
    ...envAdmins.map((email) => ({ email, fixed: true, role: "admin" as const })),
    ...storedAdmins
      .filter((r) => !envAdmins.includes(r.email))
      .map((r) => ({ email: r.email, fixed: false, role: r.role })),
  ];

  return NextResponse.json({
    settings,
    agents: agentsRes.rows,
    orders: ordersRes.rows,
    deliveries: deliveriesRes.rows,
    transactions: txRes.rows,
    activity: activityRes.rows,
    backups: backupsRes.rows,
    admins: merged,
    me: access.email,
    role: access.role,
  });
}
