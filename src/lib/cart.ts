export type CartLine = { productId: string; qty: number }

export type CartAction =
  | { type: "add"; productId: string; max: number }
  | { type: "set"; productId: string; qty: number; max: number }
  | { type: "remove"; productId: string }
  | { type: "clear" }

const clamp = (qty: number, max: number) => Math.max(0, Math.min(qty, max))

/** Pure reducer: quantities never exceed stock and empty lines are dropped. */
export function cartReducer(lines: CartLine[], action: CartAction): CartLine[] {
  switch (action.type) {
    case "add": {
      const existing = lines.find((l) => l.productId === action.productId)
      const qty = clamp((existing?.qty ?? 0) + 1, action.max)
      if (!qty) return lines
      return existing
        ? lines.map((l) =>
            l.productId === action.productId ? { ...l, qty } : l
          )
        : [...lines, { productId: action.productId, qty }]
    }
    case "set": {
      const qty = clamp(action.qty, action.max)
      return qty
        ? lines.map((l) =>
            l.productId === action.productId ? { ...l, qty } : l
          )
        : lines.filter((l) => l.productId !== action.productId)
    }
    case "remove":
      return lines.filter((l) => l.productId !== action.productId)
    case "clear":
      return []
  }
}

export const formatPrice = (cents: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(
    cents / 100
  )

export function cartTotal(
  lines: CartLine[],
  priceOf: (productId: string) => number
) {
  return lines.reduce((sum, l) => sum + priceOf(l.productId) * l.qty, 0)
}
