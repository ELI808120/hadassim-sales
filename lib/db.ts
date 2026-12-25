import { createClient, type Client } from "@libsql/client";
export { NEIGHBORHOODS, neighborhoodLabel, isNeighborhood } from "./neighborhoods";

let client: Client | null = null;

export function db(): Client {
  if (!client) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    client = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });
  }
  return client;
}

let schemaReady: Promise<void> | null = null;

/** Creates the app tables once per server instance. */
export function ensureSchema(): Promise<void> {
  if (!schemaReady) {
    schemaReady = (async () => {
      const c = db();
      await c.batch(
        [
          `CREATE TABLE IF NOT EXISTS hadassim_settings (
             key TEXT PRIMARY KEY,
             value TEXT NOT NULL
           )`,
          `CREATE TABLE IF NOT EXISTS hadassim_agents (
             id INTEGER PRIMARY KEY AUTOINCREMENT,
             name TEXT NOT NULL,
             allocated INTEGER NOT NULL DEFAULT 0,
             taken INTEGER NOT NULL DEFAULT 0,
             paid REAL NOT NULL DEFAULT 0,
             note TEXT NOT NULL DEFAULT ''
           )`,
          `CREATE TABLE IF NOT EXISTS hadassim_orders (
             id INTEGER PRIMARY KEY AUTOINCREMENT,
             name TEXT NOT NULL,
             phone TEXT NOT NULL DEFAULT '',
             neighborhood TEXT NOT NULL,
             quantity INTEGER NOT NULL,
             source TEXT NOT NULL DEFAULT 'web',
             taken INTEGER NOT NULL DEFAULT 0,
             call_id TEXT,
             created_at TEXT NOT NULL DEFAULT (datetime('now'))
           )`,
          `CREATE UNIQUE INDEX IF NOT EXISTS hadassim_orders_call_id
             ON hadassim_orders(call_id) WHERE call_id IS NOT NULL`,
          `CREATE TABLE IF NOT EXISTS hadassim_deliveries (
             id INTEGER PRIMARY KEY AUTOINCREMENT,
             quantity INTEGER NOT NULL,
             delivered_at TEXT NOT NULL,
             created_at TEXT NOT NULL DEFAULT (datetime('now'))
           )`,
        ].map((sql) => ({ sql, args: [] })),
        "write"
      );
    })().catch((e) => {
      schemaReady = null;
      throw e;
    });
  }
  return schemaReady;
}

export async function getSettings(): Promise<{
  grower_total: number;
  price_per_unit: number;
  last_ivr_at: string | null;
}> {
  await ensureSchema();
  const res = await db().execute(
    "SELECT key, value FROM hadassim_settings WHERE key IN ('grower_total','price_per_unit','last_ivr_at')"
  );
  const map = new Map(res.rows.map((r) => [String(r.key), String(r.value)]));

  // The grower total comes from the delivery log; the old setting is a fallback.
  const del = await db().execute("SELECT COALESCE(SUM(quantity), 0) AS total FROM hadassim_deliveries");
  const fromDeliveries = Number(del.rows[0]?.total ?? 0) || 0;
  const fromSetting = Number(map.get("grower_total") ?? 0) || 0;

  return {
    grower_total: fromDeliveries > 0 ? fromDeliveries : fromSetting,
    price_per_unit: Number(map.get("price_per_unit") ?? 0) || 0,
    last_ivr_at: map.get("last_ivr_at") ?? null,
  };
}

export async function setSetting(key: string, value: string): Promise<void> {
  await ensureSchema();
  await db().execute({
    sql: `INSERT INTO hadassim_settings (key, value) VALUES (?, ?)
          ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    args: [key, value],
  });
}
