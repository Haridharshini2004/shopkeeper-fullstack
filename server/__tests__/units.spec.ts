import { describe, expect, it } from "vitest"
import {
  signToken,
  verifyPassword,
  hashPassword,
  verifyToken,
} from "../auth.ts"
import { loadConfig } from "../config.ts"
import { parseImageUrl, sniffImage } from "../images.ts"
import { canTransition, restocksOnCancel } from "../orders.ts"
import { signPayload, verifySignature } from "../payments.ts"

describe("order status rules", () => {
  it("allows only the documented transitions", () => {
    expect(canTransition("pending", "paid")).toBe(true)
    expect(canTransition("paid", "shipped")).toBe(true)
    expect(canTransition("shipped", "cancelled")).toBe(false)
    expect(canTransition("delivered", "pending")).toBe(false)
    expect(canTransition("cancelled", "paid")).toBe(false)
  })
  it("restocks only when cancelling reserved stock", () => {
    expect(restocksOnCancel("pending", "cancelled")).toBe(true)
    expect(restocksOnCancel("paid", "cancelled")).toBe(true)
    expect(restocksOnCancel("pending", "paid")).toBe(false)
  })
})

describe("payment signatures", () => {
  it("accepts a valid signature and rejects tampering", () => {
    const raw = '{"id":"e1","amount":100}'
    const sig = signPayload(raw, "s3cret")
    expect(verifySignature(raw, sig, "s3cret")).toBe(true)
    expect(verifySignature(raw + " ", sig, "s3cret")).toBe(false)
    expect(verifySignature(raw, sig, "other")).toBe(false)
    expect(verifySignature(raw, undefined, "s3cret")).toBe(false)
    expect(verifySignature(raw, "zz", "s3cret")).toBe(false)
  })
})

describe("auth primitives", () => {
  it("hashes passwords with a unique salt", () => {
    const a = hashPassword("password123")
    expect(a).not.toBe(hashPassword("password123"))
    expect(verifyPassword("password123", a)).toBe(true)
    expect(verifyPassword("password124", a)).toBe(false)
  })
  it("expires tokens", () => {
    const token = signToken({ sub: "u", role: "customer" }, "k".repeat(32), -10)
    expect(() => verifyToken(token, "k".repeat(32))).toThrow("expired")
  })
})

describe("config", () => {
  const base = { DATABASE_URL: "postgres://x" }
  it("fails fast on unsafe production config", () => {
    expect(() => loadConfig({})).toThrow("DATABASE_URL")
    expect(() => loadConfig({ ...base, NODE_ENV: "production" })).toThrow(
      "TOKEN_SECRET"
    )
    expect(() => loadConfig({ ...base, TOKEN_SECRET: "short" })).toThrow("32")
    expect(
      loadConfig({
        ...base,
        NODE_ENV: "production",
        TOKEN_SECRET: "x".repeat(40),
        PAYMENT_WEBHOOK_SECRET: "w",
      }).paymentMode
    ).toBe("off")
  })
})

const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex")

describe("image detection", () => {
  it("identifies images by content, not by name or declared type", () => {
    expect(sniffImage(PNG)?.ext).toBe("png")
    expect(sniffImage(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]))?.ext).toBe(
      "jpg"
    )
    expect(sniffImage(Buffer.from("RIFF\0\0\0\0WEBPVP8 ", "latin1"))?.ext).toBe(
      "webp"
    )
  })
  it("rejects SVG, HTML and empty data", () => {
    expect(sniffImage(Buffer.from('<svg onload="alert(1)"></svg>'))).toBeNull()
    expect(sniffImage(Buffer.from("<html></html>"))).toBeNull()
    expect(sniffImage(Buffer.alloc(0))).toBeNull()
  })
})

describe("image url validation", () => {
  const uploaded = "/uploads/123e4567-e89b-12d3-a456-426614174000.png"
  it("accepts empty, uploaded paths and https URLs", () => {
    expect(parseImageUrl(undefined)).toBeNull()
    expect(parseImageUrl("")).toBeNull()
    expect(parseImageUrl(uploaded)).toBe(uploaded)
    expect(parseImageUrl("https://cdn.example.com/a.jpg")).toBe(
      "https://cdn.example.com/a.jpg"
    )
  })
  it("rejects scripts, plain http, other paths and traversal", () => {
    for (const bad of [
      "javascript:alert(1)",
      "http://x.com/a.png",
      "/etc/passwd",
      "/uploads/../secret.png",
      "data:image/png;base64,AAAA",
      42,
    ]) {
      expect(() => parseImageUrl(bad)).toThrow()
    }
  })
})
