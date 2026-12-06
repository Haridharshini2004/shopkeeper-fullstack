import { randomBytes } from "node:crypto"
import { hashPassword } from "./auth.ts"
import type { Store } from "./store.ts"
import type { ProductInput } from "./types.ts"

const p = (
  name: string,
  category: string,
  price: number,
  description: string,
  hue: number,
  stock: number
): ProductInput => ({
  name,
  category,
  price,
  description,
  hue,
  stock,
  active: true,
  imageUrl: null,
})

const SAMPLE: ProductInput[] = [
  p(
    "Roasted Coffee Beans 500g",
    "Grocery",
    1250,
    "Medium roast, single origin.",
    25,
    24
  ),
  p("Wildflower Honey", "Grocery", 890, "Raw and locally harvested.", 45, 18),
  p("Olive Oil 1L", "Grocery", 1490, "Cold pressed extra virgin.", 95, 12),
  p("Ceramic Mug", "Home", 1100, "Hand glazed, dishwasher safe.", 200, 30),
  p("Linen Tea Towel Set", "Home", 1650, "Set of three, pre-washed.", 170, 15),
  p("Soy Wax Candle", "Home", 1800, "Cedar and amber, 40 hour burn.", 15, 0),
  p(
    "Dotted Notebook A5",
    "Stationery",
    750,
    "120 gsm paper, lay-flat binding.",
    255,
    40
  ),
  p("Fountain Pen", "Stationery", 3200, "Steel nib with converter.", 230, 4),
  p(
    "Gift Box Small",
    "Gifts",
    2400,
    "Curated treats in a keepsake box.",
    330,
    20
  ),
  p("Gift Card 50", "Gifts", 5000, "Redeemable in store and online.", 280, 99),
]

/**
 * Seeds sample products on an empty catalog and creates the first admin.
 * A password is generated (and returned once) only if none is configured.
 */
export async function seed(
  store: Store,
  env: Record<string, string | undefined>
) {
  await store.insertProductsIfEmpty(SAMPLE)
  if (await store.hasAdmin())
    return { generatedPassword: null, adminEmail: null }

  const password = env.ADMIN_PASSWORD ?? randomBytes(9).toString("base64url")
  const adminEmail = (env.ADMIN_EMAIL ?? "admin@shopkeeper.local").toLowerCase()
  await store.createUser({
    email: adminEmail,
    name: "Shop Admin",
    role: "admin",
    passwordHash: hashPassword(password),
  })
  return { generatedPassword: env.ADMIN_PASSWORD ? null : password, adminEmail }
}
