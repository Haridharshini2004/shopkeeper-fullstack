import { formatPrice } from "../lib/cart"
import type { Product } from "../lib/api"
import { ProductArt } from "./product-art"

export function ProductCard({
  product,
  inCart,
  onAdd,
  onOpen,
}: {
  product: Product
  inCart: number
  onAdd: () => void
  onOpen: () => void
}) {
  const soldOut = product.stock === 0
  const atLimit = inCart >= product.stock
  return (
    <article className="card">
      <button
        className="card__media"
        onClick={onOpen}
        aria-label={`View ${product.name}`}
      >
        <ProductArt
          hue={product.hue}
          label={product.name}
          imageUrl={product.imageUrl}
        />
        {soldOut ? (
          <span className="flag flag--out">Sold out</span>
        ) : (
          product.stock <= 5 && (
            <span className="flag">Only {product.stock} left</span>
          )
        )}
      </button>
      <div className="card__body">
        <span className="tag">{product.category}</span>
        <h3>
          <button className="card__title" onClick={onOpen}>
            {product.name}
          </button>
        </h3>
        <div className="card__foot">
          <strong className="price">{formatPrice(product.price)}</strong>
          <button
            className="btn btn--small"
            disabled={soldOut || atLimit}
            onClick={onAdd}
          >
            {soldOut ? "Unavailable" : atLimit ? "Max in cart" : "Add to cart"}
          </button>
        </div>
      </div>
    </article>
  )
}
