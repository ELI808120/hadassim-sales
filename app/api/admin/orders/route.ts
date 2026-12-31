import { NextRequest, NextResponse } from "next/server";
import { db, ensureSchema, logActivity } from "@/lib/db";
import { isNeighborhood } from "@/lib/neighborhoods";
import { checkAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Manual order added by an admin or a booth operator. */
export async function POST(req: NextRequest) {
  const access = await checkAdmin();
  if (!access.ok) return NextResponse.json({ error: access.reason }, { status: 403 });

  try {
    const body = (await req.json()) as Record<string, unknown>;
    const name = String(body.name ?? "").trim();
    const phone = String(body.phone ?? "").trim();
    const neighborhood = String(body.neighborhood ?? "").trim();
    const quantity = Number(body.quantity);
    const notes = String(body.notes ?? "").trim();
    const audioRaw = String(body.name_audio_url ?? "").trim();
    const nameAudioUrl = audioRaw.startsWith("/") || /^https?:\/\//.test(audioRaw) ? audioRaw.slice(0, 500) : "";

    if (!name && !nameAudioUrl) return NextResponse.json({ error: "נא להזין שם" }, { status: 400 });
    if (!isNeighborhood(neighborhood)) return NextResponse.json({ error: "שכונה לא תקינה" }, { status: 400 });
    if (!Number.isFinite(quantity) || quantity < 1) return NextResponse.json({ error: "כמות לא תקינה" }, { status: 400 });

    const sourceRaw = String(body.source ?? "manual");
    const source = ["phone", "web", "manual"].includes(sourceRaw) ? sourceRaw : "manual";

    await ensureSchema();
    const res = await db().execute({
      sql: `INSERT INTO direct_orders (name, phone, neighborhood, quantity, source, name_audio_url, notes, taken)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [name, phone, neighborhood, Math.round(quantity), source, nameAudioUrl, notes, body.taken ? 1 : 0],
    });
    await logActivity(access.email, "create", "order", Number(res.lastInsertRowid), `הזמנה חדשה: ${name} (${quantity})`);
    return NextResponse.json({ ok: true, id: Number(res.lastInsertRowid) });
  } catch {
    return NextResponse.json({ error: "שגיאה בשמירה" }, { status: 500 });
  }
}
