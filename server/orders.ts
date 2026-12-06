import type { OrderStatus } from "./types.ts"

/** The only legal order status changes. */
export const TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending: ["paid", "cancelled"],
  paid: ["shipped", "cancelled"],
  shipped: ["delivered"],
  delivered: [],
  cancelled: [],
}

export const canTransition = (from: OrderStatus, to: OrderStatus) =>
  TRANSITIONS[from].includes(to)

/** Stock is returned only when cancelling an order that had reserved it. */
export const restocksOnCancel = (from: OrderStatus, to: OrderStatus) =>
  to === "cancelled" && (from === "pending" || from === "paid")
