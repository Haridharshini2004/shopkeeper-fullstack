import { useEffect, useState } from "react"
import { AdminApp } from "./admin/admin-app"
import { AuthDialog, type AuthMode } from "./components/auth-dialog"
import { CartDrawer } from "./components/cart-drawer"
import { CheckoutDialog } from "./components/checkout-dialog"
import { Footer } from "./components/footer"
import { Header } from "./components/header"
import { api, type Product } from "./lib/api"
import { useAuth } from "./lib/auth"
import { cartTotal } from "./lib/cart"
import { navigate, useRoute } from "./lib/router"
import { useAsync } from "./lib/use-async"
import { useCart } from "./lib/use-cart"
import { OrdersPage } from "./pages/orders-page"
import { ShopPage } from "./pages/shop-page"

export function App() {
  const route = useRoute()
  const { user } = useAuth()
  const { lines, dispatch } = useCart()
  const [auth, setAuth] = useState<AuthMode | null>(null)
  const [cartOpen, setCartOpen] = useState(false)
  const [checkout, setCheckout] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  // The cart is resolved against the live catalog so prices and stock are current.
  const catalog = useAsync(() => api.products({}), [])
  const byId = new Map((catalog.data?.products ?? []).map((p) => [p.id, p]))

  // Drop cart lines whose product no longer exists.
  useEffect(() => {
    if (!catalog.data) return
    for (const l of lines)
      if (!byId.has(l.productId))
        dispatch({ type: "remove", productId: l.productId })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalog.data])

  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(null), 6000)
    return () => clearTimeout(t)
  }, [notice])

  if (route.startsWith("/admin")) {
    return (
      <AdminApp
        route={route}
        onLogin={() => setAuth("login")}
        authDialog={
          auth && (
            <AuthDialog
              mode={auth}
              onSwitch={setAuth}
              onClose={() => setAuth(null)}
            />
          )
        }
      />
    )
  }

  const qtyIn = (id: string) => lines.find((l) => l.productId === id)?.qty ?? 0
  const count = lines.reduce((n, l) => n + l.qty, 0)
  const total = cartTotal(lines, (id) => byId.get(id)?.price ?? 0)

  const add = (p: Product) =>
    dispatch({ type: "add", productId: p.id, max: p.stock })

  return (
    <>
      <Header
        cartCount={count}
        onLogin={() => setAuth("login")}
        onSignup={() => setAuth("signup")}
        onCart={() => setCartOpen(true)}
      />

      {route === "/orders" ? (
        <OrdersPage onLogin={() => setAuth("login")} />
      ) : (
        <ShopPage qtyIn={qtyIn} onAdd={add} />
      )}

      <Footer />

      <CartDrawer
        open={cartOpen}
        lines={lines}
        products={byId}
        total={total}
        onClose={() => setCartOpen(false)}
        onQty={(id, qty) =>
          dispatch({
            type: "set",
            productId: id,
            qty,
            max: byId.get(id)?.stock ?? 0,
          })
        }
        onRemove={(id) => dispatch({ type: "remove", productId: id })}
        onCheckout={() => {
          setCartOpen(false)
          if (user) setCheckout(true)
          else {
            setNotice("Log in to place your order.")
            setAuth("login")
          }
        }}
      />

      {checkout && (
        <CheckoutDialog
          lines={lines}
          total={total}
          onClose={() => setCheckout(false)}
          onPlaced={(order) => {
            dispatch({ type: "clear" })
            setCheckout(false)
            catalog.reload()
            setNotice(`Order ${order.id} placed. Thank you!`)
            navigate("/orders")
          }}
        />
      )}

      {auth && (
        <AuthDialog
          mode={auth}
          onSwitch={setAuth}
          onClose={() => setAuth(null)}
        />
      )}

      {notice && (
        <div className="toast" role="status" onClick={() => setNotice(null)}>
          {notice}
        </div>
      )}
    </>
  )
}
