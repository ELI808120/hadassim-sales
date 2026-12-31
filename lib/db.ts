import { createClient, type Client } from "@libsql/client";
import { NEIGHBORHOODS, isNeighborhood } from "./neighborhoods";
export { NEIGHBORHOODS, neighborhoodLabel, isNeighborhood } from "./neighborhoods";

export const NEIGHBORHOOD_BY_DIGIT: Record<string, string> = {
  "1": "ramot_alef",
  "2": "ramot_gimel",
  "3": "sanhedria",
};

/** Accepts a neighborhood key, its Hebrew label, or the phone-menu digit (1/2/3). */
export function resolveNeighborhood(raw: unknown): string | null {
  const v = String(raw ?? "").trim();
  if (!v) return null;
  if (isNeighborhood(v)) return v;
  if (NEIGHBORHOOD_BY_DIGIT[v] && isNeighborhood(NEIGHBORHOOD_BY_DIGIT[v])) return NEIGHBORHOOD_BY_DIGIT[v];
  const norm = v.replace(/[\s'"׳״]/g, "");
  const byLabel = NEIGHBORHOODS.find(
    (n) => n.label.replace(/[\s'"׳״]/g, "") === norm || n.label.replace(/[\s'"׳״]/g, "").includes(norm)
  );
  if (byLabel) return byLabel.key;
  if (/^ramot\s*-?\s*a/i.test(v) || /^רמות\s*-?\s*א/.test(v)) return "ramot_alef";
  if (/^ramot\s*-?\s*g/i.test(v) || /^רמות\s*-?\s*ג/.test(v)) return "ramot_gimel";
  if (/sanhedr/i.test(v) || /סנהדר/.test(v)) return "sanhedria";
  return null;
}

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

async function hasColumn(table: string, column: string): Promise<boolean> {
  const res = await db().execute(`PRAGMA table_info(${table})`);
  return res.rows.some((r) => String(r.name) === column);
}

/** Creates / upgrades the app tables once per server instance. */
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
          `CREATE TABLE IF NOT EXISTS direct_orders (
             id INTEGER PRIMARY KEY AUTOINCREMENT,
             name TEXT NOT NULL DEFAULT '',
             phone TEXT NOT NULL DEFAULT '',
             neighborhood TEXT NOT NULL,
             quantity INTEGER NOT NULL,
             source TEXT NOT NULL DEFAULT 'phone',
             name_audio_url TEXT NOT NULL DEFAULT '',
             notes TEXT NOT NULL DEFAULT '',
             taken INTEGER NOT NULL DEFAULT 0,
             call_id TEXT,
             created_at TEXT NOT NULL DEFAULT (datetime('now')),
             deleted_at TEXT
           )`,
          `CREATE UNIQUE INDEX IF NOT EXISTS direct_orders_call_id
             ON direct_orders(call_id) WHERE call_id IS NOT NULL`,
          `CREATE TABLE IF NOT EXISTS hadassim_deliveries (
             id INTEGER PRIMARY KEY AUTOINCREMENT,
             quantity INTEGER NOT NULL,
             delivered_at TEXT NOT NULL,
             created_at TEXT NOT NULL DEFAULT (datetime('now'))
           )`,
          `CREATE TABLE IF NOT EXISTS hadassim_agent_transactions (
             id INTEGER PRIMARY KEY AUTOINCREMENT,
             agent_id INTEGER NOT NULL,
             kind TEXT NOT NULL,
             amount REAL NOT NULL DEFAULT 0,
             notes TEXT NOT NULL DEFAULT '',
             created_at TEXT NOT NULL DEFAULT (datetime('now'))
           )`,
          `CREATE INDEX IF NOT EXISTS hadassim_agent_tx_agent
             ON hadassim_agent_transactions(agent_id)`,
          `CREATE TABLE IF NOT EXISTS hadassim_admins (
             email TEXT PRIMARY KEY,
             created_at TEXT NOT NULL DEFAULT (datetime('now'))
           )`,
          `CREATE TABLE IF NOT EXISTS hadassim_admin_passwords (
             email TEXT PRIMARY KEY,
             hash TEXT NOT NULL,
             updated_at TEXT NOT NULL DEFAULT (datetime('now'))
           )`,
          `CREATE TABLE IF NOT EXISTS hadassim_activity (
             id INTEGER PRIMARY KEY AUTOINCREMENT,
             at TEXT NOT NULL DEFAULT (datetime('now')),
             actor TEXT NOT NULL DEFAULT '',
             action TEXT NOT NULL,
             entity TEXT NOT NULL,
             entity_id TEXT NOT NULL DEFAULT '',
             summary TEXT NOT NULL DEFAULT ''
           )`,
          `CREATE TABLE IF NOT EXISTS hadassim_backups (
             id INTEGER PRIMARY KEY AUTOINCREMENT,
             created_at TEXT NOT NULL DEFAULT (datetime('now')),
             data TEXT NOT NULL
           )`,
        ].map((sql) => ({ sql, args: [] })),
        "write"
      );

      // Upgrade older tables: add columns that did not exist yet.
      const alters: string[] = [];
      const add = async (table: string, column: string, def: string) => {
        if (!(await hasColumn(table, column))) alters.push(`ALTER TABLE ${table} ADD COLUMN ${column} ${def}`);
      };
      await add("hadassim_agents", "phone", "TEXT NOT NULL DEFAULT ''");
      await add("hadassim_agents", "notes", "TEXT NOT NULL DEFAULT ''");
      await add("hadassim_deliveries", "notes", "TEXT NOT NULL DEFAULT ''");
      await add("direct_orders", "notes", "TEXT NOT NULL DEFAULT ''");
      await add("direct_orders", "name_audio_url", "TEXT NOT NULL DEFAULT ''");
      await add("direct_orders", "deleted_at", "TEXT");
      await add("hadassim_agents", "deleted_at", "TEXT");
      await add("hadassim_deliveries", "deleted_at", "TEXT");
      await add("hadassim_agent_transactions", "deleted_at", "TEXT");
      await add("hadassim_admins", "role", "TEXT NOT NULL DEFAULT 'admin'");
      if (alters.length) {
        await c.batch(alters.map((sql) => ({ sql, args: [] })), "write");
      }
      await c.execute("UPDATE hadassim_agents SET notes = note WHERE notes = '' AND note <> ''");

      // One-time copy of legacy phone/web orders into direct_orders.
      try {
        const legacy = await c.execute(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'hadassim_orders'"
        );
        if (legacy.rows.length) {
          const legacyCols = await c.execute("PRAGMA table_info(hadassim_orders)");
          const has = (col: string) => legacyCols.rows.some((r) => String(r.name) === col);
          if (has("id") && has("neighborhood") && has("quantity")) {
            const notesExpr = has("notes") ? "notes" : "''";
            const deletedExpr = has("deleted_at") ? "deleted_at" : "NULL";
            const takenExpr = has("taken") ? "taken" : "0";
            const sourceExpr = has("source") ? "source" : "'phone'";
            const phoneExpr = has("phone") ? "phone" : "''";
            const nameExpr = has("name") ? "name" : "''";
            const createdExpr = has("created_at") ? "created_at" : "datetime('now')";
            const callExpr = has("call_id") ? "call_id" : "NULL";
            await c.execute(
              `INSERT OR IGNORE INTO direct_orders
                 (id, name, phone, neighborhood, quantity, source, name_audio_url, notes, taken, call_id, created_at, deleted_at)
               SELECT ${has("id") ? "id" : "NULL"}, ${nameExpr}, ${phoneExpr}, neighborhood, quantity, ${sourceExpr}, '', ${notesExpr}, ${takenExpr}, ${callExpr}, ${createdExpr}, ${deletedExpr}
               FROM hadassim_orders`
            );
          }
        }
      } catch {
        // Legacy table may be missing or shaped differently; ignore.
      }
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

  const del = await db().execute(
    "SELECT COALESCE(SUM(quantity), 0) AS total FROM hadassim_deliveries WHERE deleted_at IS NULL"
  );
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

export async function logActivity(
  actor: string,
  action: string,
  entity: string,
  entityId: string | number,
  summary: string
): Promise<void> {
  try {
    await ensureSchema();
    await db().execute({
      sql: "INSERT INTO hadassim_activity (actor, action, entity, entity_id, summary) VALUES (?, ?, ?, ?, ?)",
      args: [actor, action, entity, String(entityId), summary],
    });
  } catch {
    // Activity log must never break the main action.
  }
}

export function parseId(raw: string): number | null {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}
