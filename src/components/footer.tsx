export function Footer() {
  return (
    <footer className="footer">
      <div className="footer__grid">
        <div>
          <strong className="footer__brand">ShopKeeper</strong>
          <p>Good everyday things from your local shop, ordered online.</p>
        </div>
        <div>
          <h4>Shop</h4>
          <a href="#/">All products</a>
          <a href="#/orders">Track an order</a>
        </div>
        <div>
          <h4>Opening hours</h4>
          <p>Every day, 9 to 6</p>
        </div>
      </div>
      <div className="footer__base">ShopKeeper. All rights reserved.</div>
    </footer>
  )
}
