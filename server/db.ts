import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import pg from "pg"

export type Pool = pg.Pool

export function createPool(url: string, schema?: string): Pool {
  // `schema` isolates a test run in its own Postgres schema.
  return new pg.Pool({
    connectionString: url,
    max: 10,
    ...(schema ? { options: `-c search_path=${schema}` } : {}),
  })
}

/**
 * Applies pending .sql files in order, each in its own transaction, and
 * records them in schema_migrations. An advisory lock stops two instances
 * starting at once from migrating concurrently.
 */
export async function migrate(
  pool: Pool,
  dir = join(import.meta.dirname, "migrations")
) {
  const client = await pool.connect()
  try {
    await client.query("SELECT pg_advisory_lock(727274)")
    await client.query(
      "CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())"
    )
    const done = new Set(
      (await client.query("SELECT name FROM schema_migrations")).rows.map(
        (r) => r.name
      )
    )
    for (const file of readdirSync(dir)
      .filter((f) => f.endsWith(".sql"))
      .sort()) {
      if (done.has(file)) continue
      await client.query("BEGIN")
      try {
        await client.query(readFileSync(join(dir, file), "utf8"))
        await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [
          file,
        ])
        await client.query("COMMIT")
        console.log(`applied migration ${file}`)
      } catch (err) {
        await client.query("ROLLBACK")
        throw err
      }
    }
  } finally {
    await client.query("SELECT pg_advisory_unlock(727274)").catch(() => {})
    client.release()
  }
}
