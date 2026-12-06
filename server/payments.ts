import { createHmac, timingSafeEqual } from "node:crypto"

export type PaymentEvent = {
  id: string
  type: "payment.succeeded"
  order_id: string
  amount: number
}

export const signPayload = (raw: string, secret: string) =>
  createHmac("sha256", secret).update(raw).digest("hex")

/** Constant-time check of a hex HMAC-SHA256 signature over the raw body. */
export function verifySignature(
  raw: string,
  signature: string | undefined,
  secret: string
) {
  if (!signature) return false
  const expected = Buffer.from(signPayload(raw, secret), "hex")
  const given = Buffer.from(signature, "hex")
  return given.length === expected.length && timingSafeEqual(given, expected)
}
