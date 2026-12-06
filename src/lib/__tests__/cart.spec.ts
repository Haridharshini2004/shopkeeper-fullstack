import { describe, expect, it } from "vitest"
import { cartReducer, cartTotal } from "../cart"

describe("cartReducer", () => {
  it("adds and increments a line", () => {
    let lines = cartReducer([], { type: "add", productId: "a", max: 5 })
    lines = cartReducer(lines, { type: "add", productId: "a", max: 5 })
    expect(lines).toEqual([{ productId: "a", qty: 2 }])
  })

  it("never exceeds stock", () => {
    const lines = cartReducer([{ productId: "a", qty: 2 }], {
      type: "add",
      productId: "a",
      max: 2,
    })
    expect(lines).toEqual([{ productId: "a", qty: 2 }])
  })

  it("ignores out-of-stock products", () => {
    expect(cartReducer([], { type: "add", productId: "a", max: 0 })).toEqual([])
  })

  it("drops a line when its quantity is set to zero", () => {
    const lines = cartReducer([{ productId: "a", qty: 2 }], {
      type: "set",
      productId: "a",
      qty: 0,
      max: 5,
    })
    expect(lines).toEqual([])
  })

  it("computes totals", () => {
    const total = cartTotal(
      [
        { productId: "a", qty: 2 },
        { productId: "b", qty: 1 },
      ],
      (id) => (id === "a" ? 100 : 250)
    )
    expect(total).toBe(450)
  })
})
