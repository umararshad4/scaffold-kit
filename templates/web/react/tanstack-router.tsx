import { createRootRoute, createRoute, createRouter, Link, Outlet, RouterProvider } from '@tanstack/react-router';
import Home from './__HOME__';

const root = createRootRoute({
  component: () => (
    <>
      <nav aria-label="Pages"><Link to="/">Home</Link><Link to="/guide/routing">Routing guide</Link></nav>
      <Outlet />
    </>
  ),
  notFoundComponent: () => <main><h1>Page not found</h1><Link to="/">Return home</Link></main>,
});
const index = createRoute({ getParentRoute: () => root, path: '/', component: Home });
const guide = createRoute({
  getParentRoute: () => root,
  path: '/guide/routing',
  component: () => <main><h1>Routing guide</h1><p>Refresh this nested URL or use the browser Back button.</p></main>,
});
const router = createRouter({ routeTree: root.addChildren([index, guide]) });

declare module '@tanstack/react-router' {
  interface Register { router: typeof router }
}

export default function AppRouter() {
  return <RouterProvider router={router} />;
}
