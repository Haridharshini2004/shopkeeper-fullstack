export type Role = "customer" | "admin"

export type User = {
  id: string
  email: string
  name: string
  role: Role
  passwordHash: string
  createdAt: string
}

export type Product = {
  id: string
  name: string
  category: string
  /** Price in cents. */
  price: number
  description: string
  hue: number
  imageUrl: string | null
  stock: number
  active: boolean
  createdAt: string
  updatedAt: string
}

export const ORDER_STATUSES = [
  "pending",
  "paid",
  "shipped",
  "delivered",
  "cancelled",
] as const
export type OrderStatus = (typeof ORDER_STATUSES)[number]

export type OrderItem = {
  productId: string
  name: string
  price: number
  qty: number
}
export type Address = {
  name: string
  line1: string
  city: string
  postcode: string
}

export type Order = {
  id: string
  userId: string
  email: string
  items: OrderItem[]
  total: number
  status: OrderStatus
  address: Address
  createdAt: string
  updatedAt: string
}

export type ProductInput = {
  name: string
  category: string
  price: number
  stock: number
  description: string
  hue: number
  imageUrl: string | null
  active: boolean
}
