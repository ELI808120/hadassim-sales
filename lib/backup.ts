import { db, ensureSchema } from "./db";

/** Full JSON snapshot of all app tables. */
export async function snapshot(): Promise<string> {
  await ensureSchema();
  const tables = [
    "hadassim_settings",
    "hadassim_agents",
    "hadassim_orders",
    "hadassim_deliveries",
    "hadassim_agent_transactions",
    "hadassim_admins",
  ];
  const out: Record<string, unknown[]> = {};
  for (const t of tables) {
    const res = await db().execute(`SELECT * FROM ${t}`);
    out[t] = res.rows.map((r) => ({ ...r }));
  }
  return JSON.stringify({ created_at: new Date().toISOString(), tables: out });
}

/** Saves a snapshot and keeps only the last 30 backups. */
export async function createBackup(): Promise<number> {
  const data = await snapshot();
  const res = await db().execute({ sql: "INSERT INTO hadassim_backups (data) VALUES (?)", args: [data] });
  await db().execute(
    "DELETE FROM hadassim_backups WHERE id NOT IN (SELECT id FROM hadassim_backups ORDER BY id DESC LIMIT 30)"
  );
  return Number(res.lastInsertRowid);
}
