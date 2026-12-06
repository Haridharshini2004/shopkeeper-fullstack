import { useRef, useState, type FormEvent } from "react"
import { api, type Order } from "../lib/api"
import { formatPrice, type CartLine } from "../lib/cart"

export function CheckoutDialog({
  lines,
  total,
  onClose,
  onPlaced,
}: {
  lines: CartLine[]
  total: number
  onClose: () => void
  onPlaced: (order: Order) => void
}) {
  const [form, setForm] = useState({
    name: "",
    line1: "",
    city: "",
    postcode: "",
  })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // One key per dialog: a double click or retry cannot create a second order.
  const idempotencyKey = useRef(crypto.randomUUID())
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [key]: e.target.value }))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const { order } = await api.createOrder(
        {
          items: lines.map((l) => ({ productId: l.productId, qty: l.qty })),
          address: form,
        },
        idempotencyKey.current
      )
      onPlaced(order)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not place the order")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="overlay overlay--center" onClick={onClose}>
      <form
        className="dialog"
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
      >
        <h2>Delivery details</h2>
        <label>
          Full name
          <input
            required
            value={form.name}
            onChange={set("name")}
            autoComplete="name"
          />
        </label>
        <label>
          Address
          <input
            required
            value={form.line1}
            onChange={set("line1")}
            autoComplete="address-line1"
          />
        </label>
        <div className="row">
          <label>
            City
            <input
              required
              value={form.city}
              onChange={set("city")}
              autoComplete="address-level2"
            />
          </label>
          <label>
            Postcode
            <input
              required
              value={form.postcode}
              onChange={set("postcode")}
              autoComplete="postal-code"
            />
          </label>
        </div>
        <div className="total">
          <span>Total</span>
          <strong>{formatPrice(total)}</strong>
        </div>
        {error && <p className="error">{error}</p>}
        <button className="btn btn--primary btn--block" disabled={busy}>
          {busy ? "Placing order..." : "Place order"}
        </button>
        <p className="muted small">
          The shop confirms payment with you after the order is placed.
        </p>
      </form>
    </div>
  )
}
