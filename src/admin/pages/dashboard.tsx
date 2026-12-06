import { api } from "../../lib/api"
import { formatPrice } from "../../lib/cart"
import { useAsync } from "../../lib/use-async"
import { SalesChart } from "../components/sales-chart"
import { StatCard } from "../components/ui"

const STATUS_ORDER = [
  "pending",
  "paid",
  "shipped",
  "delivered",
  "cancelled",
] as const

export function Dashboard() {
  const { data, error, loading, reload } = useAsync(() => api.admin.stats(), [])

  if (error)
    return (
      <p className="error">
        {error.message}{" "}
        <button className="link" onClick={reload}>
          Retry
        </button>
      </p>
    )
  if (loading || !data) return <p className="a-empty">Loading dashboard...</p>

  const totalOrders = Math.max(data.orders, 1)

  return (
    <>
      <div className="a-grid a-grid--4">
        <StatCard
          label="Revenue"
          value={formatPrice(data.revenue)}
          hint="Excludes cancelled orders"
        />
        <StatCard label="Orders" value={String(data.orders)} />
        <StatCard label="Customers" value={String(data.customers)} />
        <StatCard
          label="Average order"
          value={formatPrice(data.average_order)}
        />
      </div>

      <div className="a-grid a-grid--2-1">
        <section className="a-card">
          <h3>Revenue, last 14 days</h3>
          <SalesChart data={data.sales_by_day} />
        </section>
        <section className="a-card">
          <h3>Orders by status</h3>
          {data.orders === 0 ? (
            <p className="a-empty">No orders yet.</p>
          ) : (
            <>
              <div className="stack-bar" aria-hidden="true">
                {STATUS_ORDER.map((s) => (
                  <span
                    key={s}
                    className={`stack-bar__seg badge--${s}`}
                    style={{
                      width: `${((data.status_counts[s] ?? 0) / totalOrders) * 100}%`,
                    }}
                  />
                ))}
              </div>
              <ul className="legend">
                {STATUS_ORDER.map((s) => (
                  <li key={s}>
                    <span className={`dot badge--${s}`} /> {s}
                    <strong>{data.status_counts[s] ?? 0}</strong>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>

      <div className="a-grid a-grid--2">
        <section className="a-card">
          <h3>Top products</h3>
          {data.top_products.length === 0 ? (
            <p className="a-empty">Sales will appear here.</p>
          ) : (
            <ol className="rank">
              {data.top_products.map((p) => (
                <li key={p.product_id}>
                  <span>{p.name}</span>
                  <span className="muted">{p.qty} sold</span>
                  <strong>{formatPrice(p.revenue)}</strong>
                </li>
              ))}
            </ol>
          )}
        </section>
        <section className="a-card">
          <h3>Low stock</h3>
          {data.low_stock.length === 0 ? (
            <p className="a-empty">Everything is well stocked.</p>
          ) : (
            <ul className="rank">
              {data.low_stock.map((p) => (
                <li key={p.id}>
                  <span>{p.name}</span>
                  <span />
                  <strong className={p.stock === 0 ? "text-bad" : "text-warn"}>
                    {p.stock === 0 ? "Out of stock" : `${p.stock} left`}
                  </strong>
                </li>
              ))}
            </ul>
          )}
          <a href="#/admin/products" className="link-accent">
            Manage products
          </a>
        </section>
      </div>
    </>
  )
}
