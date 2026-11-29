import { previewRecipe } from './index.mjs';

export const planMiddleware = (req, res, next) => {
  if (req.url.split('?')[0] !== '/api/plan') return next();
  const response = previewRecipe(new Request('http://localhost' + req.url, { method: req.method }));
  res.writeHead(response.status, Object.fromEntries(response.headers));
  response.text().then(text => res.end(text), error => res.destroy(error));
};
