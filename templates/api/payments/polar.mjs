import { createPolar, webhooks } from '@polar-sh/sdk/2026-10';

// Polar checkout and webhook verification (Standard Webhooks). Keep this module on
// the server: it reads the access token and the webhook signing secret. See PAYMENTS.md.
export const paymentProvider = 'polar';

export class WebhookSignatureError extends Error {}

const checkoutEnv = ['POLAR_ACCESS_TOKEN', 'POLAR_PRODUCT_ID', 'PUBLIC_APP_URL'];
const clients = new Map();

// POLAR_SERVER selects the environment. Anything other than "production" uses the sandbox.
function client(env) {
  const environment = env.POLAR_SERVER === 'production' ? 'production' : 'sandbox';
  const key = environment + ':' + env.POLAR_ACCESS_TOKEN;
  if (!clients.has(key)) clients.set(key, createPolar({ accessToken: env.POLAR_ACCESS_TOKEN, environment }));
  return clients.get(key);
}

export function missingCheckoutEnv(env) {
  return checkoutEnv.filter((key) => !env[key]);
}

export function webhookConfigured(env) {
  return Boolean(env.POLAR_WEBHOOK_SECRET);
}

// Creates a hosted checkout for the configured product and returns its URL.
// Pass external_customer_id for your signed-in user before going live.
export async function createCheckout(env) {
  const appUrl = new URL(env.PUBLIC_APP_URL).href.replace(/\/+$/, '');
  const checkout = await client(env).checkouts.create({
    products: [env.POLAR_PRODUCT_ID],
    success_url: appUrl + '/?checkout=success&checkout_id={CHECKOUT_ID}',
    return_url: appUrl,
  });
  return { url: checkout.url };
}

// Verifies the webhook-id, webhook-timestamp and webhook-signature headers against
// the unmodified request body and returns the checkout ID when an order is paid.
export async function verifyWebhook(rawBody, headers, env) {
  let event;
  try {
    event = await webhooks.validateEvent(rawBody, {
      'webhook-id': headers['webhook-id'] ?? '',
      'webhook-timestamp': headers['webhook-timestamp'] ?? '',
      'webhook-signature': headers['webhook-signature'] ?? '',
    }, env.POLAR_WEBHOOK_SECRET);
  } catch (error) {
    // A correctly signed event type this SDK version does not know is acknowledged and ignored.
    if (error instanceof webhooks.PolarWebhookUnknownTypeError) {
      return { id: headers['webhook-id'], type: String(error.eventType), checkoutId: null };
    }
    throw new WebhookSignatureError('Invalid Polar webhook signature or payload.', { cause: error });
  }
  const checkoutId = event.type === 'order.paid' ? event.data.checkout_id ?? event.data.id : null;
  return { id: headers['webhook-id'], type: event.type, checkoutId };
}
