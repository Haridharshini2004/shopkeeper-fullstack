# Interview guide

Use this to prepare, not to recite. Interviewers probe: they will change a
requirement and ask how you would adapt. Open the code, trace each flow once,
and make one small change yourself (for example, add a `coupon_code` field)
so you have done it with your own hands.

## 60-second pitch

"I built a full-stack shop with a customer storefront, an admin dashboard and
a Node API on PostgreSQL. The interesting engineering is correctness under
concurrency: stock is locked with row-level locks so concurrent buyers cannot
oversell, orders are idempotent so retries are safe, and payments are
confirmed by HMAC-signed webhooks that are verified and deduplicated. It has
integration tests against a real database, runs in Docker, and has CI."

## Three-minute demo script

1. Storefront: search, open a product, add to cart, sign up, check out.
2. Orders page: show the tracker, press Pay (test mode), status becomes paid.
3. Admin: dashboard updates; mark the order shipped; try cancelling to show
   stock returning. Open the Network tab and show the `Idempotency-Key` header.
4. Terminal: run the tests and point at the 6-buyer race test.

## Questions to expect, and where the answer lives

**How do you stop two people buying the last item?** Row locks in a
transaction, sorted lock order, and a `CHECK` constraint (`store.ts`
`createOrder`, `migrations/001_init.sql`). Follow-up: "what if you had many
app servers?" Same answer, the lock lives in Postgres, not in app memory.

**What is idempotency and why does checkout need it?** A retry with the same
key returns the same result instead of repeating the side effect (`createOrder`
and the unique index). Networks retry; users double click.

**How do you verify a payment webhook?** HMAC over the raw body, compared in
constant time, event-id table for replay protection, amount check
(`payments.ts`, `applyPayment`). Why raw body? Re-serialising JSON can change
bytes and break the signature.

**How is the password stored and the session managed?** scrypt with salt;
signed expiring token; role looked up per request (`auth.ts`, `app.ts`).
Trade-off you should volunteer: `localStorage` vs httpOnly cookies.

**Why did you move from a JSON file to PostgreSQL?** Transactions, constraints,
concurrent access, indexes, aggregation. Mention what the JSON store was fine
for (one process, prototype).

**How do you handle file uploads safely?** Detect type from content (magic
bytes), reject SVG, size limit enforced while streaming, random server-chosen
filenames, serve only generated names, `nosniff` header, and validate stored
URLs (`images.ts`, "product images" tests). Follow-up: "how would this scale?"
Object storage plus signed upload URLs plus a CDN, and resizing in a worker.

**What is an N+1 query and did you avoid it?** Loading items per order in a
loop. `withItems` fetches all items for a page of orders with one
`WHERE order_id = ANY($1)` query.

**How would you scale this?** Stateless API behind a load balancer (state is
in Postgres), Redis for rate limiting and caching the catalog, read replicas
for reporting, keyset pagination, a queue for emails and webhooks, CDN for the
built assets (already cache-headed as immutable).

**How do you handle failures?** Transactions roll back whole orders; the
server shuts down gracefully on SIGTERM; config fails fast; errors never leak
stack traces to clients and are logged as JSON with a request id.

**What would you do next?** Real provider integration, email notifications,
refunds, httpOnly cookie sessions, Redis rate limiting, OpenAPI docs,
end-to-end browser tests.

## Honest answers to hard questions

- _"Did you use AI tools?"_ If you did, say so, then show you understand the
  code: explain the concurrency test and make a live change.
- _"What is not production-ready?"_ The list in `ARCHITECTURE.md`. Naming real
  limits is a strength.

## Resume bullets (replace with your own verified facts)

- Built a full-stack e-commerce platform (React, TypeScript, Node, PostgreSQL)
  with customer storefront, admin dashboard and REST API.
- Prevented overselling with transactional row-level locking; verified with a
  concurrency test (6 simultaneous buyers, 1 unit, exactly 1 order).
- Implemented idempotent checkout and HMAC-verified, replay-safe payment
  webhooks.
- Wrote 39 automated tests (unit and PostgreSQL integration), GitHub Actions CI
  and a multi-stage Docker build with health checks.
