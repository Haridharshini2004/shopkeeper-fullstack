import { randomUUID } from "node:crypto"
import type pg from "pg"
import type { Pool } from "./db.ts"
import { HttpError } from "./errors.ts"
import { canTransition, restocksOnCancel } from "./orders.ts"
import type {
  Address,
  Order,
  OrderStatus,
  Product,
  ProductInput,
  Role,
  User,
} from "./types.ts"

const newId = (prefix: string) => `${prefix}_${randomUUID().slice(0, 8)}`
const iso = (d: Date) => d.toISOString()

const toUser = (r: any): User => ({
  id: r.id,
  email: r.email,
  name: r.name,
  role: r.role as Role,
  passwordHash: r.password_hash,
  createdAt: iso(r.created_at),
})

const toProduct = (r: any): Product => ({
  id: r.id,
  name: r.name,
  category: r.category,
  price: r.price,
  description: r.description,
  hue: r.hue,
  imageUrl: r.image_url,
  stock: r.stock,
  active: r.active,
  createdAt: iso(r.created_at),
  updatedAt: iso(r.updated_at),
})

const toOrder = (r: any, items: any[]): Order => ({
  id: r.id,
  userId: r.user_id,
  email: r.email,
  total: r.total,
  status: r.status as OrderStatus,
  address: r.address as Address,
  createdAt: iso(r.created_at),
  updatedAt: iso(r.updated_at),
  items: items.map((i) => ({
    productId: i.product_id,
    name: i.name,
    price: i.price,
    qty: i.qty,
  })),
})

type Db = Pick<pg.Pool, "query">

/** Attaches line items to order rows with one extra query, not one per order. */
async function withItems(db: Db, rows: any[]): Promise<Order[]> {
  if (!rows.length) return []
  const { rows: items } = await db.query(
    "SELECT * FROM order_items WHERE order_id = ANY($1) ORDER BY id",
    [rows.map((r) => r.id)]
  )
  const byOrder = new Map<string, any[]>()
  for (const item of items)
    byOrder.set(item.order_id, [...(byOrder.get(item.order_id) ?? []), item])
  return rows.map((r) => toOrder(r, byOrder.get(r.id) ?? []))
}

