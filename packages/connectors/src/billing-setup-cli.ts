import { PRICES, PRODUCT_NAMES, Stripe, type PriceSpec } from "./stripe.ts";

// Makes the Stripe products and prices the app looks up by key. Safe to run again: anything
// that already exists is left as it is. Uses STRIPE_SECRET_KEY; a live key needs --live.

const key = process.env.STRIPE_SECRET_KEY ?? "";
if (!key) {
  console.error("Set STRIPE_SECRET_KEY first.");
  process.exit(1);
}
const stripe = new Stripe(key);
if (!stripe.testMode && !process.argv.includes("--live")) {
  console.error("That is a live key. Run again with --live to set up live prices.");
  process.exit(1);
}

const products = await stripe.request<{ data: { id: string; metadata: Record<string, string> }[] }>("GET", "/v1/products", { limit: 100, active: true });
const productId = new Map<string, string>();
for (const p of products.data) if (p.metadata?.lb_product) productId.set(p.metadata.lb_product, p.id);

for (const kind of Object.keys(PRODUCT_NAMES) as PriceSpec["product"][]) {
  if (productId.has(kind)) continue;
  const p = await stripe.request<{ id: string }>("POST", "/v1/products", { name: PRODUCT_NAMES[kind], metadata: { lb_product: kind } }, `lb-product-${kind}`);
  productId.set(kind, p.id);
  console.log(`Made product ${PRODUCT_NAMES[kind]}.`);
}

for (const spec of PRICES) {
  const found = await stripe.request<{ data: unknown[] }>("GET", "/v1/prices", { "lookup_keys[]": spec.lookupKey, limit: 1 });
  if (found.data.length) {
    console.log(`${spec.lookupKey} is there.`);
    continue;
  }
  await stripe.request(
    "POST",
    "/v1/prices",
    {
      product: productId.get(spec.product),
      currency: "usd",
      unit_amount: spec.amountCents,
      recurring: { interval: spec.interval },
      lookup_key: spec.lookupKey,
      nickname: spec.lookupKey,
    },
    `lb-price-${spec.lookupKey}`,
  );
  console.log(`Made ${spec.lookupKey}.`);
}
console.log("Billing prices ready.");
