// Minimal Stripe REST client using fetch. No SDK dependency.
// The secret key is read from STRIPE_SECRET_KEY and is never logged.

const STRIPE_API = "https://api.stripe.com/v1";

export type StripeCheckoutSession = {
  id: string;
  url: string | null;
  status: string | null;
  payment_status: string | null;
  amount_total: number | null;
  currency: string | null;
  metadata: Record<string, string> | null;
};

function stripeKey(): string {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("Stripe is not configured.");
  return key;
}

async function stripeRequest(method: "GET" | "POST", path: string, form?: URLSearchParams): Promise<StripeCheckoutSession> {
  const res = await fetch(STRIPE_API + path, {
    method,
    headers: {
      Authorization: "Bearer " + stripeKey(),
      ...(form ? { "content-type": "application/x-www-form-urlencoded" } : {}),
    },
    body: form ? form.toString() : undefined,
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as StripeCheckoutSession & { error?: { message?: string; type?: string } };
  if (!res.ok) {
    // Only the Stripe error message is surfaced, never request headers.
    throw new Error("Stripe " + res.status + ": " + (data.error?.message || "request failed"));
  }
  return data;
}

export async function createCheckoutSession(input: {
  name: string;
  description?: string;
  amountCents: number;
  successUrl: string;
  cancelUrl: string;
  metadata: Record<string, string>;
}): Promise<StripeCheckoutSession> {
  const form = new URLSearchParams();
  form.set("mode", "payment");
  form.set("success_url", input.successUrl);
  form.set("cancel_url", input.cancelUrl);
  form.set("line_items[0][quantity]", "1");
  form.set("line_items[0][price_data][currency]", "usd");
  form.set("line_items[0][price_data][unit_amount]", String(input.amountCents));
  form.set("line_items[0][price_data][product_data][name]", input.name);
  if (input.description) form.set("line_items[0][price_data][product_data][description]", input.description);
  for (const [k, v] of Object.entries(input.metadata)) {
    form.set("metadata[" + k + "]", v.slice(0, 500));
    form.set("payment_intent_data[metadata][" + k + "]", v.slice(0, 500));
  }
  return stripeRequest("POST", "/checkout/sessions", form);
}

export async function retrieveCheckoutSession(id: string): Promise<StripeCheckoutSession> {
  return stripeRequest("GET", "/checkout/sessions/" + encodeURIComponent(id));
}
