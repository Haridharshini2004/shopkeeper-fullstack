import { randomUUID } from "node:crypto"
import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { HttpError } from "./errors.ts"

export const MAX_IMAGE_BYTES = 2 * 1024 * 1024

export type ImageKind = { ext: "png" | "jpg" | "webp"; mime: string }

/**
 * Identifies an image from its first bytes, never from the client's declared
 * type or filename. SVG is deliberately unsupported: it can carry scripts.
 */
export function sniffImage(buf: Buffer): ImageKind | null {
  if (
    buf.length >= 8 &&
    buf
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return { ext: "png", mime: "image/png" }
  }
  if (
    buf.length >= 3 &&
    buf[0] === 0xff &&
    buf[1] === 0xd8 &&
    buf[2] === 0xff
  ) {
    return { ext: "jpg", mime: "image/jpeg" }
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("latin1") === "RIFF" &&
    buf.subarray(8, 12).toString("latin1") === "WEBP"
  ) {
    return { ext: "webp", mime: "image/webp" }
  }
  return null
}

export const MIME_BY_EXT: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
}

/** Only names this module generates are ever served. */
export const UPLOAD_NAME = /^[a-f0-9-]{36}\.(png|jpg|webp)$/

export function saveImage(dir: string, buf: Buffer) {
  const kind = sniffImage(buf)
  if (!kind) throw new HttpError(400, "Upload a PNG, JPEG or WebP image")
  mkdirSync(dir, { recursive: true })
  const name = `${randomUUID()}.${kind.ext}`
  writeFileSync(join(dir, name), buf, { flag: "wx" })
  return { url: `/uploads/${name}`, bytes: buf.length, type: kind.mime }
}

/** Accepts an uploaded path or an https URL; anything else is rejected. */
export function parseImageUrl(value: unknown): string | null {
  if (value === undefined || value === null || value === "") return null
  if (typeof value !== "string")
    throw new HttpError(400, "imageUrl must be text")
  const v = value.trim()
  if (v.length > 500) throw new HttpError(400, "imageUrl is too long")
  if (/^\/uploads\/[a-f0-9-]{36}\.(png|jpg|webp)$/.test(v)) return v
  try {
    if (new URL(v).protocol === "https:") return v
  } catch {
    // falls through to the error below
  }
  throw new HttpError(400, "imageUrl must be an uploaded image or an https URL")
}
