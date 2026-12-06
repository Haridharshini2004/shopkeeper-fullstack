import { randomUUID } from "node:crypto"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { AddressInfo } from "node:net"
import type { Server } from "node:http"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { createApp } from "../app.ts"
import { loadConfig } from "../config.ts"
import { createPool, migrate, type Pool } from "../db.ts"
import { signPayload } from "../payments.ts"
import { seed } from "../seed.ts"
import { createStore, type Store } from "../store.ts"

const URL_ = process.env.TEST_DATABASE_URL
// Needs a real Postgres: set TEST_DATABASE_URL (CI provides one).
const suite = URL_ ? describe : describe.skip

const ship = {
  name: "Sam",
  line1: "1 High St",
  city: "Leeds",
  postcode: "LS1 1AA",
}
const SECRET = "test-webhook-secret"

suite("API (PostgreSQL)", () => {
  let server: Server
  let base: string
  let pool: Pool
  let admin: string
  let schema: string
  let store: Store
  const uploadDir = mkdtempSync(join(tmpdir(), "shop-uploads-"))

  const call = async (
    method: string,
    path: string,
    body?: unknown,
    token?: string,
    headers: Record<string, string> = {}
  ) => {
    const res = await fetch(base + path, {
      method,
      headers: {
        "content-type": "application/json",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      body:
        body === undefined
          ? undefined
          : typeof body === "string"
            ? body
            : JSON.stringify(body),
    })
    return { status: res.status, data: (await res.json()) as any }
  }
  const register = async (mail: string) =>
    (
      await call("POST", "/api/auth/register", {
        email: mail,
        password: "password123",
      })
    ).data.token as string
  const firstProduct = async (pred: (p: any) => boolean) =>
    (await call("GET", "/api/products")).data.products.find(pred)

  beforeAll(async () => {
    schema = `t_${randomUUID().replace(/-/g, "").slice(0, 12)}`
    const admin_ = createPool(URL_!)
    await admin_.query(`CREATE SCHEMA "${schema}"`)
    await admin_.end()
    pool = createPool(URL_!, schema)
    await migrate(pool)
    store = createStore(pool)
    await seed(store, {
      ADMIN_EMAIL: "boss@shop.test",
      ADMIN_PASSWORD: "correct-horse-1",
    })
    const config = loadConfig({
      DATABASE_URL: URL_,
      TOKEN_SECRET: "x".repeat(40),
      PAYMENT_WEBHOOK_SECRET: SECRET,
      UPLOAD_DIR: uploadDir,
    })
    server = createApp({ store, config })
    await new Promise<void>((r) => server.listen(0, r))
    base = `http://localhost:${(server.address() as AddressInfo).port}`
    admin = (
      await call("POST", "/api/auth/login", {
        email: "boss@shop.test",
        password: "correct-horse-1",
      })
    ).data.token
  })

  afterAll(async () => {
    await new Promise((r) => server.close(r))
    await pool.query(`DROP SCHEMA "${schema}" CASCADE`)
    await pool.end()
    rmSync(uploadDir, { recursive: true, force: true })
  })

  it("reports health and runs migrations once", async () => {
    expect((await call("GET", "/api/health")).data).toEqual({ status: "ok" })
    const applied = async () =>
      (await pool.query("SELECT count(*) FROM schema_migrations")).rows[0].count
    const before = await applied()
    await migrate(pool) // a second run must apply nothing new
    expect(await applied()).toBe(before)
  })

  describe("auth", () => {
    it("registers, logs in and reads the profile", async () => {
      const reg = await call("POST", "/api/auth/register", {
        email: "A@x.com",
        password: "password123",
      })
      expect(reg.status).toBe(201)
      expect(reg.data.user.role).toBe("customer")
      expect(
        (await call("GET", "/api/me", undefined, reg.data.token)).data.user
          .email
      ).toBe("a@x.com")
    })

    it("rejects duplicates, weak passwords and gives identical login errors", async () => {
      expect(
        (
          await call("POST", "/api/auth/register", {
            email: "a@x.com",
            password: "password123",
          })
        ).status
      ).toBe(409)
      expect(
        (
          await call("POST", "/api/auth/register", {
            email: "b@x.com",
            password: "short",
          })
        ).status
      ).toBe(400)
      const wrong = await call("POST", "/api/auth/login", {
        email: "a@x.com",
        password: "nope-nope-1",
      })
      const unknown = await call("POST", "/api/auth/login", {
        email: "who@x.com",
        password: "nope-nope-1",
      })
      expect(wrong.status).toBe(401)
      expect(wrong.data).toEqual(unknown.data)
    })

    it("rate limits repeated failures", async () => {
      let last = 0
      for (let i = 0; i < 7; i++) {
        last = (
          await call("POST", "/api/auth/login", {
            email: "limit@x.com",
            password: "bad-pass-1",
          })
        ).status
      }
      expect(last).toBe(429)
    })

    it("rejects tampered tokens and gates admin routes", async () => {
      const token = await register("t@x.com")
      const forged = token.replace(/.$/, (c) => (c === "A" ? "B" : "A"))
      expect((await call("GET", "/api/me", undefined, forged)).status).toBe(401)
      expect((await call("GET", "/api/admin/stats")).status).toBe(401)
      expect(
        (await call("GET", "/api/admin/stats", undefined, token)).status
      ).toBe(403)
    })
  })

  describe("catalog", () => {
    it("filters, searches and sorts server-side", async () => {
      const sorted = (
        await call("GET", "/api/products?sort=price-asc")
      ).data.products.map((p: any) => p.price)
      expect(sorted).toEqual([...sorted].sort((a: number, b: number) => a - b))
      expect(
        (
          await call("GET", "/api/products?category=Grocery")
        ).data.products.every((p: any) => p.category === "Grocery")
      ).toBe(true)
      expect(
        (await call("GET", "/api/products?q=coffee")).data.products
      ).toHaveLength(1)
    })

    it("treats LIKE wildcards in search as plain text", async () => {
      expect((await call("GET", "/api/products?q=%25")).data.count).toBe(0)
    })

    it("paginates admin products with a total count", async () => {
      const page = await call(
        "GET",
        "/api/admin/products?limit=3&page=2",
        undefined,
        admin
      )
      expect(page.data.products).toHaveLength(3)
      expect(page.data.count).toBeGreaterThanOrEqual(10)
      expect(page.data.page).toBe(2)
    })
  })

  describe("orders", () => {
    it("uses server prices, decrements stock, cancels with restock and enforces transitions", async () => {
      const cust = await register("buyer@x.com")
      const product = await firstProduct((p) => p.stock >= 5)
      const created = await call(
        "POST",
        "/api/orders",
        {
          items: [
            { productId: product.id, qty: 2 },
            { productId: product.id, qty: 1 },
          ],
          address: ship,
          total: 1,
        },
        cust
      )
      expect(created.status).toBe(201)
      expect(created.data.order.total).toBe(product.price * 3)
      expect((await firstProduct((p) => p.id === product.id)).stock).toBe(
        product.stock - 3
      )

      const id = created.data.order.id
      expect(
        (
          await call(
            "PATCH",
            `/api/admin/orders/${id}`,
            { status: "delivered" },
            admin
          )
        ).status
      ).toBe(409)
      expect(
        (
          await call(
            "PATCH",
            `/api/admin/orders/${id}`,
            { status: "cancelled" },
            admin
          )
        ).status
      ).toBe(200)
      expect((await firstProduct((p) => p.id === product.id)).stock).toBe(
        product.stock
      )
      expect(
        (
          await call(
            "PATCH",
            `/api/admin/orders/${id}`,
            { status: "paid" },
            admin
          )
        ).status
      ).toBe(409)
    })

    it("rolls back the whole order when one line cannot be fulfilled", async () => {
      const cust = await register("partial@x.com")
      const [a, b] = (await call("GET", "/api/products")).data.products.filter(
        (p: any) => p.stock > 0
      )
      const res = await call(
        "POST",
        "/api/orders",
        {
          items: [
            { productId: a.id, qty: 1 },
            { productId: b.id, qty: b.stock + 1 },
          ],
          address: ship,
        },
        cust
      )
      expect(res.status).toBe(409)
      expect((await firstProduct((p) => p.id === a.id)).stock).toBe(a.stock)
    })

    it("never oversells when buyers race for the last unit", async () => {
      const last = (
        await call(
          "POST",
          "/api/admin/products",
          { name: "Last One", category: "Gifts", price: 999, stock: 1 },
          admin
        )
      ).data.product
      const buyers = await Promise.all(
        Array.from({ length: 6 }, (_, i) => register(`race${i}@x.com`))
      )
      const results = await Promise.all(
        buyers.map((t) =>
          call(
            "POST",
            "/api/orders",
            { items: [{ productId: last.id, qty: 1 }], address: ship },
            t
          )
        )
      )
      expect(results.filter((r) => r.status === 201)).toHaveLength(1)
      expect(results.filter((r) => r.status === 409)).toHaveLength(5)
      expect(
        (await pool.query("SELECT stock FROM products WHERE id=$1", [last.id]))
          .rows[0].stock
      ).toBe(0)
    })

    it("is idempotent for a repeated Idempotency-Key", async () => {
      const cust = await register("idem@x.com")
      const product = await firstProduct((p) => p.stock >= 5)
      const body = { items: [{ productId: product.id, qty: 1 }], address: ship }
      const headers = { "idempotency-key": "retry-key-0001" }
      const [first, second] = await Promise.all([
        call("POST", "/api/orders", body, cust, headers),
        call("POST", "/api/orders", body, cust, headers),
      ])
      const third = await call("POST", "/api/orders", body, cust, headers)
      expect(
        new Set([
          first.data.order.id,
          second.data.order.id,
          third.data.order.id,
        ]).size
      ).toBe(1)
      expect(third.status).toBe(200)
      expect(
        (await call("GET", "/api/orders/mine", undefined, cust)).data.count
      ).toBe(1)
      expect(
        (
          await call("POST", "/api/orders", body, cust, {
            "idempotency-key": "x",
          })
        ).status
      ).toBe(400)
    })

    it("requires a login and lists only your own orders", async () => {
      expect(
        (await call("POST", "/api/orders", { items: [], address: ship })).status
      ).toBe(401)
      const other = await register("nosy@x.com")
      expect(
        (await call("GET", "/api/orders/mine", undefined, other)).data.orders
      ).toEqual([])
    })
  })

  describe("payments", () => {
    const place = async (mail: string) => {
      const cust = await register(mail)
      const product = await firstProduct((p) => p.stock >= 5)
      const order = (
        await call(
          "POST",
          "/api/orders",
          { items: [{ productId: product.id, qty: 1 }], address: ship },
          cust
        )
      ).data.order
      return { cust, order }
    }
    const webhook = (event: object, secret = SECRET) => {
      const raw = JSON.stringify(event)
      return call("POST", "/api/webhooks/payments", raw, undefined, {
        "x-signature": signPayload(raw, secret),
      })
    }

    it("marks an order paid from a signed webhook, once", async () => {
      const { order, cust } = await place("pay1@x.com")
      const event = {
        id: "evt_1",
        type: "payment.succeeded",
        order_id: order.id,
        amount: order.total,
      }
      expect((await webhook(event)).data.result).toBe("paid")
      expect((await webhook(event)).data.result).toBe("duplicate")
      expect(
        (await call("GET", "/api/orders/mine", undefined, cust)).data.orders[0]
          .status
      ).toBe("paid")
    })

    it("rejects bad signatures and mismatched amounts", async () => {
      const { order } = await place("pay2@x.com")
      const event = {
        id: "evt_2",
        type: "payment.succeeded",
        order_id: order.id,
        amount: order.total,
      }
      expect((await webhook(event, "wrong-secret")).status).toBe(401)
      expect((await call("POST", "/api/webhooks/payments", event)).status).toBe(
        401
      )
      expect((await webhook({ ...event, id: "evt_3", amount: 1 })).status).toBe(
        400
      )
      expect(
        (
          await call(
            "GET",
            "/api/admin/orders?status=pending",
            undefined,
            admin
          )
        ).data.orders.some((o: any) => o.id === order.id)
      ).toBe(true)
    })

    it("lets a customer pay only their own order in test mode", async () => {
      const { order, cust } = await place("pay3@x.com")
      const stranger = await register("pay3b@x.com")
      expect(
        (await call("POST", `/api/orders/${order.id}/pay`, undefined, stranger))
          .status
      ).toBe(404)
      expect(
        (await call("POST", `/api/orders/${order.id}/pay`, undefined, cust))
          .data.order.status
      ).toBe("paid")
    })
  })

  describe("product images", () => {
    const PNG = Buffer.concat([
      Buffer.from("89504e470d0a1a0a", "hex"),
      Buffer.alloc(64, 1),
    ])
    const upload = (
      body: Buffer | string,
      token?: string,
      type = "image/png"
    ) =>
      fetch(base + "/api/admin/uploads", {
        method: "POST",
        headers: {
          "content-type": type,
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        body: body as any,
      })

    it("lets only admins upload", async () => {
      expect((await upload(PNG)).status).toBe(401)
      expect((await upload(PNG, await register("img-user@x.com"))).status).toBe(
        403
      )
    })

    it("stores a real image, serves it safely, and attaches it to a product", async () => {
      const res = await upload(PNG, admin)
      expect(res.status).toBe(201)
      const { url } = (await res.json()) as any
      expect(url).toMatch(/^\/uploads\/[a-f0-9-]{36}\.png$/)

      const served = await fetch(base + url)
      expect(served.status).toBe(200)
      expect(served.headers.get("content-type")).toBe("image/png")
      expect(served.headers.get("x-content-type-options")).toBe("nosniff")
      expect(served.headers.get("cache-control")).toContain("immutable")
      expect((await fetch(base + url, { method: "HEAD" })).status).toBe(200)

      const created = await call(
        "POST",
        "/api/admin/products",
        {
          name: "Pictured",
          category: "Gifts",
          price: 100,
          stock: 1,
          imageUrl: url,
        },
        admin
      )
      expect(created.status).toBe(201)
      expect(created.data.product.imageUrl).toBe(url)
      expect(
        (await call("GET", "/api/products?q=Pictured")).data.products[0]
          .imageUrl
      ).toBe(url)
    })

    it("trusts content, not the declared type: HTML sent as image/png is refused", async () => {
      expect(
        (await upload("<html><script>alert(1)</script></html>", admin)).status
      ).toBe(400)
      expect(
        (
          await upload(
            '<svg xmlns="http://www.w3.org/2000/svg"/>',
            admin,
            "image/svg+xml"
          )
        ).status
      ).toBe(400)
    })

    it("rejects oversized uploads", async () => {
      const big = Buffer.concat([PNG, Buffer.alloc(2 * 1024 * 1024)])
      let status = 0
      try {
        status = (await upload(big, admin)).status
      } catch {
        status = 413 // the server may close the socket as soon as the limit is exceeded
      }
      expect(status).toBe(413)
    })

    it("rejects unsafe image URLs on products", async () => {
      for (const imageUrl of [
        "javascript:alert(1)",
        "http://insecure.example/a.png",
        "/uploads/../../etc/passwd",
      ]) {
        expect(
          (
            await call(
              "POST",
              "/api/admin/products",
              { name: "Bad", category: "X", price: 1, stock: 1, imageUrl },
              admin
            )
          ).status
        ).toBe(400)
      }
    })

    it("never serves files outside the upload directory", async () => {
      for (const path of [
        "/uploads/..%2f..%2fpackage.json",
        "/uploads/not-a-generated-name.png",
        "/uploads/",
      ]) {
        expect((await fetch(base + path)).status).toBe(404)
      }
    })
  })

  describe("admin", () => {
    it("validates and manages products", async () => {
      expect(
        (
          await call(
            "POST",
            "/api/admin/products",
            { name: "", category: "X", price: 1, stock: 1 },
            admin
          )
        ).status
      ).toBe(400)
      expect(
        (
          await call(
            "POST",
            "/api/admin/products",
            { name: "N", category: "X", price: 1.5, stock: 1 },
            admin
          )
        ).status
      ).toBe(400)
      const created = await call(
        "POST",
        "/api/admin/products",
        {
          name: "Tea",
          category: "Grocery",
          price: 500,
          stock: 3,
          active: false,
        },
        admin
      )
      const id = created.data.product.id
      expect(
        (await call("GET", "/api/products")).data.products.some(
          (p: any) => p.id === id
        )
      ).toBe(false)
      expect(
        (
          await call(
            "PUT",
            `/api/admin/products/${id}`,
            {
              name: "Tea",
              category: "Grocery",
              price: 600,
              stock: 3,
              active: true,
            },
            admin
          )
        ).data.product.price
      ).toBe(600)
      expect(
        (await call("DELETE", `/api/admin/products/${id}`, undefined, admin))
          .status
      ).toBe(200)
      expect(
        (await call("DELETE", `/api/admin/products/${id}`, undefined, admin))
          .status
      ).toBe(404)
    })

    it("computes stats in SQL, ignoring cancelled orders", async () => {
      const stats = (await call("GET", "/api/admin/stats", undefined, admin))
        .data
      expect(stats.sales_by_day).toHaveLength(14)
      const live = (
        await pool.query(
          "SELECT coalesce(sum(total),0) AS s FROM orders WHERE status <> 'cancelled'"
        )
      ).rows[0].s
      expect(stats.revenue).toBe(Number(live))
      expect(stats.orders).toBeGreaterThan(0)
      expect(stats.status_counts.cancelled).toBeGreaterThanOrEqual(1)
    })
  })
})
