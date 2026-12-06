import { useAuth } from "../lib/auth"

export function Header({
  cartCount,
  onLogin,
  onSignup,
  onCart,
}: {
  cartCount: number
  onLogin: () => void
  onSignup: () => void
  onCart: () => void
}) {
  const { user, logout } = useAuth()
  return (
    <>
      <div className="announce">
        Family-run local shop. Open every day, 9 to 6.
      </div>
      <header className="header">
        <nav className="nav" aria-label="Primary">
          <a href="#/">Shop</a>
          {user && <a href="#/orders">My orders</a>}
          {user?.role === "admin" && <a href="#/admin">Admin</a>}
        </nav>
        <a className="brand" href="#/">
          ShopKeeper
          <small>Est. for the neighbourhood</small>
        </a>
        <div className="actions">
          {user ? (
            <>
              <span className="muted hide-sm">{user.name}</span>
              <button className="link" onClick={logout}>
                Log out
              </button>
            </>
          ) : (
            <>
              <button className="link" onClick={onLogin}>
                Log in
              </button>
              <button className="btn btn--outline" onClick={onSignup}>
                Sign up
              </button>
            </>
          )}
          <button
            className="cart-btn"
            onClick={onCart}
            aria-label={`Open cart, ${cartCount} items`}
          >
            Cart
            {cartCount > 0 && (
              <span className="cart-btn__count">{cartCount}</span>
            )}
          </button>
        </div>
      </header>
    </>
  )
}
