import { randomUUID } from "node:crypto"
import { existsSync, readFileSync, statSync } from "node:fs"
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http"
import { extname, join, normalize } from "node:path"
import {
  hashPassword,
  LoginLimiter,
  signToken,
  verifyPassword,
  verifyToken,
} from "./auth.ts"
import type { Config } from "./config.ts"
import { HttpError } from "./errors.ts"
import {
  MAX_IMAGE_BYTES,
  MIME_BY_EXT,
  saveImage,
  UPLOAD_NAME,
} from "./images.ts"
import { signPayload, verifySignature, type PaymentEvent } from "./payments.ts"
import type { Store } from "./store.ts"
import { ORDER_STATUSES, type OrderStatus, type User } from "./types.ts"
import {
  address,
  asObject,
  email,
  int,
  password,
  productInput,
  str,
} from "./validate.ts"

type Ctx = {
  req: IncomingMessage
  params: Record<string, string>
  query: URLSearchParams
  raw: string
  json: () => unknown
  user: User | null
}
type Route = {
  method: string
  pattern: RegExp
  keys: string[]
  access: "public" | "user" | "admin"
  handler: (ctx: Ctx) => unknown | Promise<unknown>
  status?: number
  /** Handler reads the body itself (binary uploads). */
  binary?: boolean
}
type Reply = { status: number; body: unknown }

const MAX_BODY = 100 * 1024
const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".json": "application/json",
  ".png": "image/png",
  ".ico": "image/x-icon",
}

const publicUser = (u: User) => ({
  id: u.id,
  email: u.email,
  name: u.name,
  role: u.role,
})

/** Reads ?page and ?limit into SQL-friendly limit and offset. */
function paging(query: URLSearchParams, defaultLimit: number, maxLimit = 100) {
  const page = Math.max(1, Math.floor(Number(query.get("page"))) || 1)
  const limit = Math.min(
    maxLimit,
    Math.max(1, Math.floor(Number(query.get("limit"))) || defaultLimit)
  )
  return { page, limit, offset: (page - 1) * limit }
}

