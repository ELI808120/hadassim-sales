import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { db, ensureSchema } from "./db";

const COOKIE = "hadassim_session";
const SESSION_DAYS = 30;

function secret(): string {
  const s =
    process.env.HADASSIM_AUTH_SECRET ||
    process.env.CLERK_SECRET_KEY ||
    process.env.CRON_SECRET;
  if (!s) throw new Error("No auth secret configured");
  return s;
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${hash}`;
}

export function checkPassword(password: string, stored: string): boolean {
  const parts = stored.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const salt = parts[1];
  const expected = Buffer.from(parts[2], "hex");
  const actual = scryptSync(password, salt, 64);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export async function passwordHashFor(email: string): Promise<string | null> {
  await ensureSchema();
  const res = await db().execute({
    sql: "SELECT hash FROM hadassim_admin_passwords WHERE email = ?",
    args: [email.trim().toLowerCase()],
  });
  return res.rows.length ? String(res.rows[0].hash) : null;
}

export async function setAdminPassword(email: string, password: string): Promise<void> {
  await ensureSchema();
  await db().execute({
    sql: `INSERT INTO hadassim_admin_passwords (email, hash, updated_at)
          VALUES (?, ?, datetime('now'))
          ON CONFLICT(email) DO UPDATE SET hash = excluded.hash, updated_at = datetime('now')`,
    args: [email.trim().toLowerCase(), hashPassword(password)],
  });
}

export async function removeAdminPassword(email: string): Promise<void> {
  await ensureSchema();
  await db().execute({
    sql: "DELETE FROM hadassim_admin_passwords WHERE email = ?",
    args: [email.trim().toLowerCase()],
  });
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("hex");
}

export function createSessionToken(email: string): string {
  const exp = Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000;
  const payload = Buffer.from(JSON.stringify({ email: email.toLowerCase(), exp })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function verifySessionToken(token: string | undefined | null): string | null {
  if (!token) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = sign(payload);
  if (expected.length !== sig.length) return null;
  if (!timingSafeEqual(Buffer.from(expected), Buffer.from(sig))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString()) as { email?: unknown; exp?: unknown };
    if (typeof data.email !== "string" || typeof data.exp !== "number") return null;
    if (data.exp < Date.now()) return null;
    return data.email.toLowerCase();
  } catch {
    return null;
  }
}

/** Email from the password-login cookie, if valid. */
export async function passwordSessionEmail(): Promise<string | null> {
  const store = await cookies();
  return verifySessionToken(store.get(COOKIE)?.value);
}

export function sessionCookie() {
  return {
    name: COOKIE,
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  };
}

export function clearSessionCookie() {
  return {
    name: COOKIE,
    value: "",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: 0,
  };
}
