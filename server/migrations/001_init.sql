CREATE TABLE users (
  id            text PRIMARY KEY,
  email         text NOT NULL UNIQUE,
  name          text NOT NULL,
  role          text NOT NULL CHECK (role IN ('customer', 'admin')),
  password_hash text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE products (
  id          text PRIMARY KEY,
  name        text NOT NULL,
  category    text NOT NULL,
  price       integer NOT NULL CHECK (price >= 0),
  description text NOT NULL DEFAULT '',
  hue         integer NOT NULL DEFAULT 220 CHECK (hue BETWEEN 0 AND 359),
  -- The CHECK is the last line of defence against overselling.
  stock       integer NOT NULL CHECK (stock >= 0),
  active      boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX products_category_idx ON products (category) WHERE active;

CREATE TABLE orders (
  id              text PRIMARY KEY,
  user_id         text NOT NULL REFERENCES users (id),
  email           text NOT NULL,
  total           integer NOT NULL CHECK (total >= 0),
  status          text NOT NULL CHECK (status IN ('pending','paid','shipped','delivered','cancelled')),
  address         jsonb NOT NULL,
  idempotency_key text,
  payment_ref     text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  -- A retried request with the same key returns the original order.
  UNIQUE (user_id, idempotency_key)
);
CREATE INDEX orders_user_created_idx ON orders (user_id, created_at DESC);
CREATE INDEX orders_status_created_idx ON orders (status, created_at DESC);

-- Line items snapshot the name and price at purchase time. product_id has no
-- foreign key so deleting a product never rewrites history.
CREATE TABLE order_items (
  id         bigserial PRIMARY KEY,
  order_id   text NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  product_id text NOT NULL,
  name       text NOT NULL,
  price      integer NOT NULL CHECK (price >= 0),
  qty        integer NOT NULL CHECK (qty > 0)
);
CREATE INDEX order_items_order_idx ON order_items (order_id);
CREATE INDEX order_items_product_idx ON order_items (product_id);

-- Payment providers retry webhooks; the event id makes handling idempotent.
CREATE TABLE payment_events (
  event_id    text PRIMARY KEY,
  order_id    text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now()
);
