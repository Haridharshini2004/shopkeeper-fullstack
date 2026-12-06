import { formatPrice, type CartLine } from "../lib/cart"
import type { Product } from "../lib/api"

export function CartDrawer({
  open,
  lines,
  products,
  total,
  onClose,
  onQty,
  onRemove,
  onCheckout,
}: {
  open: boolean
  lines: CartLine[]
  products: Map<string, Product>
  total: number
  onClose: () => void
  onQty: (productId: string, qty: number) => void
  onRemove: (productId: string) => void
  onCheckout: () => void
}) {
  if (!open) return null
  return (
    <div className="overlay" onClick={onClose}>
      <aside
        className="drawer"
        role="dialog"
        aria-label="Shopping cart"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="drawer__head">
          <h2>Your cart</h2>
          <button className="link" onClick={onClose}>
            Close
          </button>
        </div>
        {lines.length === 0 ? (
          <p className="state">Your cart is empty.</p>
        ) : (
          <ul className="lines">
            {lines.map(({ productId, qty }) => {
              const p = products.get(productId)
              if (!p) return null
              return (
                <li key={productId}>
                  <div>
                    <strong>{p.name}</strong>
                    <div className="muted">{formatPrice(p.price)} each</div>
                  </div>
                  <div className="qty">
                    <button
                      aria-label="Decrease"
                      onClick={() => onQty(productId, qty - 1)}
                    >
                      -
                    </button>
                    <span>{qty}</span>
                    <button
                      aria-label="Increase"
                      disabled={qty >= p.stock}
                      onClick={() => onQty(productId, qty + 1)}
                    >
                      +
                    </button>
                  </div>
                  <button className="link" onClick={() => onRemove(productId)}>
                    Remove
                  </button>
                </li>
              )
            })}
          </ul>
        )}
        <div className="drawer__foot">
          <div className="total">
            <span>Subtotal</span>
            <strong>{formatPrice(total)}</strong>
          </div>
          <button
            className="btn btn--primary btn--block"
            disabled={!lines.length}
            onClick={onCheckout}
          >
            Checkout
          </button>
        </div>
      </aside>
    </div>
  )
}
