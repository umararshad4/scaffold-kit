import { bodyLimit } from 'hono/body-limit';
{{HANDLERS}}
export function registerPaymentRoutes(app, env = process.env) {
  const payments = createPaymentHandlers(env);
  app.post('/api/payments/checkout', async (context) => {
    const [status, body] = await payments.checkout();
    return context.json(body, status);
  });
  // The signature covers the exact bytes the provider sent, so read the body as text.
  app.post('/api/payments/webhook', bodyLimit({ maxSize: 1024 * 1024 }), async (context) => {
    const [status, body] = await payments.webhook(await context.req.text(), context.req.header());
    return context.json(body, status);
  });
}
