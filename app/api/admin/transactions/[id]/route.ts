import { NextRequest, NextResponse } from "next/server";
import { db, ensureSchema, logActivity, parseId } from "@/lib/db";
import { canManage, checkAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Moves a transaction to the archive and removes its amount from the agent totals. */
export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const access = await checkAdmin();
  if (!access.ok) return NextResponse.json({ error: access.reason }, { status: 403 });
  if (!canManage(access)) return NextResponse.json({ error: "אין הרשאה" }, { status: 403 });

  try {
    const id = parseId((await ctx.params).id);
    if (!id) return NextResponse.json({ error: "מזהה לא תקין" }, { status: 400 });

    await ensureSchema();
    const res = await db().execute({
      sql: "SELECT id, agent_id, kind, amount FROM hadassim_agent_transactions WHERE id = ? AND deleted_at IS NULL",
      args: [id],
    });
    if (!res.rows.length) return NextResponse.json({ error: "התנועה לא נמצאה" }, { status: 404 });
    const row = res.rows[0];
    const agentId = Number(row.agent_id);
    const amount = Number(row.amount) || 0;
    const col = String(row.kind) === "pickup" ? "taken" : "paid";
    const maxExpr = col === "taken" ? "MAX(0, taken - ?)" : "MAX(0, paid - ?)";

    await db().batch(
      [
        {
          sql: `UPDATE hadassim_agents SET ${col} = ${maxExpr} WHERE id = ?`,
          args: [amount, agentId],
        },
        { sql: "UPDATE hadassim_agent_transactions SET deleted_at = ? WHERE id = ?", args: [new Date().toISOString(), id] },
      ],
      "write"
    );
    await logActivity(access.email, "delete", "transaction", id, "תנועה הועברה לארכיון");
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "שגיאה במחיקה" }, { status: 500 });
  }
}
