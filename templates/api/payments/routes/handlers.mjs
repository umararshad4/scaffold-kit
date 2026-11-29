import { createCheckout, missingCheckoutEnv, verifyWebhook, webhookConfigured, WebhookSignatureError } from '{{PROVIDER_MODULE}}';

// Framework-neutral payment handlers. Each returns [status, JSON body].
function createPaymentHandlers(env) {
  // Fulfilled checkout IDs live in memory: they reset on restart and are not shared
  // between instances. Persist them (for example under a unique key) before going live.
  const fulfilled = new Set();
  return {
    async checkout() {
      const missing = missingCheckoutEnv(env);
      if (missing.length) {
        return [503, { error: 'Payments are not configured. Set ' + missing.join(', ') + ' in the API environment. See PAYMENTS.md.' }];
      }
      try {
        return [200, await createCheckout(env)];
      } catch (error) {
        console.error('Checkout creation failed: ' + error.message);
        return [502, { error: 'Checkout could not be created.' }];
      }
    },
    async webhook(rawBody, headers) {
      if (!webhookConfigured(env)) return [503, { error: 'Payment webhooks are not configured. See PAYMENTS.md.' }];
      if (!rawBody?.length) return [400, { error: 'Missing webhook body.' }];
      let event;
      try {
        event = await verifyWebhook(rawBody, headers, env);
      } catch (error) {
        if (error instanceof WebhookSignatureError) return [400, { error: 'Invalid webhook signature.' }];
        throw error;
      }
      if (!event.checkoutId) return [200, { received: true }];
      const duplicate = fulfilled.has(event.checkoutId);
      if (!duplicate) {
        fulfilled.add(event.checkoutId);
        // Grant access, send a receipt or enqueue a job here. Keep it fast and idempotent:
        // providers retry deliveries that time out or fail.
      }
      return [200, { received: true, fulfilled: event.checkoutId, duplicate }];
    },
  };
}
