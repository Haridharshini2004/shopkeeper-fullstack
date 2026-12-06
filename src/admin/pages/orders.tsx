import { Fragment, useState } from "react"
import { api, type Order, type OrderStatus } from "../../lib/api"
import { formatPrice } from "../../lib/cart"
import { useAsync } from "../../lib/use-async"
import { formatDate, NEXT_STATUSES, Pager, StatusBadge } from "../components/ui"

const FILTERS: ("all" | OrderStatus)[] = [
  "all",
  "pending",
  "paid",
  "shipped",
  "delivered",
  "cancelled",
]
const ACTION_LABEL: Record<OrderStatus, string> = {
  pending: "Pending",
  paid: "Mark paid",
  shipped: "Mark shipped",
  delivered: "Mark delivered",
  cancelled: "Cancel order",
}

export function Orders({ toast }: { toast: (message: string) => void }) {
  const [filter, setFilter] = useState<"all" | OrderStatus>("all")
  const [page, setPage] = useState(1)
  const { data, error, loading, reload } = useAsync(
    () =>
      api.admin.orders({ status: filter === "all" ? undefined : filter, page }),
    [filter, page]
  )
  const [open, setOpen] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const orders = data?.orders ?? []
  const counts = data?.status_counts ?? {}
  const count = (s: "all" | OrderStatus) =>
    s === "all"
      ? Object.values(counts).reduce((a, b) => a + b, 0)
      : (counts[s] ?? 0)
  const visible = orders

  const move = async (order: Order, status: OrderStatus) => {
    if (
      status === "cancelled" &&
      !window.confirm(`Cancel ${order.id}? Stock will be returned.`)
    )
      return
    setBusyId(order.id)
    try {
      await api.admin.setOrderStatus(order.id, status)
      toast(`${order.id} is now ${status}`)
      reload()
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not update the order")
    } finally {
      setBusyId(null)
    }
  }

  if (error)
    return (
      <p className="error">
        {error.message}{" "}
        <button className="link" onClick={reload}>
          Retry
        </button>
      </p>
    )
  if (loading && !data) return <p className="a-empty">Loading orders...</p>

  return (
    <>
      <div className="tabs" role="tablist">
        {FILTERS.map((s) => (
          <button
            key={s}
            role="tab"
            aria-selected={filter === s}
            className={`tab ${filter === s ? "tab--on" : ""}`}
            onClick={() => {
              setFilter(s)
              setPage(1)
              setPage(1)
            }}
          >
            {s} <span className="tab__count">{count(s)}</span>
          </button>
        ))}
      </div>
      <div className="a-card a-card--flush">
        <table className="a-table">
          <thead>
            <tr>
              <th>Order</th>
              <th>Customer</th>
              <th>Placed</th>
              <th className="num">Total</th>
              <th>Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {visible.map((o) => (
              <Fragment key={o.id}>
                <tr>
                  <td>
                    <button
                      className="link"
                      onClick={() => setOpen(open === o.id ? null : o.id)}
                      aria-expanded={open === o.id}
                    >
                      {o.id}
                    </button>
                  </td>
                  <td>{o.email}</td>
                  <td>{formatDate(o.createdAt)}</td>
                  <td className="num">{formatPrice(o.total)}</td>
                  <td>
                    <StatusBadge status={o.status} />
                  </td>
                  <td className="actions-cell">
                    {NEXT_STATUSES[o.status].map((s) => (
                      <button
                        key={s}
                        disabled={busyId === o.id}
                        className={`btn btn--small ${s === "cancelled" ? "btn--danger-outline" : ""}`}
                        onClick={() => move(o, s)}
                      >
                        {ACTION_LABEL[s]}
                      </button>
                    ))}
                  </td>
                </tr>
                {open === o.id && (
                  <tr className="detail">
                    <td colSpan={6}>
                      <div className="detail__grid">
                        <ul>
                          {o.items.map((i) => (
                            <li key={i.productId}>
                              {i.qty} x {i.name}{" "}
                              <span className="muted">
                                {formatPrice(i.price)} each
                              </span>
                            </li>
                          ))}
                        </ul>
                        <address>
                          {o.address.name}
                          <br />
                          {o.address.line1}
                          <br />
                          {o.address.city} {o.address.postcode}
                        </address>
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
            {visible.length === 0 && (
              <tr>
                <td colSpan={6}>
                  <p className="a-empty">No orders here yet.</p>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {data && (
        <Pager
          page={data.page}
          limit={data.limit}
          count={data.count}
          onPage={setPage}
        />
      )}
    </>
  )
}
