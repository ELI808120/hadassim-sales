import { NextRequest, NextResponse } from "next/server";
import { db, ensureSchema, resolveNeighborhood } from "@/lib/db";

export const dynamic = "force-dynamic";

type Payload = Record<string, unknown>;

function pick(p: Payload, keys: string[]): string {
  for (const k of keys) {
    const v = p[k];
    if (v !== undefined && v !== null && String(v).trim() !== "") return String(v).trim();
  }
  return "";
}

function cleanPhone(raw: string): string {
  return raw.replace(/[^\d+]/g, "").slice(0, 20);
}

function cleanAudioUrl(raw: string): string | null {
  if (!raw) return "";
  if (raw.startsWith("/")) return raw.slice(0, 500);
  try {
    const u = new URL(raw);
    if (u.protocol === "http:" || u.protocol === "https:") return u.toString();
  } catch {
    // fall through
  }
  return null;
}

async function readPayload(req: NextRequest): Promise<Payload> {
  const out: Payload = {};
  req.nextUrl.searchParams.forEach((v, k) => {
    out[k] = v;
  });
  try {
    const ct = req.headers.get("content-type") ?? "";
    if (ct.includes("application/json")) {
      const body = (await req.json()) as Payload;
      for (const [k, v] of Object.entries(body ?? {})) out[k] = v;
    } else if (ct.includes("form")) {
      const form = await req.formData();
      form.forEach((v, k) => {
        out[k] = typeof v === "string" ? v : "";
      });
    }
  } catch {
    // Empty body is allowed; query params may be enough.
  }
  return out;
}

/**
 * Phone-order webhook.
 * Accepts a JSON or form payload with:
 *   phone (or caller_phone / ApiPhone / from), neighborhood (key, label or 1/2/3),
 *   quantity, and either name or name_audio_url (recorded caller name).
 * Stores the order in direct_orders and returns the saved id.
 */
export async function POST(req: NextRequest) {
  const p = await readPayload(req);

  const phone = cleanPhone(pick(p, ["phone", "caller_phone", "callerPhone", "ApiPhone", "from", "caller"]));
  if (!phone) {
    return NextResponse.json({ error: "חסר מספר טלפון" }, { status: 400 });
  }

  const neighborhood = resolveNeighborhood(pick(p, ["neighborhood", "neighborhood_key", "area", "neighborhoodKey"]));
  if (!neighborhood) {
    return NextResponse.json({ error: "שכונה לא תקינה" }, { status: 400 });
  }

  const qtyRaw = pick(p, ["quantity", "qty", "amount"]);
  const qty = Number(qtyRaw);
  if (!qtyRaw || !Number.isFinite(qty) || qty < 1 || qty > 500) {
    return NextResponse.json({ error: "כמות לא תקינה" }, { status: 400 });
  }

  const audioUrl = cleanAudioUrl(pick(p, ["name_audio_url", "nameAudioUrl", "audio_url", "recording_url", "recording"]));
  if (audioUrl === null) {
    return NextResponse.json({ error: "כתובת הקלטת שם לא תקינה" }, { status: 400 });
  }

  let name = pick(p, ["name", "caller_name", "full_name"]);
  if (!name && !audioUrl) name = "מזמין טלפוני";
  if (name.length > 80) name = name.slice(0, 80);

  const notes = pick(p, ["notes", "note"]).slice(0, 300);
  const callId = pick(p, ["call_id", "ApiCallId", "callId"]) || null;

  await ensureSchema();
  const res = await db().execute({
    sql: `INSERT OR IGNORE INTO direct_orders
            (name, phone, neighborhood, quantity, source, name_audio_url, notes, call_id)
          VALUES (?, ?, ?, ?, 'phone', ?, ?, ?)`,
    args: [name, phone, neighborhood, Math.round(qty), audioUrl, notes, callId],
  });

  if (res.rowsAffected === 0 && callId) {
    const existing = await db().execute({
      sql: "SELECT id, phone, name_audio_url FROM direct_orders WHERE call_id = ?",
      args: [callId],
    });
    if (existing.rows.length) {
      const row = existing.rows[0];
      return NextResponse.json({ ok: true, duplicate: true, id: Number(row.id) });
    }
  }

  return NextResponse.json({
    ok: true,
    id: Number(res.lastInsertRowid),
    phone,
    name_audio_url: audioUrl,
  });
}