export function createApp(deps: {
  store: Store
  config: Config
  log?: boolean
}): Server {
  const { store, config } = deps
  const limiter = new LoginLimiter()
  const routes: Route[] = []

  const add = (
    method: string,
    path: string,
    access: Route["access"],
    handler: Route["handler"],
    status = 200,
    binary = false
  ) => {
    const keys: string[] = []
    const pattern = new RegExp(
      "^" + path.replace(/:(\w+)/g, (_, k) => (keys.push(k), "([^/]+)")) + "$"
    )
    routes.push({ method, pattern, keys, access, handler, status, binary })
  }

  const session = (user: User) => ({
    token: signToken({ sub: user.id, role: user.role }, config.tokenSecret),
    user: publicUser(user),
  })

  // ---- operations -------------------------------------------------------
  add("GET", "/api/health", "public", async () => {
    await store.ping()
    return { status: "ok" }
  })
  add("GET", "/api/config", "public", () => ({
    paymentMode: config.paymentMode,
  }))

  // ---- auth -------------------------------------------------------------
  add(
    "POST",
    "/api/auth/register",
    "public",
    async ({ json }) => {
      const b = asObject(json())
      const mail = email(b)
      const name =
        typeof b.name === "string" && b.name.trim()
          ? b.name.trim().slice(0, 100)
          : mail.split("@")[0]
      const user = await store.createUser({
        email: mail,
        name,
        role: "customer",
        passwordHash: hashPassword(password(b)),
      })
      return session(user)
    },
    201
  )

  add("POST", "/api/auth/login", "public", async ({ req, json }) => {
    const b = asObject(json())
    const mail = email(b)
    const key = `${req.socket.remoteAddress}|${mail}`
    limiter.check(key)
    const user = await store.userByEmail(mail)
    // Same error for an unknown email and a wrong password.
    if (!user || !verifyPassword(password(b), user.passwordHash)) {
      limiter.fail(key)
      throw new HttpError(401, "Incorrect email or password")
    }
    limiter.clear(key)
    return session(user)
  })

  add("GET", "/api/me", "user", ({ user }) => ({ user: publicUser(user!) }))

  // ---- catalog ----------------------------------------------------------
  add("GET", "/api/products", "public", async ({ query }) => {
    const { page, limit, offset } = paging(query, 100)
    const result = await store.listProducts({
      q: query.get("q")?.trim() || undefined,
      category: query.get("category") || undefined,
      sort: query.get("sort") || undefined,
      activeOnly: true,
      limit,
      offset,
    })
    return { ...result, page, limit }
  })
  add("GET", "/api/categories", "public", async () => ({
    categories: await store.categories(),
  }))

  // ---- orders (customer) -----------------------------------------------
  add(
    "POST",
    "/api/orders",
    "user",
    async ({ req, user, json }): Promise<Reply> => {
      const b = asObject(json())
      if (
        !Array.isArray(b.items) ||
        b.items.length === 0 ||
        b.items.length > 50
      ) {
        throw new HttpError(400, "items must be a list of 1-50 entries")
      }
      const shipTo = address(b.address)
      const items = new Map<string, number>()
      for (const raw of b.items) {
        const item = asObject(raw)
        const id = str(item, "productId", 1, 64)
        items.set(id, (items.get(id) ?? 0) + int(item, "qty", 1, 50))
      }
      const key = req.headers["idempotency-key"]
      if (
        key !== undefined &&
        (typeof key !== "string" || !/^[\w-]{8,64}$/.test(key))
      ) {
        throw new HttpError(
          400,
          "Idempotency-Key must be 8-64 letters, digits, dashes or underscores"
        )
      }
      const { order, created } = await store.createOrder({
        user: user!,
        items,
        address: shipTo,
        idempotencyKey: key,
      })
      return { status: created ? 201 : 200, body: { order } }
    }
  )

  add("GET", "/api/orders/mine", "user", async ({ user, query }) => {
    const { page, limit, offset } = paging(query, 50)
    return {
      ...(await store.listOrders({ userId: user!.id, limit, offset })),
      page,
      limit,
    }
  })

  /** Test-mode payment: produces the same signed event a provider would send. */
  add("POST", "/api/orders/:id/pay", "user", async ({ params, user }) => {
    if (config.paymentMode !== "test") throw new HttpError(404, "Not found")
    const order = await store.getOrder(params.id)
    // 404 (not 403) for other people's orders so ids cannot be probed.
    if (!order || order.userId !== user!.id)
      throw new HttpError(404, "Order not found")
    const event: PaymentEvent = {
      id: `evt_${randomUUID()}`,
      type: "payment.succeeded",
      order_id: order.id,
      amount: order.total,
    }
    const raw = JSON.stringify(event)
    // Goes through the exact verification path a real webhook takes.
    if (
      !verifySignature(
        raw,
        signPayload(raw, config.webhookSecret),
        config.webhookSecret
      )
    ) {
      throw new HttpError(500, "Signature self-check failed")
    }
    await store.applyPayment(event)
    return { order: await store.getOrder(order.id) }
  })

  add("POST", "/api/webhooks/payments", "public", async ({ req, raw }) => {
    const signature = req.headers["x-signature"]
    if (
      !verifySignature(
        raw,
        typeof signature === "string" ? signature : undefined,
        config.webhookSecret
      )
    ) {
      throw new HttpError(401, "Invalid signature")
    }
    let event: Record<string, unknown>
    try {
      event = asObject(JSON.parse(raw))
    } catch {
      throw new HttpError(400, "Invalid JSON")
    }
    if (event.type !== "payment.succeeded")
      return { received: true, result: "ignored" }
    const outcome = await store.applyPayment({
      id: str(event, "id", 1, 100),
      order_id: str(event, "order_id", 1, 64),
      amount: int(event, "amount", 0, 100_000_000),
    })
    return { received: true, result: outcome.result }
  })

  // ---- admin ------------------------------------------------------------
  add("GET", "/api/admin/stats", "admin", () => store.stats())

  add("GET", "/api/admin/products", "admin", async ({ query }) => {
    const { page, limit, offset } = paging(query, 20)
    const result = await store.listProducts({
      q: query.get("q")?.trim() || undefined,
      category: query.get("category") || undefined,
      activeOnly: false,
      limit,
      offset,
    })
    return { ...result, page, limit }
  })
  /** Raw image bytes in the body; the type is detected from the content. */
  add(
    "POST",
    "/api/admin/uploads",
    "admin",
    async ({ req }) =>
      saveImage(config.uploadDir, await readBuffer(req, MAX_IMAGE_BYTES)),
    201,
    true
  )

  add(
    "POST",
    "/api/admin/products",
    "admin",
    async ({ json }) => ({
      product: await store.createProduct(productInput(json())),
    }),
    201
  )
  add("PUT", "/api/admin/products/:id", "admin", async ({ params, json }) => ({
    product: await store.updateProduct(params.id, productInput(json())),
  }))
  add("DELETE", "/api/admin/products/:id", "admin", async ({ params }) => {
    await store.deleteProduct(params.id)
    return { id: params.id, deleted: true }
  })

  add("GET", "/api/admin/orders", "admin", async ({ query }) => {
    const { page, limit, offset } = paging(query, 20)
    const status = query.get("status") || undefined
    if (status && !ORDER_STATUSES.includes(status as OrderStatus))
      throw new HttpError(400, "Unknown status")
    const [result, status_counts] = await Promise.all([
      store.listOrders({ status, limit, offset }),
      store.orderStatusCounts(),
    ])
    return { ...result, status_counts, page, limit }
  })
  add("PATCH", "/api/admin/orders/:id", "admin", async ({ params, json }) => {
    const next = str(asObject(json()), "status", 1, 20) as OrderStatus
    if (!ORDER_STATUSES.includes(next))
      throw new HttpError(400, "Unknown status")
    return { order: await store.setOrderStatus(params.id, next) }
  })

  // ---- plumbing ---------------------------------------------------------
  const readRaw = (req: IncomingMessage) =>
    new Promise<string>((resolve, reject) => {
      let size = 0
      const chunks: Buffer[] = []
      req.on("data", (chunk: Buffer) => {
        size += chunk.length
        if (size > MAX_BODY) {
          reject(new HttpError(413, "Request body too large"))
          req.destroy()
          return
        }
        chunks.push(chunk)
      })
      req.on("end", () => resolve(Buffer.concat(chunks).toString()))
      req.on("error", reject)
    })

  const readBuffer = (req: IncomingMessage, max: number) =>
    new Promise<Buffer>((resolve, reject) => {
      const declared = Number(req.headers["content-length"])
      if (declared > max) {
        return reject(new HttpError(413, "Image is larger than 2 MB"))
      }
      let size = 0
      const chunks: Buffer[] = []
      req.on("data", (chunk: Buffer) => {
        size += chunk.length
        if (size > max) {
          reject(new HttpError(413, "Image is larger than 2 MB"))
          req.destroy()
          return
        }
        chunks.push(chunk)
      })
      req.on("end", () => resolve(Buffer.concat(chunks)))
      req.on("error", reject)
    })

  /** Serves only files this server generated: no user-controlled paths. */
  function serveUpload(name: string, res: ServerResponse) {
    const file = join(config.uploadDir, name)
    if (!UPLOAD_NAME.test(name) || !existsSync(file)) {
      return send(res, 404, { message: "Not found" })
    }
    res.writeHead(200, {
      "content-type": MIME_BY_EXT[extname(name)],
      "cache-control": "public, max-age=31536000, immutable",
    })
    res.end(readFileSync(file))
  }

  const send = (res: ServerResponse, status: number, data: unknown) => {
    res.writeHead(status, {
      "content-type": "application/json",
      "cache-control": "no-store",
    })
    res.end(JSON.stringify(data))
  }

  function serveStatic(pathname: string, res: ServerResponse) {
    const root = config.staticDir!
    let file = normalize(join(root, pathname))
    // Never serve anything outside the static root.
    if (
      !file.startsWith(normalize(root)) ||
      !existsSync(file) ||
      !statSync(file).isFile()
    ) {
      file = join(root, "index.html")
    }
    if (!existsSync(file)) return send(res, 404, { message: "Not found" })
    const immutable = file.includes(`${normalize(root)}/assets/`)
    res.writeHead(200, {
      "content-type": MIME[extname(file)] ?? "application/octet-stream",
      "cache-control": immutable
        ? "public, max-age=31536000, immutable"
        : "no-cache",
    })
    res.end(readFileSync(file))
  }

  return createServer(async (req, res) => {
    const started = Date.now()
    const id = randomUUID().slice(0, 8)
    let actor: string | undefined
    res.setHeader("x-request-id", id)
    res.setHeader("x-content-type-options", "nosniff")
    res.setHeader("x-frame-options", "DENY")
    res.setHeader("referrer-policy", "same-origin")
    res.setHeader(
      "content-security-policy",
      "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; frame-ancestors 'none'"
    )
    if (deps.log) {
      res.on("finish", () =>
        console.log(
          JSON.stringify({
            t: new Date().toISOString(),
            id,
            method: req.method,
            path: req.url?.split("?")[0],
            status: res.statusCode,
            ms: Date.now() - started,
            user: actor,
          })
        )
      )
    }

    try {
      const url = new URL(req.url ?? "/", "http://localhost")
      if (
        url.pathname.startsWith("/uploads/") &&
        (req.method === "GET" || req.method === "HEAD")
      ) {
        return serveUpload(decodeURIComponent(url.pathname.slice(9)), res)
      }
      if (!url.pathname.startsWith("/api/")) {
        // HEAD is served like GET (Node drops the body), for probes and CDNs.
        if (
          config.staticDir &&
          (req.method === "GET" || req.method === "HEAD")
        ) {
          return serveStatic(url.pathname, res)
        }
        throw new HttpError(404, "Not found")
      }

      let matched: { route: Route; params: Record<string, string> } | null =
        null
      let pathExists = false
      for (const route of routes) {
        const m = route.pattern.exec(url.pathname)
        if (!m) continue
        pathExists = true
        if (route.method !== req.method) continue
        matched = {
          route,
          params: Object.fromEntries(
            route.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])
          ),
        }
        break
      }
      if (!matched)
        throw new HttpError(
          pathExists ? 405 : 404,
          pathExists ? "Method not allowed" : "Not found"
        )

      let user: User | null = null
      if (matched.route.access !== "public") {
        const header = req.headers.authorization ?? ""
        if (!header.startsWith("Bearer "))
          throw new HttpError(401, "Authentication required")
        const payload = verifyToken(header.slice(7), config.tokenSecret)
        // The role comes from the database, so demotions apply immediately.
        user = await store.userById(payload.sub)
        if (!user) throw new HttpError(401, "Account no longer exists")
        actor = user.id
        if (matched.route.access === "admin" && user.role !== "admin")
          throw new HttpError(403, "Admin access required")
      }

      const raw =
        !matched.route.binary &&
        ["POST", "PUT", "PATCH"].includes(req.method ?? "")
          ? await readRaw(req)
          : ""
      const json = () => {
        if (!raw) return undefined
        try {
          return JSON.parse(raw)
        } catch {
          throw new HttpError(400, "Invalid JSON")
        }
      }
      const result = await matched.route.handler({
        req,
        params: matched.params,
        query: url.searchParams,
        raw,
        json,
        user,
      })
      const reply = result as Reply
      if (
        reply &&
        typeof reply === "object" &&
        "status" in reply &&
        "body" in reply
      )
        send(res, reply.status, reply.body)
      else send(res, matched.route.status ?? 200, result)
    } catch (err) {
      if (err instanceof HttpError)
        return send(res, err.status, { message: err.message })
      console.error(
        JSON.stringify({
          id,
          error: err instanceof Error ? err.stack : String(err),
        })
      )
      send(res, 500, { message: "Internal server error" })
    }
  })
}
