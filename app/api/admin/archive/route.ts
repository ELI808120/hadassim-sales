import { NextRequest, NextResponse } from "next/server";
import { db, ensureSchema, logActivity } from "@/lib/db";
import { canManage, checkAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Lists soft-deleted rows (the archive). */
export async function GET() {
  const access = await checkAdmin();
  if (!access.ok) return NextResponse.json({ error: access.reason }, { status: 403 });
  if (!canManage(access)) return NextResponse.json({ error: "אין הרשאה" }, { status: 403 });

  await ensureSchema();
  const orders = await db().execute(
    "SELECT id, name, phone, neighborhood, quantity, source, name_audio_url, taken, notes, deleted_at FROM direct_orders WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC LIMIT 100"
  );
  const agents = await db().execute(
    "SELECT id, name, phone, allocated, taken, paid, notes, deleted_at FROM hadassim_agents WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC LIMIT 100"
  );
  const deliveries = await db().execute(
    "SELECT id, quantity, delivered_at, notes, deleted_at FROM hadassim_deliveries WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC LIMIT 100"
  );
  const transactions = await db().execute(
    `SELECT t.id, t.agent_id, t.kind, t.amount, t.notes, t.created_at, t.deleted_at, a.name AS agent_name
     FROM hadassim_agent_transactions t
     LEFT JOIN hadassim_agents a ON a.id = t.agent_id
     WHERE t.deleted_at IS NOT NULL ORDER BY t.deleted_at DESC LIMIT 100`
  );

  return NextResponse.json({
    orders: orders.rows,
    agents: agents.rows,
    deliveries: deliveries.rows,
    transactions: transactions.rows,
  });
}

/** Restores one archived row back into the active lists. */
export async function POST(req: NextRequest) {
  const access = await checkAdmin();
  if (!access.ok) return NextResponse.json({ error: access.reason }, { status: 403 });
  if (!canManage(access)) return NextResponse.json({ error: "אין הרשאה" }, { status: 403 });

  try {
    const body = (await req.json()) as { table?: unknown; id?: unknown };
    const table = String(body.table ?? "");
    const id = Number(body.id);
    if (!Number.isInteger(id) || id < 1) return NextResponse.json({ error: "מזהה לא תקין" }, { status: 400 });

    await ensureSchema();
    if (table === "orders") {
      await db().execute({ sql: "UPDATE direct_orders SET deleted_at = NULL WHERE id = ?", args: [id] });
    } else if (table === "deliveries") {
      await db().execute({ sql: "UPDATE hadassim_deliveries SET deleted_at = NULL WHERE id = ?", args: [id] });
    } else if (table === "agents") {
      const res = await db().execute({ sql: "SELECT deleted_at FROM hadassim_agents WHERE id = ?", args: [id] });
      if (!res.rows.length) return NextResponse.json({ error: "לא נמצא" }, { status: 404 });
      const stamp = res.rows[0].deleted_at ? String(res.rows[0].deleted_at) : null;
      await db().batch(
        [
          { sql: "UPDATE hadassim_agents SET deleted_at = NULL WHERE id = ?", args: [id] },
          { sql: "UPDATE hadassim_agent_transactions SET deleted_at = NULL WHERE agent_id = ? AND deleted_at = ?", args: [id, stamp] },
        ],
        "write"
      );
    } else if (table === "transactions") {
      const res = await db().execute({
        sql: "SELECT id, agent_id, kind, amount FROM hadassim_agent_transactions WHERE id = ?",
        args: [id],
      });
      if (!res.rows.length) return NextResponse.json({ error: "לא נמצא" }, { status: 404 });
      const row = res.rows[0];
      const col = String(row.kind) === "pickup" ? "taken" : "paid";
      await db().batch(
        [
          { sql: "UPDATE hadassim_agent_transactions SET deleted_at = NULL WHERE id = ?", args: [id] },
          { sql: `UPDATE hadassim_agents SET ${col} = ${col} + ? WHERE id = ?`, args: [Number(row.amount) || 0, Number(row.agent_id)] },
        ],
        "write"
      );
    } else {
      return NextResponse.json({ error: "טבלה לא תקינה" }, { status: 400 });
    }
    await logActivity(access.email, "restore", table, id, "שוחזר מהארכיון");
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "שגיאה בשחזור" }, { status: 500 });
  }
}
