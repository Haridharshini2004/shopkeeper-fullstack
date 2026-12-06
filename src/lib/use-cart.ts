import { useEffect, useReducer } from "react"
import { cartReducer, type CartLine } from "./cart"

const KEY = "shop.cart"

const load = (): CartLine[] => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]") as CartLine[]
  } catch {
    return []
  }
}

export function useCart() {
  const [lines, dispatch] = useReducer(cartReducer, undefined, load)
  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(lines))
  }, [lines])
  return { lines, dispatch }
}
