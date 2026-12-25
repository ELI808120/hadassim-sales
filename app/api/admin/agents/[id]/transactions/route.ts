import { NextRequest, NextResponse } from "next/server";
import { db, ensureSchema } from "@/lib/db";
import { checkAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Records a pickup or payment for an agent and updates the agent totals. */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const access = await checkAdmin();
  if (!access.ok) return NextResponse.json({ error: access.reason }, { status: 403 });

  try {
    const agentId = Number((await ctx.params).id);
    if (!Number.isInteger(agentId) || agentId < 1) {
      return NextResponse.json({ error: "מזהה לא תקין" }, { status: 400 });
    }
    const body = (await req.json()) as { kind?: unknown; amount?: unknown; notes?: unknown };
    const kind = String(body.kind ?? "");
    const amount = Number(body.amount);
    if (kind !== "pickup" && kind !== "payment") {
      return NextResponse.json({ error: "סוג תנועה לא תקין" }, { status: 400 });
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json({ error: "כמות או סכום חייבים להיות גדולים מ־0" }, { status: 400 });
    }

    await ensureSchema();
    const agent = await db().execute({ sql: "SELECT id FROM hadassim_agents WHERE id = ?", args: [agentId] });
    if (!agent.rows.length) return NextResponse.json({ error: "הסוכן לא נמצא" }, { status: 404 });

    const value = kind === "pickup" ? Math.round(amount) : amount;
    const tx = await db().execute({
      sql: "INSERT INTO hadassim_agent_transactions (agent_id, kind, amount, notes) VALUES (?, ?, ?, ?)",
      args: [agentId, kind, value, String(body.notes ?? "").trim()],
    });
    const col = kind === "pickup" ? "taken" : "paid";
    await db().execute({
      sql: `UPDATE hadassim_agents SET ${col} = ${col} + ? WHERE id = ?`,
      args: [value, agentId],
    });
    return NextResponse.json({ ok: true, id: Number(tx.lastInsertRowid) });
  } catch {
    return NextResponse.json({ error: "שגיאה בשמירה" }, { status: 500 });
  }
}
