export function Hero({
  query,
  onQuery,
}: {
  query: string
  onQuery: (value: string) => void
}) {
  return (
    <section className="hero">
      <p className="hero__eyebrow">From our shelves to your door</p>
      <h1>Find your next favorite</h1>
      <p className="hero__sub">
        Fresh groceries, home goods, stationery and gifts, chosen with care by
        your local shop.
      </p>
      <form
        className="search"
        role="search"
        onSubmit={(e) => e.preventDefault()}
      >
        <input
          type="search"
          placeholder="Search for coffee, notebooks, gifts..."
          aria-label="Search products"
          value={query}
          onChange={(e) => onQuery(e.target.value)}
        />
      </form>
      <ul className="hero__perks">
        <li>Locally chosen</li>
        <li>Secure sign-in</li>
        <li>Orders tracked end to end</li>
      </ul>
    </section>
  )
}
