import { NextRequest, NextResponse } from "next/server";
import { createBackup } from "@/lib/backup";

export const dynamic = "force-dynamic";

/** Daily automatic backup. Vercel Cron calls this with the CRON_SECRET header. */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization") ?? "";
  const q = req.nextUrl.searchParams.get("secret") ?? "";
  if (secret && auth !== `Bearer ${secret}` && q !== secret) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    const id = await createBackup();
    return NextResponse.json({ ok: true, id });
  } catch {
    return NextResponse.json({ error: "backup failed" }, { status: 500 });
  }
}
