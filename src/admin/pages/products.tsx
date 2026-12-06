import { useEffect, useState, type FormEvent } from "react"
import { api, type Product, type ProductInput } from "../../lib/api"
import { formatPrice } from "../../lib/cart"
import { useAsync } from "../../lib/use-async"
import { ProductArt } from "../../components/product-art"
import { Modal, Pager } from "../components/ui"

const EMPTY: ProductInput = {
  name: "",
  category: "",
  price: 0,
  stock: 0,
  description: "",
  hue: 220,
  imageUrl: null,
  active: true,
}

function ProductForm({
  initial,
  categories,
  onSave,
  onClose,
}: {
  initial: ProductInput
  categories: string[]
  onSave: (input: ProductInput) => Promise<void>
  onClose: () => void
}) {
  const [f, setF] = useState({
    ...initial,
    priceText: (initial.price / 100).toFixed(2),
  })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState(false)

  const pickImage = async (file: File | undefined) => {
    if (!file) return
    // Quick checks for fast feedback; the server enforces the same rules.
    if (!/^image\/(png|jpeg|webp)$/.test(file.type))
      return setError("Choose a PNG, JPEG or WebP image")
    if (file.size > 2 * 1024 * 1024) return setError("Image must be under 2 MB")
    setUploading(true)
    setError(null)
    try {
      const { url } = await api.admin.uploadImage(file)
      setF((prev) => ({ ...prev, imageUrl: url }))
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed")
    } finally {
      setUploading(false)
    }
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const price = Math.round(Number(f.priceText) * 100)
    if (!Number.isFinite(price) || price < 0)
      return setError("Enter a valid price")
    setBusy(true)
    setError(null)
    try {
      await onSave({
        name: f.name,
        category: f.category,
        price,
        stock: Math.floor(Number(f.stock)),
        description: f.description,
        hue: f.hue,
        imageUrl: f.imageUrl,
        active: f.active,
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save")
      setBusy(false)
    }
  }

  return (
    <form className="a-form" onSubmit={submit}>
      <div className="image-field">
        <div className="image-field__preview">
          <ProductArt
            hue={f.hue}
            label={f.name || "Product"}
            imageUrl={f.imageUrl}
          />
        </div>
        <div className="image-field__actions">
          <label className="btn btn--small image-field__pick">
            {uploading
              ? "Uploading..."
              : f.imageUrl
                ? "Replace image"
                : "Upload image"}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              disabled={uploading}
              onChange={(e) => {
                void pickImage(e.target.files?.[0])
                e.target.value = ""
              }}
            />
          </label>
          {f.imageUrl && (
            <button
              type="button"
              className="link text-bad"
              onClick={() => setF({ ...f, imageUrl: null })}
            >
              Remove
            </button>
          )}
          <span className="muted small">PNG, JPEG or WebP, up to 2 MB.</span>
        </div>
      </div>
      <label>
        Name
        <input
          required
          maxLength={120}
          value={f.name}
          onChange={(e) => setF({ ...f, name: e.target.value })}
          autoFocus
        />
      </label>
      <div className="row">
        <label>
          Category
          <input
            required
            list="categories"
            maxLength={40}
            value={f.category}
            onChange={(e) => setF({ ...f, category: e.target.value })}
          />
          <datalist id="categories">
            {categories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </label>
        <label>
          Color
          <input
            type="range"
            min={0}
            max={359}
            value={f.hue}
            onChange={(e) => setF({ ...f, hue: Number(e.target.value) })}
          />
        </label>
      </div>
      <div className="row">
        <label>
          Price (USD)
          <input
            required
            inputMode="decimal"
            value={f.priceText}
            onChange={(e) => setF({ ...f, priceText: e.target.value })}
          />
        </label>
        <label>
          Stock
          <input
            required
            type="number"
            min={0}
            max={100000}
            value={f.stock}
            onChange={(e) => setF({ ...f, stock: Number(e.target.value) })}
          />
        </label>
      </div>
      <label>
        Description
        <textarea
          rows={3}
          maxLength={500}
          value={f.description}
          onChange={(e) => setF({ ...f, description: e.target.value })}
        />
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={f.active}
          onChange={(e) => setF({ ...f, active: e.target.checked })}
        />{" "}
        Visible in the shop
      </label>
      {error && <p className="error">{error}</p>}
      <div className="a-form__actions">
        <button type="button" className="btn" onClick={onClose}>
          Cancel
        </button>
        <button className="btn btn--primary" disabled={busy}>
          {busy ? "Saving..." : "Save product"}
        </button>
      </div>
    </form>
  )
}

export function Products({ toast }: { toast: (message: string) => void }) {
  const [search, setSearch] = useState("")
  const [debounced, setDebounced] = useState("")
  const [category, setCategory] = useState("")
  const [page, setPage] = useState(1)
  useEffect(() => {
    const t = setTimeout(() => {
      setDebounced(search.trim())
      setPage(1)
    }, 250)
    return () => clearTimeout(t)
  }, [search])
  const { data, error, loading, reload } = useAsync(
    () => api.admin.products({ q: debounced, category, page }),
    [debounced, category, page]
  )
  const cats = useAsync(() => api.categories(), [])
  const [editing, setEditing] = useState<Product | "new" | null>(null)
  const [deleting, setDeleting] = useState<Product | null>(null)

  const visible = data?.products ?? []
  const categories = cats.data?.categories ?? []

  const run = async (action: () => Promise<unknown>, message: string) => {
    try {
      await action()
      toast(message)
      reload()
    } catch (err) {
      toast(err instanceof Error ? err.message : "Something went wrong")
    }
  }

  const toggle = (p: Product) =>
    run(
      () =>
        api.admin.updateProduct(p.id, {
          name: p.name,
          category: p.category,
          price: p.price,
          stock: p.stock,
          description: p.description,
          hue: p.hue,
          imageUrl: p.imageUrl,
          active: !p.active,
        }),
      p.active ? `${p.name} hidden` : `${p.name} is live`
    )

  return (
    <>
      <div className="a-toolbar">
        <input
          type="search"
          placeholder="Search products"
          aria-label="Search products"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          aria-label="Filter by category"
          value={category}
          onChange={(e) => {
            setCategory(e.target.value)
            setPage(1)
          }}
        >
          <option value="">All categories</option>
          {categories.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <button
          className="btn btn--primary push"
          onClick={() => setEditing("new")}
        >
          New product
        </button>
      </div>

      {error ? (
        <p className="error">
          {error.message}{" "}
          <button className="link" onClick={reload}>
            Retry
          </button>
        </p>
      ) : loading && !data ? (
        <p className="a-empty">Loading products...</p>
      ) : (
        <div className="a-card a-card--flush">
          <table className="a-table">
            <thead>
              <tr>
                <th>Product</th>
                <th>Category</th>
                <th className="num">Price</th>
                <th className="num">Stock</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {visible.map((p) => (
                <tr key={p.id}>
                  <td>
                    <div className="cell-product">
                      <div className="thumb">
                        <ProductArt
                          hue={p.hue}
                          label={p.name}
                          imageUrl={p.imageUrl}
                        />
                      </div>
                      <span>{p.name}</span>
                    </div>
                  </td>
                  <td>{p.category}</td>
                  <td className="num">{formatPrice(p.price)}</td>
                  <td className="num">
                    <span
                      className={
                        p.stock === 0
                          ? "text-bad"
                          : p.stock <= 5
                            ? "text-warn"
                            : ""
                      }
                    >
                      {p.stock}
                    </span>
                  </td>
                  <td>
                    <button
                      className={`pill ${p.active ? "pill--on" : ""}`}
                      onClick={() => toggle(p)}
                      aria-label={p.active ? "Hide product" : "Show product"}
                    >
                      {p.active ? "Live" : "Hidden"}
                    </button>
                  </td>
                  <td className="actions-cell">
                    <button className="link" onClick={() => setEditing(p)}>
                      Edit
                    </button>
                    <button
                      className="link text-bad"
                      onClick={() => setDeleting(p)}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
              {visible.length === 0 && (
                <tr>
                  <td colSpan={6}>
                    <p className="a-empty">
                      {debounced || category
                        ? "No products match the filters."
                        : "No products yet. Add your first one."}
                    </p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      {data && (
        <Pager
          page={data.page}
          limit={data.limit}
          count={data.count}
          onPage={setPage}
        />
      )}

      {editing && (
        <Modal
          title={editing === "new" ? "New product" : "Edit product"}
          onClose={() => setEditing(null)}
        >
          <ProductForm
            initial={editing === "new" ? EMPTY : editing}
            categories={categories}
            onClose={() => setEditing(null)}
            onSave={async (input) => {
              if (editing === "new") await api.admin.createProduct(input)
              else await api.admin.updateProduct(editing.id, input)
              setEditing(null)
              toast("Product saved")
              reload()
            }}
          />
        </Modal>
      )}

      {deleting && (
        <Modal title="Delete product" onClose={() => setDeleting(null)}>
          <p>
            Delete <strong>{deleting.name}</strong>? Past orders keep their
            record. Hide the product instead if you may sell it again.
          </p>
          <div className="a-form__actions">
            <button className="btn" onClick={() => setDeleting(null)}>
              Cancel
            </button>
            <button
              className="btn btn--danger"
              onClick={() => {
                const p = deleting
                setDeleting(null)
                run(() => api.admin.deleteProduct(p.id), `${p.name} deleted`)
              }}
            >
              Delete
            </button>
          </div>
        </Modal>
      )}
    </>
  )
}
