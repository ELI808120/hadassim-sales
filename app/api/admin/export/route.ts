import { NextRequest, NextResponse } from "next/server";
import { db, ensureSchema, neighborhoodLabel } from "@/lib/db";
import { checkAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";

function csvCell(v: unknown): string {
  const s = String(v ?? "");
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
function toCsv(rows: (string | number)[][]): string {
  return "\uFEFF" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
}
function dateStamp(): string {
  return new Date().toISOString().slice(0, 10);
}

/** CSV export for Excel of orders or agents. */
export async function GET(req: NextRequest) {
  const access = await checkAdmin();
  if (!access.ok) return NextResponse.json({ error: access.reason }, { status: 403 });
  if (access.role !== "admin") return NextResponse.json({ error: "אין הרשאה" }, { status: 403 });

  await ensureSchema();
  const type = req.nextUrl.searchParams.get("type") ?? "orders";
  let csv = "";
  let filename = "export.csv";

  if (type === "orders") {
    const res = await db().execute(
      `SELECT name, phone, neighborhood, quantity, source, taken, notes, created_at
       FROM hadassim_orders WHERE deleted_at IS NULL ORDER BY neighborhood, id`
    );
    const rows: (string | number)[][] = [["שם", "טלפון", "שכונה", "כמות", "מקור", "נאסף", "הערות", "תאריך"]];
    for (const r of res.rows) {
      rows.push([
        String(r.name),
        String(r.phone ?? ""),
        neighborhoodLabel(String(r.neighborhood)),
        Number(r.quantity) || 0,
        String(r.source) === "phone" ? "טלפון" : String(r.source) === "web" ? "אתר" : "ידני",
        r.taken ? "כן" : "לא",
        String(r.notes ?? ""),
        String(r.created_at ?? "").slice(0, 16),
      ]);
    }
    csv = toCsv(rows);
    filename = `orders-${dateStamp()}.csv`;
  } else if (type === "agents") {
    const settings = await db().execute("SELECT value FROM hadassim_settings WHERE key = 'price_per_unit'");
    const price = Number(settings.rows[0]?.value ?? 0) || 0;
    const res = await db().execute(
      "SELECT name, phone, allocated, taken, paid, notes FROM hadassim_agents WHERE deleted_at IS NULL ORDER BY name"
    );
    const rows: (string | number)[][] = [
      ["שם", "טלפון", "הוזמן", "נלקח", "נותר לקחת", "לתשלום", "שולם", "יתרה לתשלום", "הערות"],
    ];
    for (const r of res.rows) {
      const allocated = Number(r.allocated) || 0;
      const taken = Number(r.taken) || 0;
      const paid = Number(r.paid) || 0;
      rows.push([
        String(r.name),
        String(r.phone ?? ""),
        allocated,
        taken,
        allocated - taken,
        Math.round(allocated * price),
        Math.round(paid),
        Math.round(allocated * price - paid),
        String(r.notes ?? ""),
      ]);
    }
    csv = toCsv(rows);
    filename = `agents-${dateStamp()}.csv`;
  } else {
    return NextResponse.json({ error: "סוג ייצוא לא תקין" }, { status: 400 });
  }

  return new NextResponse(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${filename}"`,
    },
  });
}
