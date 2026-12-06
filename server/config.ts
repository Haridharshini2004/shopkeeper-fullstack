import { randomBytes } from "node:crypto"
import { join } from "node:path"

export type Config = {
  port: number
  databaseUrl: string
  tokenSecret: string
  webhookSecret: string
  paymentMode: "test" | "off"
  staticDir: string | null
  uploadDir: string
  production: boolean
}

/** Reads and validates the environment once, failing fast on bad config. */
export function loadConfig(
  env: Record<string, string | undefined> = process.env
): Config {
  const production = env.NODE_ENV === "production"
  const databaseUrl = env.DATABASE_URL
  if (!databaseUrl) throw new Error("DATABASE_URL is required")

  let tokenSecret = env.TOKEN_SECRET
  if (!tokenSecret) {
    if (production) throw new Error("TOKEN_SECRET is required in production")
    // Development only: sessions reset on every restart.
    tokenSecret = randomBytes(32).toString("hex")
  } else if (tokenSecret.length < 32) {
    throw new Error("TOKEN_SECRET must be at least 32 characters")
  }

  let webhookSecret = env.PAYMENT_WEBHOOK_SECRET
  if (!webhookSecret) {
    if (production)
      throw new Error("PAYMENT_WEBHOOK_SECRET is required in production")
    webhookSecret = "dev-webhook-secret"
  }

  return {
    port: Number(env.PORT ?? 3001),
    databaseUrl,
    tokenSecret,
    webhookSecret,
    // "test" exposes a simulated payment so the full flow works without a provider.
    paymentMode:
      env.PAYMENT_MODE === "off" || (production && env.PAYMENT_MODE !== "test")
        ? "off"
        : "test",
    staticDir: env.STATIC_DIR ?? null,
    uploadDir: env.UPLOAD_DIR ?? join(import.meta.dirname, "data", "uploads"),
    production,
  }
}
