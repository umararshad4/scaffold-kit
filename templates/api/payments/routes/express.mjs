import express from 'express';
{{HANDLERS}}
export function registerPaymentRoutes(app, env = process.env) {
  const payments = createPaymentHandlers(env);
  app.post('/api/payments/checkout', async (_request, response) => {
    const [status, body] = await payments.checkout();
    response.status(status).json(body);
  });
  // The signature covers the exact bytes the provider sent, so this route reads a raw
  // Buffer. Keep it registered before any app-wide JSON body parser.
  app.post('/api/payments/webhook', express.raw({ type: () => true, limit: '1mb' }), async (request, response) => {
    const [status, body] = await payments.webhook(Buffer.isBuffer(request.body) ? request.body : null, request.headers);
    response.status(status).json(body);
  });
}
