import { createApp } from "./app.ts"
import { loadConfig } from "./config.ts"
import { createPool, migrate } from "./db.ts"
import { seed } from "./seed.ts"
import { createStore } from "./store.ts"

const config = loadConfig()
const pool = createPool(config.databaseUrl)

await migrate(pool)
const store = createStore(pool)
const { generatedPassword, adminEmail } = await seed(store, process.env)

const server = createApp({ store, config, log: true })
server.listen(config.port, () => {
  console.log(`ShopKeeper API listening on http://localhost:${config.port}`)
  if (generatedPassword) {
    console.log(
      `First run: created admin ${adminEmail} with password ${generatedPassword}`
    )
  }
})

// Stop accepting connections, let in-flight requests finish, then close the pool.
const shutdown = (signal: string) => {
  console.log(`${signal} received, shutting down`)
  server.close(async () => {
    await pool.end()
    process.exit(0)
  })
  setTimeout(() => process.exit(1), 10_000).unref()
}
process.on("SIGTERM", () => shutdown("SIGTERM"))
process.on("SIGINT", () => shutdown("SIGINT"))
