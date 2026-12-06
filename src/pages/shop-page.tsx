import { useEffect, useState } from "react"
import { Hero } from "../components/hero"
import { ProductCard } from "../components/product-card"
import { QuickView } from "../components/quick-view"
import { api, type Product } from "../lib/api"
import { useAsync } from "../lib/use-async"

type Sort = "featured" | "price-asc" | "price-desc"

export function ShopPage({
  qtyIn,
  onAdd,
}: {
  qtyIn: (id: string) => number
  onAdd: (product: Product) => void
}) {
  const [query, setQuery] = useState("")
  const [debounced, setDebounced] = useState("")
  const [category, setCategory] = useState<string | undefined>()
  const [sort, setSort] = useState<Sort>("featured")
  const [open, setOpen] = useState<Product | null>(null)

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 250)
    return () => clearTimeout(t)
  }, [query])

  const categories = useAsync(() => api.categories(), [])
  const products = useAsync(
    () =>
      api.products({
        q: debounced,
        category,
        sort: sort === "featured" ? undefined : sort,
      }),
    [debounced, category, sort]
  )
  const list = products.data?.products ?? []

  return (
    <>
      <Hero query={query} onQuery={setQuery} />
      <main className="main">
        <section className="chips" aria-label="Categories" id="categories">
          <button
            className={`chip ${!category ? "chip--on" : ""}`}
            onClick={() => setCategory(undefined)}
          >
            All
          </button>
          {(categories.data?.categories ?? []).map((c) => (
            <button
              key={c}
              className={`chip ${category === c ? "chip--on" : ""}`}
              onClick={() => setCategory(c)}
            >
              {c}
            </button>
          ))}
        </section>

        <div className="toolbar">
          <h2>
            {products.loading && !products.data
              ? "Loading..."
              : `${list.length} ${list.length === 1 ? "product" : "products"}`}
          </h2>
          <label className="sort">
            Sort by
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as Sort)}
            >
              <option value="featured">Featured</option>
              <option value="price-asc">Price: low to high</option>
              <option value="price-desc">Price: high to low</option>
            </select>
          </label>
        </div>

        {products.error ? (
          <p className="state">
            {products.error.message}{" "}
            <button className="link" onClick={products.reload}>
              Retry
            </button>
          </p>
        ) : products.loading && !products.data ? (
          <div className="grid">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="card card--skeleton" />
            ))}
          </div>
        ) : list.length === 0 ? (
          <p className="state">
            No products match your search.{" "}
            <button
              className="link"
              onClick={() => {
                setQuery("")
                setCategory(undefined)
              }}
            >
              Clear filters
            </button>
          </p>
        ) : (
          <div className="grid">
            {list.map((p) => (
              <ProductCard
                key={p.id}
                product={p}
                inCart={qtyIn(p.id)}
                onAdd={() => onAdd(p)}
                onOpen={() => setOpen(p)}
              />
            ))}
          </div>
        )}
      </main>
      {open && (
        <QuickView
          product={open}
          inCart={qtyIn(open.id)}
          onAdd={() => onAdd(open)}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  )
}
