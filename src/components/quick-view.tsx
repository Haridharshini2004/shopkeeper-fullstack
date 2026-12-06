import { useEffect } from "react"
import { formatPrice } from "../lib/cart"
import type { Product } from "../lib/api"
import { ProductArt } from "./product-art"

export function QuickView({
  product,
  inCart,
  onAdd,
  onClose,
}: {
  product: Product
  inCart: number
  onAdd: () => void
  onClose: () => void
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose()
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])

  const soldOut = product.stock === 0
  const atLimit = inCart >= product.stock
  return (
    <div className="overlay overlay--center" onClick={onClose}>
      <div
        className="quick"
        role="dialog"
        aria-label={product.name}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="quick__art">
          <ProductArt
            hue={product.hue}
            label={product.name}
            imageUrl={product.imageUrl}
          />
        </div>
        <div className="quick__info">
          <span className="tag">{product.category}</span>
          <h2>{product.name}</h2>
          <p className="muted">
            {product.description || "A favorite from our shelves."}
          </p>
          <p
            className={`stockline ${soldOut ? "stockline--out" : product.stock <= 5 ? "stockline--low" : ""}`}
          >
            {soldOut
              ? "Currently sold out"
              : product.stock <= 5
                ? `Only ${product.stock} left in stock`
                : "In stock"}
          </p>
          <strong className="price price--lg">
            {formatPrice(product.price)}
          </strong>
          <div className="quick__actions">
            <button
              className="btn btn--primary"
              disabled={soldOut || atLimit}
              onClick={onAdd}
            >
              {soldOut
                ? "Unavailable"
                : atLimit
                  ? "Max in cart"
                  : inCart
                    ? `Add another (${inCart} in cart)`
                    : "Add to cart"}
            </button>
            <button className="btn" onClick={onClose}>
              Keep browsing
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
