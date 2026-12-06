# ShopKeeper

A full-stack shop for a small shop owner: a customer storefront, an admin
dashboard for the shopkeeper, and a REST API with accounts and orders. No
database server is needed; the API stores data in a JSON file.

## Screenshots

Taken from the running app with demo data.

**Storefront**

![Storefront home with search, categories and product grid](docs/screenshots/01-storefront.png)

| Product quick view                                                | Cart                                         |
| ----------------------------------------------------------------- | -------------------------------------------- |
| ![Product quick view](docs/screenshots/02-product-quick-view.png) | ![Cart drawer](docs/screenshots/03-cart.png) |

**My orders** (progress tracker and test-mode payment)

![Customer order history with progress tracker](docs/screenshots/04-my-orders.png)

**Admin dashboard**

![Admin dashboard with revenue chart, status breakdown, top products and low stock](docs/screenshots/05-admin-dashboard.png)

| Products                                                        | Edit product with image upload                                    |
| --------------------------------------------------------------- | ----------------------------------------------------------------- |
| ![Admin products table](docs/screenshots/06-admin-products.png) | ![Edit product modal](docs/screenshots/07-admin-product-edit.png) |

**Admin orders** (status tabs and fulfilment actions)

![Admin orders table](docs/screenshots/08-admin-orders.png)

### Run with Docker (everything in one command)

```bash
cp .env.example .env     # then edit the secrets
docker compose up --build
# App (shop + admin + API): http://localhost:3001   admin: http://localhost:3001/#/admin
```

### Run for development

```bash
docker run -d --name shop-pg -e POSTGRES_USER=shop -e POSTGRES_PASSWORD=shop \
  -e POSTGRES_DB=shop -p 127.0.0.1:55432:5432 postgres:16-alpine
yarn install
DATABASE_URL=postgresql://shop:shop@localhost:55432/shop \
  ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='choose-a-long-password' yarn dev
# Shop: http://localhost:5180   Admin: http://localhost:5180/#/admin   API: :3001
```

Migrations run automatically on start. If `ADMIN_PASSWORD` is unset, the first
start generates one and prints it once.

### Tests

```bash
TEST_DATABASE_URL=postgresql://shop:shop@localhost:55432/shop yarn test
```

Integration tests need a Postgres and each run uses its own throwaway schema.
Without `TEST_DATABASE_URL` they are skipped and only unit tests run.

Docs: [ARCHITECTURE.md](ARCHITECTURE.md), [INTERVIEW-GUIDE.md](INTERVIEW-GUIDE.md).

## What is in it

**Storefront** (`#/`): search, category chips, sorting, cart drawer with stock
limits, sign up and log in, checkout with delivery details, and an order
history page.

**Admin** (`#/admin`, admins only):

- Dashboard: revenue, orders, customers, average order, a 14-day revenue chart,
  orders by status, top products and low-stock alerts.
- Products: search, filter, create, edit (with image upload), hide or show, and delete.
- Orders: status tabs with counts, order details, and fulfilment actions
  (paid, shipped, delivered, cancelled). Cancelling returns stock.

## API

| Route                                                                                                                                                | Access               |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/me`                                                                                     | public, public, user |
| `GET /api/products?q&category&sort`, `GET /api/categories`                                                                                           | public               |
| `POST /api/orders`, `GET /api/orders/mine`                                                                                                           | user                 |
| `GET /api/admin/stats`, `GET/POST /api/admin/products`, `PUT/DELETE /api/admin/products/:id`, `GET /api/admin/orders`, `PATCH /api/admin/orders/:id` | admin                |

## Design notes

See [ARCHITECTURE.md](ARCHITECTURE.md) for the decisions and trade-offs:
transactional stock locking, idempotent orders, HMAC-verified payment
webhooks, scrypt passwords with signed tokens, SQL-side analytics, and the
known limitations.
