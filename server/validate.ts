import { HttpError } from "./errors.ts"
import { parseImageUrl } from "./images.ts"
import type { Address } from "./types.ts"

type Obj = Record<string, unknown>

export function asObject(value: unknown): Obj {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new HttpError(400, "Expected a JSON object")
  }
  return value as Obj
}

export function str(obj: Obj, key: string, min: number, max: number) {
  const v = obj[key]
  if (typeof v !== "string") throw new HttpError(400, `${key} is required`)
  const trimmed = v.trim()
  if (trimmed.length < min || trimmed.length > max) {
    throw new HttpError(400, `${key} must be ${min}-${max} characters`)
  }
  return trimmed
}

export function int(obj: Obj, key: string, min: number, max: number) {
  const v = obj[key]
  if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max) {
    throw new HttpError(
      400,
      `${key} must be an integer between ${min} and ${max}`
    )
  }
  return v
}

export function email(obj: Obj) {
  const value = str(obj, "email", 3, 254).toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
    throw new HttpError(400, "email is not valid")
  }
  return value
}

export function password(obj: Obj) {
  return str(obj, "password", 8, 200)
}

export function address(value: unknown): Address {
  const a = asObject(value)
  return {
    name: str(a, "name", 1, 100),
    line1: str(a, "line1", 1, 200),
    city: str(a, "city", 1, 100),
    postcode: str(a, "postcode", 1, 20),
  }
}

export function productInput(body: unknown) {
  const b = asObject(body)
  return {
    name: str(b, "name", 1, 120),
    category: str(b, "category", 1, 40),
    price: int(b, "price", 0, 10_000_000),
    stock: int(b, "stock", 0, 100_000),
    description:
      typeof b.description === "string"
        ? b.description.trim().slice(0, 500)
        : "",
    hue: b.hue === undefined ? 220 : int(b, "hue", 0, 359),
    imageUrl: parseImageUrl(b.imageUrl),
    active: b.active === undefined ? true : b.active === true,
  }
}
