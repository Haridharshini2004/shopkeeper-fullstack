import type { Order, OrderStatus, Product } from "../../server/types.ts"

export type { Order, OrderStatus, Product }
export type SessionUser = {
  id: string
  email: string
  name: string
  role: "customer" | "admin"
}
export type Stats = {
  revenue: number
  orders: number
  customers: number
  average_order: number
  status_counts: Record<string, number>
  sales_by_day: { date: string; revenue: number; orders: number }[]
  top_products: {
    product_id: string
    name: string
    qty: number
    revenue: number
  }[]
  low_stock: { id: string; name: string; stock: number }[]
}
export type ProductInput = Pick<
  Product,
  | "name"
  | "category"
  | "price"
  | "stock"
  | "description"
  | "hue"
  | "active"
  | "imageUrl"
>
export type OrderRequest = {
  items: { productId: string; qty: number }[]
  address: { name: string; line1: string; city: string; postcode: string }
}

export type Paged<T> = T & { count: number; page: number; limit: number }

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

const TOKEN_KEY = "shop.token"
export const getToken = () => localStorage.getItem(TOKEN_KEY)
export const setToken = (token: string | null) =>
  token
    ? localStorage.setItem(TOKEN_KEY, token)
    : localStorage.removeItem(TOKEN_KEY)

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  extra: Record<string, string> = {}
): Promise<T> {
  const token = getToken()
  let res: Response
  try {
    res = await fetch(path, {
      method,
      headers: {
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...extra,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, "Cannot reach the server. Is the API running?")
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError(res.status, data.message ?? "Request failed")
  return data as T
}

const qs = (params: Record<string, string | undefined>) => {
  const entries = Object.entries(params).filter(([, v]) => v) as [
    string,
    string,
  ][]
  return entries.length ? `?${new URLSearchParams(entries)}` : ""
}

export const api = {
  login: (email: string, password: string) =>
    request<{ token: string; user: SessionUser }>("POST", "/api/auth/login", {
      email,
      password,
    }),
  register: (name: string, email: string, password: string) =>
    request<{ token: string; user: SessionUser }>(
      "POST",
      "/api/auth/register",
      { name, email, password }
    ),
  me: () => request<{ user: SessionUser }>("GET", "/api/me"),
  config: () => request<{ paymentMode: "test" | "off" }>("GET", "/api/config"),
  products: (p: { q?: string; category?: string; sort?: string }) =>
    request<Paged<{ products: Product[] }>>("GET", `/api/products${qs(p)}`),
  categories: () => request<{ categories: string[] }>("GET", "/api/categories"),
  createOrder: (body: OrderRequest, idempotencyKey: string) =>
    request<{ order: Order }>("POST", "/api/orders", body, {
      "idempotency-key": idempotencyKey,
    }),
  myOrders: () =>
    request<Paged<{ orders: Order[] }>>("GET", "/api/orders/mine"),
  payOrder: (id: string) =>
    request<{ order: Order }>("POST", `/api/orders/${id}/pay`),
  admin: {
    stats: () => request<Stats>("GET", "/api/admin/stats"),
    products: (p: { q?: string; category?: string; page?: number }) =>
      request<Paged<{ products: Product[] }>>(
        "GET",
        `/api/admin/products${qs({ q: p.q, category: p.category, page: String(p.page ?? 1) })}`
      ),
    uploadImage: async (file: File): Promise<{ url: string }> => {
      let res: Response
      try {
        res = await fetch("/api/admin/uploads", {
          method: "POST",
          headers: {
            "content-type": file.type || "application/octet-stream",
            authorization: `Bearer ${getToken()}`,
          },
          body: file,
        })
      } catch {
        throw new ApiError(0, "Upload failed. Is the server running?")
      }
      const data = await res.json().catch(() => ({}))
      if (!res.ok)
        throw new ApiError(res.status, data.message ?? "Upload failed")
      return data
    },
    createProduct: (b: ProductInput) =>
      request<{ product: Product }>("POST", "/api/admin/products", b),
    updateProduct: (id: string, b: ProductInput) =>
      request<{ product: Product }>("PUT", `/api/admin/products/${id}`, b),
    deleteProduct: (id: string) =>
      request<{ id: string }>("DELETE", `/api/admin/products/${id}`),
    orders: (p: { status?: string; page?: number }) =>
      request<
        Paged<{ orders: Order[]; status_counts: Record<string, number> }>
      >(
        "GET",
        `/api/admin/orders${qs({ status: p.status, page: String(p.page ?? 1) })}`
      ),
    setOrderStatus: (id: string, status: OrderStatus) =>
      request<{ order: Order }>("PATCH", `/api/admin/orders/${id}`, { status }),
  },
}
