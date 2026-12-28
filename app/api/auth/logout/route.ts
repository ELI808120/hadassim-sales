import { NextResponse } from "next/server";
import { clearSessionCookie } from "@/lib/password-auth";

export const dynamic = "force-dynamic";

export async function POST() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(clearSessionCookie());
  return res;
}
