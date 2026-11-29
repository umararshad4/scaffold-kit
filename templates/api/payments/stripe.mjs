import Stripe from 'stripe';

// Stripe Checkout and webhook verification. Keep this module on the server:
// it reads the secret key and the webhook signing secret. See PAYMENTS.md.
export const paymentProvider = 'stripe';

export class WebhookSignatureError extends Error {}

const checkoutEnv = ['STRIPE_SECRET_KEY', 'STRIPE_PRICE_ID', 'PUBLIC_APP_URL'];
const clients = new Map();

function client(secretKey) {
  if (!clients.has(secretKey)) clients.set(secretKey, new Stripe(secretKey));
  return clients.get(secretKey);
}

export function missingCheckoutEnv(env) {
  return checkoutEnv.filter((key) => !env[key]);
}

export function webhookConfigured(env) {
  return Boolean(env.STRIPE_WEBHOOK_SECRET);
}

// Creates a hosted Checkout Session for the configured price and returns its URL.
// Attach your signed-in user (client_reference_id or metadata) before going live.
export async function createCheckout(env) {
  const stripe = client(env.STRIPE_SECRET_KEY);
  const appUrl = new URL(env.PUBLIC_APP_URL).href.replace(/\/+$/, '');
  const price = await stripe.prices.retrieve(env.STRIPE_PRICE_ID);
  const session = await stripe.checkout.sessions.create({
    mode: price.recurring ? 'subscription' : 'payment',
    line_items: [{ price: price.id, quantity: 1 }],
    success_url: appUrl + '/?checkout=success&session_id={CHECKOUT_SESSION_ID}',
    cancel_url: appUrl + '/?checkout=cancelled',
  });
  return { url: session.url };
}

// Verifies the Stripe-Signature header against the unmodified request body and
// returns the event type plus the Checkout Session ID when the event fulfils a purchase.
export async function verifyWebhook(rawBody, headers, env) {
  let event;
  try {
    // The async variant uses Web Crypto, so it works on Node.js and Bun alike.
    event = await Stripe.webhooks.constructEventAsync(rawBody, headers['stripe-signature'] ?? '', env.STRIPE_WEBHOOK_SECRET);
  } catch (error) {
    throw new WebhookSignatureError('Invalid Stripe webhook signature.', { cause: error });
  }
  const session = event.data.object;
  const paid = event.type === 'checkout.session.async_payment_succeeded' ||
    (event.type === 'checkout.session.completed' && session.payment_status !== 'unpaid');
  return { id: event.id, type: event.type, checkoutId: paid ? session.id : null };
}
