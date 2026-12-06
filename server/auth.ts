import {
  createHmac,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from "node:crypto"
import { HttpError } from "./errors.ts"
import type { Role } from "./types.ts"

export function hashPassword(password: string) {
  const salt = randomBytes(16)
  const hash = scryptSync(password, salt, 64)
  return `${salt.toString("hex")}:${hash.toString("hex")}`
}

export function verifyPassword(password: string, stored: string) {
  const [saltHex, hashHex] = stored.split(":")
  if (!saltHex || !hashHex) return false
  const expected = Buffer.from(hashHex, "hex")
  const actual = scryptSync(
    password,
    Buffer.from(saltHex, "hex"),
    expected.length
  )
  return timingSafeEqual(actual, expected)
}

export type TokenPayload = { sub: string; role: Role; exp: number }

const b64 = (value: Buffer | string) => Buffer.from(value).toString("base64url")

export function signToken(
  payload: Omit<TokenPayload, "exp">,
  secret: string,
  ttlSeconds = 60 * 60 * 24 * 7
) {
  const body = b64(
    JSON.stringify({
      ...payload,
      exp: Math.floor(Date.now() / 1000) + ttlSeconds,
    })
  )
  const sig = b64(createHmac("sha256", secret).update(body).digest())
  return `${body}.${sig}`
}

export function verifyToken(token: string, secret: string): TokenPayload {
  const [body, sig] = token.split(".")
  if (!body || !sig) throw new HttpError(401, "Invalid token")
  const expected = createHmac("sha256", secret).update(body).digest()
  const given = Buffer.from(sig, "base64url")
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    throw new HttpError(401, "Invalid token")
  }
  const payload = JSON.parse(
    Buffer.from(body, "base64url").toString()
  ) as TokenPayload
  if (payload.exp < Math.floor(Date.now() / 1000)) {
    throw new HttpError(401, "Session expired")
  }
  return payload
}

/** In-memory limiter for failed logins: 5 failures per 15 minutes per key. */
export class LoginLimiter {
  private failures = new Map<string, { count: number; resetAt: number }>()
  private max: number
  private windowMs: number

  constructor(max = 5, windowMs = 15 * 60 * 1000) {
    this.max = max
    this.windowMs = windowMs
  }

  check(key: string) {
    const entry = this.failures.get(key)
    if (entry && entry.resetAt > Date.now() && entry.count >= this.max) {
      throw new HttpError(429, "Too many failed attempts. Try again later.")
    }
  }

  fail(key: string) {
    const now = Date.now()
    const entry = this.failures.get(key)
    if (!entry || entry.resetAt <= now) {
      this.failures.set(key, { count: 1, resetAt: now + this.windowMs })
    } else {
      entry.count += 1
    }
  }

  clear(key: string) {
    this.failures.delete(key)
  }
}