export function createStore(pool: Pool) {
  /** Runs `fn` in a transaction; rolls back on any error. */
  async function tx<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
    const client = await pool.connect()
    try {
      await client.query("BEGIN")
      const result = await fn(client)
      await client.query("COMMIT")
      return result
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {})
      throw err
    } finally {
      client.release()
    }
  }

  const orderById = async (db: Db, id: string, lock = false) => {
    const { rows } = await db.query(
      `SELECT * FROM orders WHERE id = $1 ${lock ? "FOR UPDATE" : ""}`,
      [id]
    )
    return rows[0] ? (await withItems(db, rows))[0] : null
  }

  return {
    ping: () => pool.query("SELECT 1"),

    // ---- users ----------------------------------------------------------
    async createUser(u: {
      email: string
      name: string
      role: Role
      passwordHash: string
    }) {
      try {
        const { rows } = await pool.query(
          "INSERT INTO users (id, email, name, role, password_hash) VALUES ($1,$2,$3,$4,$5) RETURNING *",
          [newId("user"), u.email, u.name, u.role, u.passwordHash]
        )
        return toUser(rows[0])
      } catch (err: any) {
        if (err.code === "23505")
          throw new HttpError(409, "An account with this email already exists")
        throw err
      }
    },
    async userByEmail(email: string) {
      const { rows } = await pool.query(
        "SELECT * FROM users WHERE email = $1",
        [email]
      )
      return rows[0] ? toUser(rows[0]) : null
    },
    async userById(id: string) {
      const { rows } = await pool.query("SELECT * FROM users WHERE id = $1", [
        id,
      ])
      return rows[0] ? toUser(rows[0]) : null
    },
    async hasAdmin() {
      const { rows } = await pool.query(
        "SELECT 1 FROM users WHERE role = 'admin' LIMIT 1"
      )
      return rows.length > 0
    },

    // ---- catalog --------------------------------------------------------
    async listProducts(f: {
      q?: string
      category?: string
      sort?: string
      activeOnly: boolean
      limit?: number
      offset?: number
    }) {
      const where: string[] = []
      const args: unknown[] = []
      if (f.activeOnly) where.push("active")
      if (f.category) where.push(`category = $${args.push(f.category)}`)
      if (f.q) {
        const like = `%${f.q.replace(/[\\%_]/g, "\\$&")}%`
        where.push(
          `(name ILIKE $${args.push(like)} OR description ILIKE $${args.length})`
        )
      }
      const clause = where.length ? `WHERE ${where.join(" AND ")}` : ""
      const order =
        f.sort === "price-asc"
          ? "price ASC, id"
          : f.sort === "price-desc"
            ? "price DESC, id"
            : "created_at, id"
      const count = Number(
        (await pool.query(`SELECT count(*) FROM products ${clause}`, args))
          .rows[0].count
      )
      const page = f.limit
        ? `LIMIT $${args.push(f.limit)} OFFSET $${args.push(f.offset ?? 0)}`
        : ""
      const { rows } = await pool.query(
        `SELECT * FROM products ${clause} ORDER BY ${order} ${page}`,
        args
      )
      return { products: rows.map(toProduct), count }
    },
    async categories() {
      const { rows } = await pool.query(
        "SELECT DISTINCT category FROM products WHERE active ORDER BY category"
      )
      return rows.map((r) => r.category as string)
    },
    async createProduct(p: ProductInput) {
      const { rows } = await pool.query(
        `INSERT INTO products (id, name, category, price, description, hue, stock, active, image_url)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
        [
          newId("prod"),
          p.name,
          p.category,
          p.price,
          p.description,
          p.hue,
          p.stock,
          p.active,
          p.imageUrl,
        ]
      )
      return toProduct(rows[0])
    },
    async updateProduct(id: string, p: ProductInput) {
      const { rows } = await pool.query(
        `UPDATE products SET name=$2, category=$3, price=$4, description=$5, hue=$6, stock=$7, active=$8, image_url=$9, updated_at=now()
         WHERE id=$1 RETURNING *`,
        [
          id,
          p.name,
          p.category,
          p.price,
          p.description,
          p.hue,
          p.stock,
          p.active,
          p.imageUrl,
        ]
      )
      if (!rows[0]) throw new HttpError(404, "Product not found")
      return toProduct(rows[0])
    },
    async deleteProduct(id: string) {
      const { rowCount } = await pool.query(
        "DELETE FROM products WHERE id = $1",
        [id]
      )
      if (!rowCount) throw new HttpError(404, "Product not found")
    },
    async insertProductsIfEmpty(products: ProductInput[]) {
      const { rows } = await pool.query("SELECT 1 FROM products LIMIT 1")
      if (rows.length) return
      for (const p of products) await this.createProduct(p)
    },

    // ---- orders ---------------------------------------------------------
    /**
     * Places an order atomically. Product rows are locked in id order (so two
     * concurrent orders cannot deadlock), stock is verified and decremented,
     * and prices are read from the database, never from the client.
     * Returns the existing order when the idempotency key was already used.
     */
    async createOrder(input: {
      user: { id: string; email: string }
      items: Map<string, number>
      address: Address
      idempotencyKey?: string
    }): Promise<{ order: Order; created: boolean }> {
      const { user, items, address, idempotencyKey } = input
      if (idempotencyKey) {
        const { rows } = await pool.query(
          "SELECT * FROM orders WHERE user_id = $1 AND idempotency_key = $2",
          [user.id, idempotencyKey]
        )
        if (rows[0])
          return { order: (await withItems(pool, rows))[0], created: false }
      }

      try {
        return await tx(async (db) => {
          const ids = [...items.keys()].sort()
          const { rows: products } = await db.query(
            "SELECT * FROM products WHERE id = ANY($1) AND active ORDER BY id FOR UPDATE",
            [ids]
          )
          if (products.length !== ids.length) {
            throw new HttpError(
              409,
              "A product in your cart is no longer available"
            )
          }
          let total = 0
          for (const p of products) {
            const qty = items.get(p.id)!
            if (p.stock < qty)
              throw new HttpError(
                409,
                `Only ${p.stock} of "${p.name}" left in stock`
              )
            total += p.price * qty
          }
          const id = newId("order")
          const { rows } = await db.query(
            `INSERT INTO orders (id, user_id, email, total, status, address, idempotency_key)
             VALUES ($1,$2,$3,$4,'pending',$5,$6) RETURNING *`,
            [
              id,
              user.id,
              user.email,
              total,
              JSON.stringify(address),
              idempotencyKey ?? null,
            ]
          )
          for (const p of products) {
            const qty = items.get(p.id)!
            await db.query(
              "UPDATE products SET stock = stock - $2, updated_at = now() WHERE id = $1",
              [p.id, qty]
            )
            await db.query(
              "INSERT INTO order_items (order_id, product_id, name, price, qty) VALUES ($1,$2,$3,$4,$5)",
              [id, p.id, p.name, p.price, qty]
            )
          }
          return { order: (await withItems(db, rows))[0], created: true }
        })
      } catch (err: any) {
        // Two identical requests raced: the unique key picked one winner.
        if (err.code === "23505" && idempotencyKey) {
          const { rows } = await pool.query(
            "SELECT * FROM orders WHERE user_id = $1 AND idempotency_key = $2",
            [user.id, idempotencyKey]
          )
          if (rows[0])
            return { order: (await withItems(pool, rows))[0], created: false }
        }
        throw err
      }
    },

    async listOrders(f: {
      userId?: string
      status?: string
      limit: number
      offset: number
    }) {
      const where: string[] = []
      const args: unknown[] = []
      if (f.userId) where.push(`user_id = $${args.push(f.userId)}`)
      if (f.status) where.push(`status = $${args.push(f.status)}`)
      const clause = where.length ? `WHERE ${where.join(" AND ")}` : ""
      const count = Number(
        (await pool.query(`SELECT count(*) FROM orders ${clause}`, args))
          .rows[0].count
      )
      const { rows } = await pool.query(
        `SELECT * FROM orders ${clause} ORDER BY created_at DESC, id LIMIT $${args.push(f.limit)} OFFSET $${args.push(f.offset)}`,
        args
      )
      return { orders: await withItems(pool, rows), count }
    },

    async orderStatusCounts() {
      const { rows } = await pool.query(
        "SELECT status, count(*) FROM orders GROUP BY status"
      )
      return Object.fromEntries(
        rows.map((r) => [r.status, Number(r.count)])
      ) as Record<string, number>
    },

    async getOrder(id: string) {
      return orderById(pool, id)
    },

    async setOrderStatus(id: string, next: OrderStatus, paymentRef?: string) {
      return tx(async (db) => {
        const order = await orderById(db, id, true)
        if (!order) throw new HttpError(404, "Order not found")
        if (!canTransition(order.status, next)) {
          throw new HttpError(
            409,
            `Cannot move an order from ${order.status} to ${next}`
          )
        }
        if (restocksOnCancel(order.status, next)) {
          for (const item of order.items) {
            await db.query(
              "UPDATE products SET stock = stock + $2, updated_at = now() WHERE id = $1",
              [item.productId, item.qty]
            )
          }
        }
        await db.query(
          "UPDATE orders SET status = $2, payment_ref = COALESCE($3, payment_ref), updated_at = now() WHERE id = $1",
          [id, next, paymentRef ?? null]
        )
        return (await orderById(db, id))!
      })
    },

    /**
     * Applies a verified payment event exactly once. Replays of the same
     * event id are acknowledged and ignored.
     */
    async applyPayment(event: {
      id: string
      order_id: string
      amount: number
    }) {
      return tx(async (db) => {
        const inserted = await db.query(
          "INSERT INTO payment_events (event_id, order_id) VALUES ($1,$2) ON CONFLICT DO NOTHING",
          [event.id, event.order_id]
        )
        if (!inserted.rowCount) return { result: "duplicate" as const }
        const order = await orderById(db, event.order_id, true)
        if (!order) throw new HttpError(404, "Order not found")
        if (order.total !== event.amount)
          throw new HttpError(400, "Payment amount does not match the order")
        if (order.status !== "pending")
          return { result: "ignored" as const, status: order.status }
        await db.query(
          "UPDATE orders SET status = 'paid', payment_ref = $2, updated_at = now() WHERE id = $1",
          [order.id, event.id]
        )
        return { result: "paid" as const }
      })
    },

    // ---- analytics: aggregated in SQL, not in application memory ------------
    async stats(days = 14) {
      const [totals, daily, top, low, statuses, customers] = await Promise.all([
        pool.query(
          `SELECT coalesce(sum(total) FILTER (WHERE status <> 'cancelled'), 0) AS revenue,
                  count(*) AS orders,
                  count(*) FILTER (WHERE status <> 'cancelled') AS counted
           FROM orders`
        ),
        pool.query(
          `SELECT to_char(d, 'YYYY-MM-DD') AS date,
                  coalesce(sum(o.total), 0) AS revenue, count(o.id) AS orders
           FROM generate_series(current_date - ($1::int - 1), current_date, '1 day') AS d
           LEFT JOIN orders o ON o.created_at::date = d AND o.status <> 'cancelled'
           GROUP BY d ORDER BY d`,
          [days]
        ),
        pool.query(
          `SELECT i.product_id, max(i.name) AS name, sum(i.qty) AS qty, sum(i.qty * i.price) AS revenue
           FROM order_items i JOIN orders o ON o.id = i.order_id
           WHERE o.status <> 'cancelled'
           GROUP BY i.product_id ORDER BY qty DESC, name LIMIT 5`
        ),
        pool.query(
          "SELECT id, name, stock FROM products WHERE active AND stock <= 5 ORDER BY stock, name LIMIT 8"
        ),
        this.orderStatusCounts(),
        pool.query("SELECT count(*) FROM users WHERE role = 'customer'"),
      ])
      const t = totals.rows[0]
      const counted = Number(t.counted)
      return {
        revenue: Number(t.revenue),
        orders: Number(t.orders),
        customers: Number(customers.rows[0].count),
        average_order: counted ? Math.round(Number(t.revenue) / counted) : 0,
        status_counts: statuses,
        sales_by_day: daily.rows.map((r) => ({
          date: r.date,
          revenue: Number(r.revenue),
          orders: Number(r.orders),
        })),
        top_products: top.rows.map((r) => ({
          product_id: r.product_id,
          name: r.name,
          qty: Number(r.qty),
          revenue: Number(r.revenue),
        })),
        low_stock: low.rows,
      }
    },
  }
}

export type Store = ReturnType<typeof createStore>
