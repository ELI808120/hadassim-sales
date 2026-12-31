import { NextRequest } from "next/server";
import { db, ensureSchema, setSetting } from "@/lib/db";
import { isNeighborhood } from "@/lib/neighborhoods";
import { sayAndHangup, tapRead } from "@/lib/ivr";

export const dynamic = "force-dynamic";

const TEXT = { "content-type": "text/plain; charset=utf-8" };

async function readParams(req: NextRequest): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  req.nextUrl.searchParams.forEach((v, k) => {
    out[k] = v;
  });
  if (req.method === "POST") {
    try {
      const ct = req.headers.get("content-type") ?? "";
      if (ct.includes("application/json")) {
        const body = (await req.json()) as Record<string, unknown>;
        for (const [k, v] of Object.entries(body)) out[k] = String(v ?? "");
      } else {
        const form = await req.formData();
        form.forEach((v, k) => {
          out[k] = String(v);
        });
      }
    } catch {
      // Body may be empty; query params are enough.
    }
  }
  return out;
}

async function handle(req: NextRequest): Promise<Response> {
  const p = await readParams(req);

  // Yemot sends these on every request; without them this is not a Yemot call.
  // ApiExtension can be empty on the root extension, so it is not required.
  for (const key of ["ApiCallId", "ApiPhone", "ApiDID"]) {
    if (!(key in p)) {
      return new Response(JSON.stringify({ message: "the request is not valid yemot request" }), {
        headers: { "content-type": "application/json" },
      });
    }
  }

  // Remember that the phone system is alive (shown as a status dot on the site).
  setSetting("last_ivr_at", new Date().toISOString()).catch(() => {});

  if (p.hangup === "yes") return new Response("go_to_folder=hangup", { headers: TEXT });

  const neighborhood = (p.val_1 ?? "").trim();
  const qtyRaw = (p.val_2 ?? "").trim();
  const name = (p.val_3 ?? "").trim();
  const audioRaw = (p.name_audio_url ?? p.ApiRecordUrl ?? p.recording_url ?? "").trim();
  const nameAudioUrl = audioRaw.startsWith("/") || /^https?:\/\//.test(audioRaw) ? audioRaw : "";

  if (!neighborhood) {
    return new Response(
      tapRead("ברוכים הבאים למכירת הדסים, הקש 1 לרמות א, 2 לרמות ג, 3 לסנהדריה", {
        valName: "val_1",
        minDigits: 1,
        maxDigits: 1,
        digitsAllowed: [1, 2, 3],
      }),
      { headers: TEXT }
    );
  }

  const neighborhoods: Record<string, string> = { "1": "ramot_alef", "2": "ramot_gimel", "3": "sanhedria" };
  if (!neighborhoods[neighborhood]) {
    return new Response(
      tapRead("בחירה לא תקינה, הקש 1 לרמות א, 2 לרמות ג, 3 לסנהדריה", {
        valName: "val_1",
        minDigits: 1,
        maxDigits: 1,
        digitsAllowed: [1, 2, 3],
      }),
      { headers: TEXT }
    );
  }

  const qty = Number(qtyRaw);
  if (!qtyRaw || !Number.isFinite(qty) || qty < 1 || qty > 500) {
    return new Response(
      tapRead("הקש את הכמות הרצויה ולאחר מכן סולמית", {
        valName: "val_2",
        minDigits: 1,
        maxDigits: 3,
      }),
      { headers: TEXT }
    );
  }

  const nb = neighborhoods[neighborhood];
  if (!isNeighborhood(nb)) {
    return new Response(sayAndHangup("שגיאה בבחירת השכונה"), { headers: TEXT });
  }

  // The caller name is optional on the phone: keep a typed name if sent,
  // or a recorded-name URL, and always save the caller phone.
  await ensureSchema();
  await db().execute({
    sql: `INSERT OR IGNORE INTO direct_orders (name, phone, neighborhood, quantity, source, name_audio_url, call_id)
          VALUES (?, ?, ?, ?, 'phone', ?, ?)`,
    args: [name || (nameAudioUrl ? "" : "מזמין טלפוני"), p.ApiPhone ?? "", nb, Math.round(qty), nameAudioUrl, p.ApiCallId],
  });

  return new Response(
    sayAndHangup("תודה, ההזמנה נרשמה, שתהיה שנה טובה"),
    { headers: TEXT }
  );
}

export async function GET(req: NextRequest) {
  return handle(req);
}

export async function POST(req: NextRequest) {
  return handle(req);
}
