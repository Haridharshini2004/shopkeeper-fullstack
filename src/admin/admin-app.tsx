import { useEffect, useState, type ReactNode } from "react"
import { useAuth } from "../lib/auth"
import { Dashboard } from "./pages/dashboard"
import { Orders } from "./pages/orders"
import { Products } from "./pages/products"

const NAV = [
  { path: "/admin", label: "Dashboard" },
  { path: "/admin/products", label: "Products" },
  { path: "/admin/orders", label: "Orders" },
]

export function AdminApp({
  route,
  onLogin,
  authDialog,
}: {
  route: string
  onLogin: () => void
  authDialog: ReactNode
}) {
  const { user, ready, logout } = useAuth()
  const [toastMsg, setToastMsg] = useState<string | null>(null)

  useEffect(() => {
    if (!toastMsg) return
    const t = setTimeout(() => setToastMsg(null), 4000)
    return () => clearTimeout(t)
  }, [toastMsg])

  if (!ready)
    return (
      <div className="a-gate">
        <p className="a-empty">Loading...</p>
      </div>
    )

  if (!user || user.role !== "admin") {
    return (
      <div className="a-gate">
        <div className="a-card a-gate__box">
          <h1>ShopKeeper admin</h1>
          {!user ? (
            <>
              <p className="muted">
                Sign in with an admin account to manage products and orders.
              </p>
              <button className="btn btn--primary btn--block" onClick={onLogin}>
                Sign in
              </button>
            </>
          ) : (
            <>
              <p className="muted">{user.email} does not have admin access.</p>
              <button className="btn btn--block" onClick={logout}>
                Sign out
              </button>
            </>
          )}
          <a href="#/" className="link-accent">
            Back to the shop
          </a>
        </div>
        {authDialog}
      </div>
    )
  }

  const current = NAV.find((n) => n.path === route) ?? NAV[0]

  return (
    <div className="a-shell">
      <aside className="a-side">
        <div className="a-side__brand">
          ShopKeeper<span>admin</span>
        </div>
        <nav>
          {NAV.map((n) => (
            <a
              key={n.path}
              href={`#${n.path}`}
              className={n === current ? "on" : ""}
              aria-current={n === current ? "page" : undefined}
            >
              {n.label}
            </a>
          ))}
        </nav>
        <div className="a-side__foot">
          <a href="#/">View shop</a>
          <button onClick={logout}>Sign out ({user.name})</button>
        </div>
      </aside>
      <div className="a-main">
        <header className="a-head">
          <h1>{current.label}</h1>
        </header>
        <div className="a-content">
          {current.path === "/admin" && <Dashboard />}
          {current.path === "/admin/products" && (
            <Products toast={setToastMsg} />
          )}
          {current.path === "/admin/orders" && <Orders toast={setToastMsg} />}
        </div>
      </div>
      {toastMsg && (
        <div className="toast" role="status" onClick={() => setToastMsg(null)}>
          {toastMsg}
        </div>
      )}
    </div>
  )
}
