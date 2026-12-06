# Architecture

```
Browser (React SPA)                       Node API (no framework)              PostgreSQL
 storefront  #/  #/orders      HTTP/JSON  router -> auth -> validate  SQL     users, products,
 admin       #/admin/*   ───────────────▶ handlers -> store.ts ─────────────▶ orders, order_items,
 api.ts (typed client)                    payments.ts (HMAC)                   payment_events
```

| Layer        | Files                                                          | Responsibility                                                     |
| ------------ | -------------------------------------------------------------- | ------------------------------------------------------------------ |
| UI           | `src/`                                                         | Storefront, admin dashboard, typed API client, hash router         |
| HTTP         | `server/app.ts`                                                | Routing, auth, validation, logging, security headers, static files |
| Domain rules | `server/orders.ts`, `server/payments.ts`, `server/validate.ts` | Pure, unit-tested logic                                            |
| Data         | `server/store.ts`, `server/migrations/`                        | Every SQL query and transaction                                    |
| Config       | `server/config.ts`                                             | Validated environment, fails fast                                  |

## Decisions and trade-offs

**PostgreSQL with migrations.** Money and stock need transactions and
constraints, so a relational database fits. Migrations are plain SQL files
applied in order and recorded in `schema_migrations`; a Postgres advisory lock
stops two starting instances from migrating at once.

**Overselling is prevented in three layers.**

1. `SELECT ... FOR UPDATE` locks the product rows inside the order transaction.
2. Rows are locked in sorted id order, so two orders with overlapping items
   cannot deadlock.
3. `CHECK (stock >= 0)` in the schema is the last line of defence.
   The test "never oversells when buyers race for the last unit" fires 6
   concurrent orders for 1 unit and asserts exactly one succeeds.

**Prices come from the database.** The client sends product ids and quantities
only. Order lines snapshot name and price, and `order_items.product_id` has no
foreign key, so deleting a product does not rewrite order history.

**Idempotent order creation.** `Idempotency-Key` plus `UNIQUE (user_id,
idempotency_key)` makes a retried or double-clicked request return the original
order. A race between identical requests is resolved by catching the unique
violation and reading the winner.

**Payments follow the webhook pattern real providers use.** The provider calls
`POST /api/webhooks/payments`; the server verifies an HMAC-SHA256 signature over
the raw body (constant-time compare), records the event id so replays are
no-ops, checks the amount matches the order, then moves the order to paid.
In test mode the "Pay" button builds and verifies a signed event through the
same code path. To use Stripe or Razorpay, replace `verifySignature` with the
provider's verification and map their event fields.

**Authentication.** Passwords use scrypt with a per-user salt. Sessions are
HMAC-signed expiring tokens. The role is read from the database on every
request, so demoting an admin takes effect immediately. Login errors are
identical for unknown email and wrong password, and failures are rate limited.

**Product images are treated as untrusted input.** Admins upload raw bytes to
`POST /api/admin/uploads` (max 2 MB). The type is detected from the file's first
bytes (`images.ts`), not the filename or declared content type, so HTML sent as
`image/png` is refused. SVG is not accepted because it can carry scripts. Files
are stored under a random generated name and only names matching that pattern
are ever served, so there is no user-controlled path to traverse. Product
`imageUrl` may only be an uploaded path or an `https` URL, which blocks
`javascript:` and `data:` values. Uploads are served with `nosniff` and a long
immutable cache. In Docker they live on a volume. For production at scale, move
them to object storage (S3) behind a CDN.

**Analytics in SQL.** Revenue, daily sales (`generate_series` so empty days
appear), top products and low stock are aggregated by the database, not in
application memory.

**No web framework, on purpose.** The router is about 40 lines so every
request step is visible. In a team codebase you would use Fastify or Express
for the ecosystem; the structure here maps onto them directly.

## Known limitations

- Login rate limiting is in memory: it resets on restart and is per instance.
  Move it to Redis to run several instances.
- Tokens are in `localStorage`, which an XSS bug could read. httpOnly cookies
  fix that but need CSRF protection.
- Offset pagination slows on very large tables; use keyset pagination then.
- Image uploads write to local disk, so they do not work across several
  servers without shared storage; no resizing or thumbnails yet.
- No email notifications, refunds, or real payment provider yet.
- Admin and storefront are one SPA; large teams would split and code-split them.
