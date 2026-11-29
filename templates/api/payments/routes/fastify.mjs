{{HANDLERS}}
export function registerPaymentRoutes(app, env = process.env) {
  const payments = createPaymentHandlers(env);
  app.post('/api/payments/checkout', async (_request, reply) => {
    const [status, body] = await payments.checkout();
    return reply.code(status).send(body);
  });
  // The signature covers the exact bytes the provider sent. This encapsulated scope
  // replaces the JSON parser with a raw Buffer parser for the webhook route only.
  app.register(async (scope) => {
    scope.removeAllContentTypeParsers();
    scope.addContentTypeParser('*', { parseAs: 'buffer', bodyLimit: 1048576 }, (_request, body, done) => done(null, body));
    scope.post('/api/payments/webhook', async (request, reply) => {
      const [status, body] = await payments.webhook(request.body, request.headers);
      return reply.code(status).send(body);
    });
  });
}
