import { useState } from "react"
import { StatusBadge } from "../admin/components/ui"
import { api, type Order, type OrderStatus } from "../lib/api"
import { formatPrice } from "../lib/cart"
import { useAuth } from "../lib/auth"
import { useAsync } from "../lib/use-async"

const STEPS: OrderStatus[] = ["pending", "paid", "shipped", "delivered"]

function Tracker({ status }: { status: OrderStatus }) {
  if (status === "cancelled")
    return <p className="muted">This order was cancelled.</p>
  const at = STEPS.indexOf(status)
  return (
    <ol className="tracker" aria-label="Order progress">
      {STEPS.map((s, i) => (
        <li key={s} className={i <= at ? "done" : ""}>
          <span className="tracker__dot" />
          {s === "pending"
            ? "Placed"
            : s === "paid"
              ? "Paid"
              : s === "shipped"
                ? "Shipped"
                : "Delivered"}
        </li>
      ))}
    </ol>
  )
}

export function OrdersPage({ onLogin }: { onLogin: () => void }) {
  const { user, ready } = useAuth()
  const orders = useAsync(
    () => (user ? api.myOrders() : Promise.resolve(null)),
    [user?.id]
  )
  const config = useAsync(() => api.config(), [])
  const [paying, setPaying] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const pay = async (order: Order) => {
    setPaying(order.id)
    setError(null)
    try {
      await api.payOrder(order.id)
      orders.reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Payment failed")
    } finally {
      setPaying(null)
    }
  }

  if (!ready)
    return (
      <main className="main">
        <p className="state">Loading...</p>
      </main>
    )
  if (!user) {
    return (
      <main className="main">
        <p className="state">
          Log in to see your orders.{" "}
          <button className="btn btn--primary" onClick={onLogin}>
            Log in
          </button>
        </p>
      </main>
    )
  }

  const list = orders.data?.orders ?? []
  return (
    <main className="main">
      <h2 className="section-title">My orders</h2>
      {error && <p className="error">{error}</p>}
      {orders.error ? (
        <p className="error">{orders.error.message}</p>
      ) : orders.loading ? (
        <p className="state">Loading...</p>
      ) : list.length === 0 ? (
        <p className="state">
          You have not placed any orders yet. <a href="#/">Start shopping</a>
        </p>
      ) : (
        <div className="order-list">
          {list.map((o) => (
            <article key={o.id} className="order-card">
              <div className="order-card__head">
                <strong>{o.id}</strong>
                <StatusBadge status={o.status} />
                <span className="muted">
                  {new Date(o.createdAt).toLocaleDateString()}
                </span>
                <strong className="push">{formatPrice(o.total)}</strong>
              </div>
              <Tracker status={o.status} />
              <ul>
                {o.items.map((i) => (
                  <li key={i.productId}>
                    {i.qty} x {i.name}{" "}
                    <span className="muted">{formatPrice(i.price)}</span>
                  </li>
                ))}
              </ul>
              {o.status === "pending" &&
                config.data?.paymentMode === "test" && (
                  <div className="order-card__pay">
                    <button
                      className="btn btn--primary"
                      disabled={paying === o.id}
                      onClick={() => pay(o)}
                    >
                      {paying === o.id
                        ? "Processing..."
                        : `Pay ${formatPrice(o.total)} (test mode)`}
                    </button>
                    <span className="muted small">
                      No real money is taken in test mode.
                    </span>
                  </div>
                )}
            </article>
          ))}
        </div>
      )}
    </main>
  )
}
