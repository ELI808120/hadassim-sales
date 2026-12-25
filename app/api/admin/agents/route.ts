import { NextRequest, NextResponse } from "next/server";
import { db, ensureSchema } from "@/lib/db";
import { checkAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const access = await checkAdmin();
  if (!access.ok) return NextResponse.json({ error: access.reason }, { status: 403 });

  try {
    const body = (await req.json()) as {
      name?: unknown;
      phone?: unknown;
      allocated?: unknown;
      taken?: unknown;
      paid?: unknown;
      notes?: unknown;
    };
    const name = String(body.name ?? "").trim();
    if (!name) return NextResponse.json({ error: "נא להזין שם" }, { status: 400 });

    const num = (v: unknown, fallback = 0) => {
      const n = Number(v);
      return Number.isFinite(n) && n >= 0 ? n : fallback;
    };

    await ensureSchema();
    const res = await db().execute({
      sql: `INSERT INTO hadassim_agents (name, phone, allocated, taken, paid, notes) VALUES (?, ?, ?, ?, ?, ?)`,
      args: [
        name,
        String(body.phone ?? "").trim(),
        Math.round(num(body.allocated)),
        Math.round(num(body.taken)),
        num(body.paid),
        String(body.notes ?? "").trim(),
      ],
    });
    return NextResponse.json({ ok: true, id: Number(res.lastInsertRowid) });
  } catch {
    return NextResponse.json({ error: "שגיאה בשמירה" }, { status: 500 });
  }
}
