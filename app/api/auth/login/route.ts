import { NextRequest, NextResponse } from "next/server";
import { emailAccess } from "@/lib/auth";
import { logActivity } from "@/lib/db";
import { checkPassword, createSessionToken, passwordHashFor, sessionCookie } from "@/lib/password-auth";

export const dynamic = "force-dynamic";

type Attempt = { count: number; first: number };
const attempts = new Map<string, Attempt>();
const WINDOW_MS = 10 * 60 * 1000;
const MAX_FAILS = 10;

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { email?: unknown; password?: unknown };
    const email = String(body.email ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");
    if (!email || !password) {
      return NextResponse.json({ error: "יש למלא מייל וסיסמה" }, { status: 400 });
    }

    const key = email;
    const now = Date.now();
    const prev = attempts.get(key);
    if (prev && now - prev.first < WINDOW_MS && prev.count >= MAX_FAILS) {
      return NextResponse.json({ error: "יותר מדי ניסיונות. נסה שוב בעוד כמה דקות" }, { status: 429 });
    }

    const fail = () => {
      const cur = prev && now - prev.first < WINDOW_MS ? prev : { count: 0, first: now };
      attempts.set(key, { count: cur.count + 1, first: cur.first });
      return NextResponse.json({ error: "מייל או סיסמה שגויים" }, { status: 401 });
    };

    const hash = await passwordHashFor(email);
    if (!hash) return fail();

    const allowed = await emailAccess(email);
    if (!allowed.ok) {
      return NextResponse.json({ error: "המשתמש אינו מורשה לניהול האתר" }, { status: 403 });
    }

    if (!checkPassword(password, hash)) return fail();

    attempts.delete(key);
    const token = createSessionToken(email);
    await logActivity(email, "login", "admin", email, "התחברות עם סיסמה");
    const res = NextResponse.json({ ok: true });
    res.cookies.set({ ...sessionCookie(), value: token });
    return res;
  } catch {
    return NextResponse.json({ error: "שגיאה בהתחברות" }, { status: 500 });
  }
}
