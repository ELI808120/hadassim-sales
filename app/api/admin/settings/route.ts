import { NextRequest, NextResponse } from "next/server";
import { logActivity, setSetting } from "@/lib/db";
import { canManage, checkAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function PUT(req: NextRequest) {
  const access = await checkAdmin();
  if (!access.ok) return NextResponse.json({ error: access.reason }, { status: 403 });
  if (!canManage(access)) return NextResponse.json({ error: "אין הרשאה" }, { status: 403 });

  const body = (await req.json()) as { grower_total?: unknown; price_per_unit?: unknown };
  if (body.grower_total !== undefined) {
    const v = Number(body.grower_total);
    if (!Number.isFinite(v) || v < 0) return NextResponse.json({ error: "bad grower_total" }, { status: 400 });
    await setSetting("grower_total", String(Math.round(v)));
  }
  if (body.price_per_unit !== undefined) {
    const v = Number(body.price_per_unit);
    if (!Number.isFinite(v) || v < 0) return NextResponse.json({ error: "bad price_per_unit" }, { status: 400 });
    await setSetting("price_per_unit", String(v));
    await logActivity(access.email, "update", "settings", "price", `מחיר ליחידה: ${v}`);
  }
  return NextResponse.json({ ok: true });
}
